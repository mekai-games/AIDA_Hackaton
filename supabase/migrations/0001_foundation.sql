-- Aida · 0001 · Fondamenta: schemi, ruoli, funzioni di contesto per Row Level Security.
-- Compatibile con Supabase (i ruoli esistenti non vengono ricreati) e con PGlite in locale.

create schema if not exists aida;
create schema if not exists clinical;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  -- Ruolo dei moduli agentici: minimo privilegio, nessun accesso allo schema clinico.
  if not exists (select 1 from pg_roles where rolname = 'aida_agent') then
    create role aida_agent nologin;
  end if;
end $$;

-- Le claim arrivano dal token firmato dal server e verificato prima di ogni transazione
-- (`select set_config('request.jwt.claims', ..., true)`), come in Supabase.
-- Su Supabase le claim applicative stanno in `app_metadata`: le funzioni leggono entrambe.
create or replace function aida.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;

create or replace function aida.claim(k text) returns text
language sql stable as $$
  select coalesce(aida.claims() ->> k, aida.claims() -> 'app_metadata' ->> k)
$$;

create or replace function aida.uid() returns uuid
language sql stable as $$ select nullif(aida.claims() ->> 'sub', '')::uuid $$;

create or replace function aida.app_role() returns text
language sql stable as $$ select aida.claim('app_role') $$;

create or replace function aida.org_id() returns uuid
language sql stable as $$ select nullif(aida.claim('org'), '')::uuid $$;

create or replace function aida.citizen_id() returns uuid
language sql stable as $$ select nullif(aida.claim('citizen'), '')::uuid $$;

create or replace function aida.association_id() returns uuid
language sql stable as $$ select nullif(aida.claim('association'), '')::uuid $$;

create or replace function aida.is_admin() returns boolean
language sql stable as $$ select aida.app_role() = 'administrator' $$;

create or replace function aida.is_staff() returns boolean
language sql stable as $$ select aida.app_role() in ('institutional_operator', 'administrator') $$;

grant usage on schema aida to authenticated, aida_agent, anon;
grant execute on all functions in schema aida to authenticated, aida_agent, anon;
