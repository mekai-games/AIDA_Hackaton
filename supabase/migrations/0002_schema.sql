-- Aida · 0002 · Modello dei dati condiviso (web, iOS, agenti).
-- Dati amministrativi/organizzativi nello schema `public`; documenti sanitari nello schema `clinical`.

-- ───────────── Enti, utenti, sessioni ─────────────
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('asl', 'association', 'platform')),
  name text not null,
  short_name text,
  description text,
  phone text,
  email text,
  address text,
  hours text,
  created_at timestamptz not null default now()
);

create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('citizen', 'institutional_operator', 'association_operator', 'authorized_delegate', 'administrator', 'ai_service')),
  display_name text not null,
  organization_id uuid references public.organizations(id),
  citizen_id uuid,
  is_demo boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  refresh_hash text not null unique,
  user_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

-- ───────────── Cittadini e profilo di contatto (nessun dato clinico) ─────────────
create table public.citizens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  first_name text not null,
  last_name text not null,
  sex text not null check (sex in ('F', 'M')),
  birth_year int not null,
  district text not null,
  landline text,
  mobile text,
  language text not null default 'it',
  gp_name text,
  pharmacy text,
  reference_contact_name text,
  reference_contact_phone text,
  reference_contact_relation text,
  address_status text not null default 'valido' check (address_status in ('valido', 'non_recapitato', 'da_verificare')),
  demo_key text unique,
  synthetic boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_users add constraint app_users_citizen_fk foreign key (citizen_id) references public.citizens(id);

create table public.contact_profiles (
  citizen_id uuid primary key references public.citizens(id) on delete cascade,
  preferred_channel text check (preferred_channel in ('sms', 'voce', 'app', 'farmacia', 'medico', 'volontario')),
  preferred_time_band text check (preferred_time_band in ('mattina', 'pomeriggio', 'sera', 'dopo_18', 'indifferente')),
  contact_preference text not null default 'indifferente' check (contact_preference in ('telefono', 'testo', 'indifferente')),
  communication_needs text[] not null default '{}',
  simplified_communication boolean not null default false,
  language text,
  do_not_contact boolean not null default false,
  do_not_contact_reason text,
  max_contacts_per_week int not null default 3,
  delegate_name text,
  delegate_phone text,
  updated_at timestamptz not null default now(),
  updated_source text
);

-- ───────────── Sedi, tempi di viaggio, posti ─────────────
create table public.sites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  address text not null,
  district text not null,
  saturday text not null default 'no' check (saturday in ('no', 'mattina', 'solo_sabato')),
  phone text,
  hours text,
  lat double precision,
  lng double precision
);

create table public.travel_times (
  district text not null,
  site_id uuid not null references public.sites(id) on delete cascade,
  minutes int not null,
  primary key (district, site_id)
);

create table public.slots (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  program text not null check (program in ('mammografia', 'cervicale', 'visita')),
  starts_at timestamptz not null,
  duration_min int not null default 20,
  status text not null default 'free' check (status in ('free', 'taken'))
);
create index slots_lookup on public.slots (program, status, starts_at);

-- ───────────── Campagne, inviti, appuntamenti ─────────────
create table public.prevention_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null,
  program text not null check (program in ('mammografia', 'cervicale', 'giornata')),
  district text,
  description text,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'active' check (status in ('draft', 'active', 'closed')),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.prevention_campaigns(id) on delete cascade,
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  status text not null default 'inviato' check (status in ('inviato', 'raggiunta', 'confermato', 'spostato', 'rifiutato', 'gia_fatto', 'irraggiungibile', 'presentata', 'disdetto')),
  letter_status text not null default 'inviata' check (letter_status in ('inviata', 'restituita')),
  link_code text not null unique,
  link_expires_at timestamptz,
  invited_at timestamptz not null default now(),
  last_contact_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (campaign_id, citizen_id)
);
create index invitations_campaign on public.invitations (campaign_id, status);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  organization_id uuid not null references public.organizations(id),
  site_id uuid not null references public.sites(id),
  slot_id uuid references public.slots(id),
  title text not null,
  kind text not null default 'screening' check (kind in ('screening', 'visita', 'controllo')),
  starts_at timestamptz not null,
  duration_min int not null default 20,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rescheduled', 'cancelled', 'completed')),
  admin_notes text,
  reminder_enabled boolean not null default true,
  reminder_sent_at timestamptz,
  rescheduled_from timestamptz,
  confirmed_at timestamptz,
  confirmed_via text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_citizen on public.appointments (citizen_id, starts_at);

