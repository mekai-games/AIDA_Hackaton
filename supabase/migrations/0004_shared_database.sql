-- Aida · 0004 · Database condiviso su Supabase.
-- Tutti i servizi (Control Center, API per web e iOS, motore agentico, integrazioni) usano questo database.
-- Su Supabase i ruoli `anon` e `authenticated` ricevono per impostazione predefinita TUTTI i privilegi
-- sulle tabelle create in `public` (pensati per la Data API). Qui li riportiamo al minimo privilegio
-- definito in 0003: nessun accesso per `anon`, sola lettura (filtrata da RLS) per `authenticated`.
-- Su PGlite in locale queste istruzioni non cambiano nulla e restano innocue.

-- ───────────── Il proprietario dei dati deve poter assumere i ruoli applicativi (completato in 0005) ─────────────
do $$
begin
  if not pg_has_role(current_user, 'aida_agent', 'member') then
    execute format('grant aida_agent to %I', current_user);
  end if;
  if not pg_has_role(current_user, 'authenticated', 'member') then
    execute format('grant authenticated to %I', current_user);
  end if;
end $$;

-- ───────────── Nessun accesso anonimo ─────────────
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all tables in schema clinical from anon;
revoke all on schema clinical from anon;

-- ───────────── Utenti autenticati: solo lettura, filtrata da RLS ─────────────
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete, truncate, references, trigger on all tables in schema clinical from authenticated;
revoke all on all sequences in schema public from authenticated;

-- I privilegi di tabella predefiniti includerebbero tutte le colonne: ripristina le colonne consentite (come in 0003).
revoke all on public.app_users from authenticated;
grant select (id, email, role, display_name, organization_id, citizen_id, created_at, last_login_at) on public.app_users to authenticated;
revoke all on public.auth_sessions from authenticated, aida_agent;

-- ───────────── Tabelle future: niente privilegi automatici a anon/authenticated ─────────────
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema clinical revoke all on tables from anon, authenticated;

-- Le tabelle create da migrazioni successive ricevono comunque i privilegi del motore agentico.
alter default privileges in schema public grant select, insert, update, delete on tables to aida_agent;
alter default privileges in schema public grant usage, select on sequences to aida_agent;
alter default privileges in schema public grant select on tables to authenticated;
