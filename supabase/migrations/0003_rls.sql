-- Aida · 0003 · Autorizzazioni: privilegi minimi e Row Level Security.
-- Regola generale: le letture degli utenti avvengono come ruolo `authenticated` con le claim del token;
-- le scritture passano dal livello di servizio (Guardian) ed eseguono come `aida_agent`.
-- `aida_agent` NON ha alcun privilegio sullo schema `clinical`.

-- ───────────── Funzioni di visibilità (security definer: evitano ricorsioni tra policy) ─────────────
create or replace function aida.can_view_citizen(c uuid, needed_scope text default null) returns boolean
language plpgsql stable security definer set search_path = public, aida as $$
declare r text := aida.app_role();
begin
  if c is null then return false; end if;
  if r = 'administrator' then return true; end if;
  if c = aida.citizen_id() then return true; end if;
  if exists (
    select 1 from authorized_delegates d
    where d.citizen_id = c and d.delegate_user_id = aida.uid() and d.status = 'active'
      and (needed_scope is null or needed_scope = any (d.scopes))
  ) then return true; end if;
  if r = 'institutional_operator' and exists (
    select 1 from citizens x where x.id = c and x.organization_id = aida.org_id()
  ) then return true; end if;
  return false;
end $$;

-- L'associazione vede un cittadino solo se il collegamento è attivo e lo specifico ambito è condiviso.
create or replace function aida.association_can_see(c uuid, needed_scope text) returns boolean
language sql stable security definer set search_path = public, aida as $$
  select aida.app_role() = 'association_operator' and exists (
    select 1 from association_memberships m
    where m.citizen_id = c and m.association_id = aida.association_id()
      and m.status = 'active' and needed_scope = any (m.shared_scopes)
  )
$$;

create or replace function aida.can_view_pathway(p uuid) returns boolean
language sql stable security definer set search_path = public, aida as $$
  select exists (select 1 from care_pathways cp where cp.id = p and aida.can_view_citizen(cp.citizen_id))
$$;

grant execute on all functions in schema aida to authenticated, aida_agent, anon;

-- ───────────── Privilegi di base ─────────────
grant usage on schema public to authenticated, aida_agent;
grant select on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to aida_agent;
grant usage, select on all sequences in schema public to aida_agent;

-- Colonne sensibili e tabelle tecniche escluse dagli utenti.
revoke select on public.app_users from authenticated;
grant select (id, email, role, display_name, organization_id, citizen_id, created_at, last_login_at) on public.app_users to authenticated;
revoke all on public.auth_sessions from authenticated, aida_agent;
revoke select on public.app_users from aida_agent;
grant select (id, email, role, display_name, organization_id, citizen_id) on public.app_users to aida_agent;

-- Schema clinico: solo lettura per utenti autenticati, filtrata da RLS. Nessun privilegio agli agenti.
grant usage on schema clinical to authenticated;
grant select on clinical.documents to authenticated;
revoke all on schema clinical from aida_agent;

-- ───────────── Abilita RLS ovunque ─────────────
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'app_users', 'auth_sessions', 'citizens', 'contact_profiles', 'sites', 'travel_times', 'slots',
    'prevention_campaigns', 'invitations', 'appointments', 'contact_events', 'barrier_categories', 'barriers',
    'category_proposals', 'extracted_facts', 'care_pathways', 'pathway_steps', 'consents', 'associations',
    'association_memberships', 'association_activities', 'activity_participations', 'association_posts',
    'authorized_delegates', 'support_requests', 'human_interventions', 'notifications', 'agents', 'agent_tasks',
    'system_events', 'audit_log', 'outbound_messages', 'integration_alerts', 'voice_sessions',
    'assistant_conversations', 'assistant_messages', 'pending_actions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- I moduli agentici operano su dati organizzativi (mai clinici): accesso completo alle sole tabelle pubbliche.
    if t not in ('auth_sessions') then
      execute format('create policy %I on public.%I for all to aida_agent using (true) with check (true)', t || '_agent_all', t);
    end if;
  end loop;
end $$;
alter table clinical.documents enable row level security;

-- ───────────── Dati di riferimento (non personali) ─────────────
create policy organizations_read on public.organizations for select to authenticated using (true);
create policy sites_read on public.sites for select to authenticated using (true);
create policy travel_read on public.travel_times for select to authenticated using (true);
create policy slots_read on public.slots for select to authenticated using (true);
create policy barrier_categories_read on public.barrier_categories for select to authenticated using (true);
create policy associations_read on public.associations for select to authenticated using (true);
create policy activities_read on public.association_activities for select to authenticated using (published or aida.association_id() = association_id);
create policy posts_read on public.association_posts for select to authenticated using (true);