-- ───────────── Contatti, barriere, fatti estratti ─────────────
create table public.contact_events (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  campaign_id uuid references public.prevention_campaigns(id) on delete set null,
  channel text not null check (channel in ('lettera', 'sms', 'voce', 'farmacia', 'medico', 'volontario', 'app', 'link', 'operatore')),
  direction text not null default 'out' check (direction in ('out', 'in')),
  occurred_at timestamptz not null default now(),
  outcome text not null check (outcome in ('consegnato', 'letto', 'risposto', 'nessuna_risposta', 'occupato', 'segreteria', 'numero_errato', 'in_corso', 'restituita', 'bloccato')),
  duration_s int,
  transcript jsonb,
  summary text,
  origin text not null default 'synthetic' check (origin in ('synthetic', 'demo', 'simulated', 'app')),
  meta jsonb not null default '{}',
  created_by text
);
create index contact_events_citizen on public.contact_events (citizen_id, occurred_at desc);

create table public.barrier_categories (
  key text primary key,
  name text not null,
  description text,
  created_by text not null default 'system' check (created_by in ('system', 'ai_proposal')),
  created_at timestamptz not null default now()
);

create table public.barriers (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  campaign_id uuid references public.prevention_campaigns(id) on delete set null,
  district text not null,
  category_key text not null references public.barrier_categories(key),
  free_text text,
  source text not null default 'voce' check (source in ('voce', 'sms', 'operatore', 'app', 'storico', 'link')),
  created_at timestamptz not null default now()
);

create table public.category_proposals (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  name text not null,
  description text not null,
  examples jsonb not null default '[]',
  people_count int not null default 0,
  barrier_ids uuid[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  generated_by text not null default 'insight_agent',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);

create table public.extracted_facts (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  contact_event_id uuid references public.contact_events(id) on delete set null,
  field text not null check (field in ('fascia_oraria', 'canale_preferito', 'lingua', 'esigenza_comunicazione', 'delegato', 'barriera', 'recapito', 'domanda_clinica')),
  value text not null,
  value_json jsonb,
  source_quote text not null,
  confidence numeric(3, 2) not null,
  status text not null check (status in ('applied', 'pending', 'rejected')),
  sensitive boolean not null default false,
  extracted_by text not null default 'memory_agent',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);

-- ───────────── Percorsi (definiti dai professionisti, l'AI non li modifica) ─────────────
create table public.care_pathways (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  program text not null,
  title text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'completed', 'suspended')),
  assigned_by text not null,
  created_at timestamptz not null default now()
);

create table public.pathway_steps (
  id uuid primary key default gen_random_uuid(),
  pathway_id uuid not null references public.care_pathways(id) on delete cascade,
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  position int not null,
  kind text not null check (kind in ('invito', 'contatto', 'appuntamento', 'visita', 'documento', 'controllo', 'supporto')),
  title text not null,
  description text,
  occurs_at timestamptz,
  status text not null check (status in ('done', 'current', 'upcoming', 'cancelled')),
  responsible text,
  admin_info text,
  appointment_id uuid references public.appointments(id) on delete set null,
  document_id uuid,
  updated_at timestamptz not null default now()
);
create index pathway_steps_pathway on public.pathway_steps (pathway_id, position);

-- ───────────── Spazio sanitario personale: schema separato, accesso esplicito ─────────────
create table clinical.documents (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  pathway_id uuid references public.care_pathways(id) on delete set null,
  title text not null,
  kind text not null check (kind in ('referto', 'lettera', 'comunicazione', 'informativa', 'promemoria')),
  is_clinical boolean not null default false,
  issuer text not null,
  shared_by text not null,
  shared_by_org uuid references public.organizations(id),
  shared_at timestamptz not null default now(),
  body text not null,
  synthetic boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────────── Consensi, deleghe, associazioni ─────────────
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  subject_kind text not null check (subject_kind in ('association', 'delegate', 'notifications', 'assistant', 'calendar', 'sms', 'voice')),
  subject_id uuid,
  subject_label text,
  scopes text[] not null default '{}',
  legal_basis text not null default 'consenso',
  method text not null check (method in ('app', 'voce', 'operatore', 'modulo')),
  evidence text,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.associations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id),
  name text not null,
  description text not null,
  referent_name text not null,
  referent_role text,
  phone text,
  email text,
  address text,
  hours text,
  services jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table public.association_memberships (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete cascade,
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'revoked')),
  shared_scopes text[] not null default '{}',
  consent_id uuid references public.consents(id),
  linked_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (association_id, citizen_id)
);

