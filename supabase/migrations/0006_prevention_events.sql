-- Aida · 0006 · Eventi di prevenzione al centro.
-- Un evento è ciò che si offre (data, luogo, posti); una campagna è come lo si comunica.
-- Qualunque ente (ASL, associazione) può organizzare eventi. Le attività delle associazioni
-- diventano eventi e i posti di screening appartengono a un evento per (sede, programma).
-- Spec: docs/superpowers/specs/2026-12-02-eventi-prevenzione-design.md

-- ───────────── Tabelle ─────────────
create table public.prevention_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  campaign_id uuid references public.prevention_campaigns(id) on delete set null,
  topic text not null check (topic in ('mammografia', 'cervicale', 'colon', 'vaccinazioni', 'cuore', 'stili_di_vita', 'generale')),
  kind text not null check (kind in ('esame', 'informativa', 'incontro', 'accompagnamento', 'sportello')),
  title text not null,
  description text not null default '',
  audience text,
  participation text not null check (participation in ('posto', 'iscrizione', 'libero')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  site_id uuid references public.sites(id),
  place_name text not null,
  address text,
  lat double precision,
  lng double precision,
  capacity int check (capacity is null or capacity > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  -- L'iter "posto" vale solo per i programmi con posti di screening.
  check (participation <> 'posto' or topic in ('mammografia', 'cervicale')),
  -- Un evento pubblicato deve stare sulla mappa.
  check (status <> 'published' or (lat is not null and lng is not null))
);
create index prevention_events_lookup on public.prevention_events (status, ends_at, topic);
create index prevention_events_org on public.prevention_events (organization_id);
create index prevention_events_campaign on public.prevention_events (campaign_id);

create table public.event_registrations (
  event_id uuid not null references public.prevention_events(id) on delete cascade,
  citizen_id uuid not null references public.citizens(id) on delete cascade,
  status text not null default 'attiva' check (status in ('attiva', 'annullata')),
  -- Consenso facoltativo a lasciare nome e telefono all'organizzatore.
  share_contact boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, citizen_id)
);
create index event_registrations_citizen on public.event_registrations (citizen_id);

alter table public.slots add column event_id uuid references public.prevention_events(id) on delete set null;
create index slots_event on public.slots (event_id, status, starts_at);

-- ───────────── Migrazione delle attività delle associazioni ─────────────
insert into public.prevention_events (id, organization_id, topic, kind, title, description, participation, starts_at, ends_at, place_name, address, capacity, status, created_at)
select a.id, s.organization_id,
       case when a.title ilike '%mammograf%' or a.title ilike '%colline%' then 'mammografia' else 'generale' end,
       a.kind,
       a.title, a.description,
       case when a.capacity is not null then 'iscrizione' else 'libero' end,
       a.starts_at, a.starts_at + interval '2 hours',
       a.location, a.location, a.capacity,
       -- Le attività migrate non hanno coordinate: restano in bozza finché l'organizzatore non le colloca.
       'draft', a.created_at
from public.association_activities a join public.associations s on s.id = a.association_id;

-- Coordinate dei luoghi dimostrativi noti (dati sintetici del prototipo), così restano pubblicati.
update public.prevention_events e set lat = v.lat, lng = v.lng, status = 'published'
from (values
  ('Sede Rete Salute Demo, Via dei Tigli 12', 41.9071, 12.4893),
  ('Casa della Comunità Est', 41.8986, 12.5482),
  ('Piazza del Mercato, Colline', 41.8125, 12.6744),
  ('Biblioteca di quartiere, Litorale', 41.7352, 12.2877)
) as v(place, lat, lng)
where e.place_name = v.place
  and exists (select 1 from public.association_activities a where a.id = e.id and a.published);

insert into public.event_registrations (event_id, citizen_id, share_contact, created_at)
select p.activity_id, p.citizen_id,
       exists (select 1 from public.association_memberships m join public.association_activities a on a.association_id = m.association_id
               where a.id = p.activity_id and m.citizen_id = p.citizen_id and m.status = 'active'),
       p.created_at
from public.activity_participations p;