-- ───────────── Utenti ─────────────
create policy app_users_self on public.app_users for select to authenticated using (id = aida.uid() or aida.is_admin());

-- ───────────── Dati riferiti a un cittadino ─────────────
create policy citizens_read on public.citizens for select to authenticated using (aida.can_view_citizen(id));

do $$
declare t text;
begin
  foreach t in array array['contact_profiles', 'invitations', 'appointments', 'contact_events', 'barriers', 'extracted_facts', 'care_pathways', 'consents', 'authorized_delegates'] loop
    execute format('create policy %I on public.%I for select to authenticated using (aida.can_view_citizen(citizen_id))', t || '_read', t);
  end loop;
end $$;

create policy pathway_steps_read on public.pathway_steps for select to authenticated using (aida.can_view_citizen(citizen_id));

-- Associazioni: vedono solo ciò che il cittadino ha condiviso con loro.
create policy appointments_association on public.appointments for select to authenticated
  using (aida.association_can_see(citizen_id, 'appuntamenti'));
create policy memberships_read on public.association_memberships for select to authenticated
  using (aida.can_view_citizen(citizen_id) or (aida.app_role() = 'association_operator' and association_id = aida.association_id()));
create policy participations_read on public.activity_participations for select to authenticated
  using (aida.can_view_citizen(citizen_id) or exists (
    select 1 from association_activities a where a.id = activity_id and a.association_id = aida.association_id()));
create policy support_read on public.support_requests for select to authenticated
  using (
    aida.can_view_citizen(citizen_id)
    or (aida.app_role() = 'association_operator' and association_id = aida.association_id())
  );

-- ───────────── Campagne ─────────────
create policy campaigns_read on public.prevention_campaigns for select to authenticated
  using (
    aida.is_admin()
    or (aida.app_role() = 'institutional_operator' and organization_id = aida.org_id())
    or exists (select 1 from invitations i where i.campaign_id = prevention_campaigns.id and aida.can_view_citizen(i.citizen_id))
  );

-- ───────────── Operatività riservata allo staff ─────────────
create policy proposals_staff on public.category_proposals for select to authenticated using (aida.is_staff());
create policy outbound_staff on public.outbound_messages for select to authenticated using (aida.is_staff());
create policy alerts_staff on public.integration_alerts for select to authenticated using (aida.is_staff());
create policy voice_staff on public.voice_sessions for select to authenticated using (aida.is_staff());
create policy agents_read on public.agents for select to authenticated using (aida.is_staff() or aida.app_role() = 'association_operator');
create policy agent_tasks_staff on public.agent_tasks for select to authenticated using (aida.is_staff());
create policy audit_staff on public.audit_log for select to authenticated
  using (aida.is_admin() or (aida.app_role() = 'institutional_operator' and (organization_id is null or organization_id = aida.org_id())));
create policy events_read on public.system_events for select to authenticated
  using (
    aida.is_admin()
    or (aida.app_role() = 'institutional_operator' and (organization_id is null or organization_id = aida.org_id()))
    or (aida.app_role() = 'association_operator' and association_id = aida.association_id())
  );
create policy interventions_read on public.human_interventions for select to authenticated
  using (
    aida.is_admin()
    or (aida.app_role() = 'institutional_operator' and organization_id = aida.org_id())
    or (aida.app_role() = 'association_operator' and association_id = aida.association_id())
  );

-- ───────────── Spazio personale ─────────────
create policy notifications_own on public.notifications for select to authenticated using (user_id = aida.uid());
create policy conversations_own on public.assistant_conversations for select to authenticated using (user_id = aida.uid());
create policy messages_own on public.assistant_messages for select to authenticated
  using (exists (select 1 from assistant_conversations c where c.id = conversation_id and c.user_id = aida.uid()));
create policy pending_own on public.pending_actions for select to authenticated using (user_id = aida.uid());

-- Documenti sanitari: il titolare, un delegato con ambito `documenti`, oppure l'ente che li ha condivisi.
-- Associazioni, amministratori tecnici e moduli agentici non li vedono.
create policy documents_read on clinical.documents for select to authenticated
  using (
    (aida.app_role() in ('citizen', 'authorized_delegate') and citizen_id = aida.citizen_id())
    or exists (
      select 1 from public.authorized_delegates d
      where d.citizen_id = documents.citizen_id and d.delegate_user_id = aida.uid()
        and d.status = 'active' and 'documenti' = any (d.scopes)
    )
    or (aida.app_role() = 'institutional_operator' and shared_by_org = aida.org_id())
  );