create table public.association_activities (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete cascade,
  title text not null,
  description text not null,
  kind text not null check (kind in ('informativa', 'accompagnamento', 'incontro', 'sportello')),
  starts_at timestamptz not null,
  location text not null,
  capacity int,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.activity_participations (
  activity_id uuid not null references public.association_activities(id) on delete cascade,
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (activity_id, citizen_id)
);

create table public.association_posts (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete cascade,
  title text not null,
  body text not null,
  published_at timestamptz not null default now()
);

create table public.authorized_delegates (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  delegate_user_id uuid references public.app_users(id),
  name text not null,
  phone text,
  relation text,
  scopes text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'pending', 'revoked')),
  consent_id uuid references public.consents(id),
  link_code text unique,
  created_via text not null default 'app' check (created_via in ('voce', 'app', 'operatore')),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  association_id uuid not null references public.associations(id),
  requested_by_user uuid references public.app_users(id),
  kind text not null check (kind in ('accompagnamento', 'organizzativo', 'informazioni', 'contatto_referente')),
  message text not null,
  appointment_id uuid references public.appointments(id) on delete set null,
  preferred_time text,
  status text not null default 'nuova' check (status in ('nuova', 'presa_in_carico', 'completata', 'annullata')),
  assigned_to text,
  response text,
  created_via text not null default 'app' check (created_via in ('app', 'voce', 'operatore', 'delegato')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── Interventi umani, notifiche ─────────────
create table public.human_interventions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('richiamata', 'verifica_fatto', 'supporto', 'clinica', 'guardian', 'irraggiungibile', 'accompagnamento')),
  priority text not null default 'normale' check (priority in ('normale', 'alta')),
  citizen_id uuid references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  organization_id uuid references public.organizations(id),
  association_id uuid references public.associations(id),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  created_by text not null,
  assigned_to text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  citizen_id uuid references public.citizens(id) on delete cascade,
  kind text not null check (kind in ('appuntamento_nuovo', 'promemoria', 'appuntamento_modificato', 'documento', 'associazione', 'percorso', 'supporto')),
  title text not null,
  body text not null,
  lock_screen_text text not null default 'Hai un nuovo aggiornamento in Aida',
  ref_type text,
  ref_id uuid,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  delivered_at timestamptz
);
create index notifications_user on public.notifications (user_id, created_at desc);

-- ───────────── Agenti, eventi, registri ─────────────
create table public.agents (
  key text primary key,
  name text not null,
  description text not null,
  status text not null default 'idle' check (status in ('idle', 'working', 'error', 'paused')),
  functions jsonb not null default '[]',
  consumes text[] not null default '{}',
  produces text[] not null default '{}',
  ops_count int not null default 0,
  error_count int not null default 0,
  last_activity_at timestamptz,
  last_activity text
);

create table public.agent_tasks (
  id uuid primary key default gen_random_uuid(),
  agent_key text not null references public.agents(key),
  correlation_id uuid,
  kind text not null,
  status text not null check (status in ('queued', 'running', 'done', 'failed', 'blocked')),
  input jsonb not null default '{}',
  output jsonb,
  error text,
  requires_human boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index agent_tasks_agent on public.agent_tasks (agent_key, started_at desc);

create table public.system_events (
  id bigserial primary key,
  type text not null,
  correlation_id uuid,
  actor_kind text not null check (actor_kind in ('citizen', 'delegate', 'operator', 'association', 'agent', 'system')),
  actor_id text,
  citizen_id uuid references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  organization_id uuid references public.organizations(id),
  association_id uuid references public.associations(id),
  agents text[] not null default '{}',
  summary text not null,
  payload jsonb not null default '{}',
  origin text not null default 'real' check (origin in ('real', 'synthetic', 'simulated')),
  created_at timestamptz not null default now()
);
create index system_events_created on public.system_events (created_at desc);

create table public.audit_log (
  id bigserial primary key,
  entity text not null,
  entity_id text not null,
  action text not null,
  field text,
  before jsonb,
  after jsonb,
  actor_kind text not null,
  actor_id text,
  organization_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

create table public.outbound_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'sms' check (channel in ('sms')),
  to_phone text not null,
  to_label text not null,
  citizen_id uuid references public.citizens(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete set null,
  body text not null,
  link text,
  status text not null check (status in ('simulato_inviato', 'inviato', 'bloccato')),
  block_reason text,
  created_at timestamptz not null default now()
);

create table public.integration_alerts (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid references public.invitations(id) on delete set null,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.voice_sessions (
  contact_event_id uuid primary key references public.contact_events(id) on delete cascade,
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  state text not null default 'in_corso' check (state in ('squilla', 'in_corso', 'conclusa', 'interrotta')),
  mode text not null default 'interattiva' check (mode in ('interattiva', 'copione')),
  engine text not null default 'claude',
  llm_messages jsonb not null default '[]',
  functions_called jsonb not null default '[]',
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  subject_citizen_id uuid not null references public.citizens(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  created_at timestamptz not null default now()
);

create table public.pending_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.assistant_conversations(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  subject_citizen_id uuid not null references public.citizens(id) on delete cascade,
  action text not null check (action in ('reschedule_appointment', 'confirm_appointment', 'request_support', 'set_reminder')),
  params jsonb not null,
  summary text not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