-- ───────────── Un evento per (sede, programma) con i posti di screening ─────────────
with g as (
  select sl.site_id, sl.program, min(sl.starts_at) as first_at, max(sl.starts_at + make_interval(mins => sl.duration_min)) as last_at
  from public.slots sl where sl.program in ('mammografia', 'cervicale')
  group by sl.site_id, sl.program
)
insert into public.prevention_events (organization_id, campaign_id, topic, kind, title, description, audience, participation, starts_at, ends_at, site_id, place_name, address, lat, lng, status)
select s.organization_id,
       (select c.id from public.prevention_campaigns c where c.organization_id = s.organization_id and c.program = g.program and c.status = 'active' order by c.starts_on desc limit 1),
       g.program, 'esame',
       case when g.program = 'mammografia' then (case when s.saturday = 'solo_sabato' then 'Mammografia il sabato · ' else 'Mammografia · ' end) || s.name
            else 'Pap test e HPV test · ' || s.name end,
       case when g.program = 'mammografia' then 'Mammografia di screening gratuita del programma regionale. Scegli giorno e orario tra i posti liberi.'
            else 'Pap test o HPV test di screening gratuito del programma regionale. Scegli giorno e orario tra i posti liberi.' end,
       case when g.program = 'mammografia' then 'Donne tra 50 e 69 anni, come previsto dal programma di screening'
            else 'Donne tra 25 e 64 anni, come previsto dal programma di screening' end,
       'posto', g.first_at, g.last_at, s.id, s.name, s.address, s.lat, s.lng,
       case when s.lat is not null and s.lng is not null then 'published' else 'draft' end
from g join public.sites s on s.id = g.site_id;

update public.slots sl set event_id = e.id
from public.prevention_events e
where e.site_id = sl.site_id and e.topic = sl.program and e.participation = 'posto' and sl.event_id is null;

-- ───────────── Vecchie tabelle ─────────────
drop table public.activity_participations;
drop table public.association_activities;

-- ───────────── Autorizzazioni ─────────────
alter table public.prevention_events enable row level security;
alter table public.event_registrations enable row level security;
grant select on public.prevention_events, public.event_registrations to authenticated;
grant select, insert, update, delete on public.prevention_events, public.event_registrations to aida_agent;
revoke all on public.prevention_events, public.event_registrations from anon;
-- Come per le altre tabelle pubbliche (0003): i moduli agentici scrivono, dopo i controlli del livello di servizio.
create policy prevention_events_agent_all on public.prevention_events for all to aida_agent using (true) with check (true);
create policy event_registrations_agent_all on public.event_registrations for all to aida_agent using (true) with check (true);

-- L'organizzazione dell'utente: l'ente (operatori) o l'ente dell'associazione (referenti).
create or replace function aida.user_org() returns uuid
language sql stable security definer set search_path = public, aida as $$
  select coalesce(aida.org_id(), (select a.organization_id from associations a where a.id = aida.association_id()))
$$;
grant execute on function aida.user_org() to authenticated, aida_agent;

create policy prevention_events_read on public.prevention_events for select to authenticated
  using (status = 'published' or organization_id = aida.user_org() or aida.is_admin());

create policy event_registrations_read on public.event_registrations for select to authenticated
  using (
    aida.can_view_citizen(citizen_id, 'supporto_richiedere')
    or exists (select 1 from prevention_events e where e.id = event_id and e.organization_id = aida.user_org())
  );

-- Chi prenota da un evento senza invito: l'ente organizzatore vede l'appuntamento e la persona.
create policy appointments_organizer on public.appointments for select to authenticated
  using (aida.is_staff() and organization_id = aida.org_id());

create or replace function aida.has_appointment_with_org(c uuid) returns boolean
language sql stable security definer set search_path = public, aida as $$
  select exists (select 1 from appointments a where a.citizen_id = c and a.organization_id = aida.org_id() and a.status <> 'cancelled')
$$;
grant execute on function aida.has_appointment_with_org(uuid) to authenticated;

create policy citizens_organizer on public.citizens for select to authenticated
  using (aida.app_role() = 'institutional_operator' and aida.has_appointment_with_org(id));
