-- Aida · 0005 · Volontari delle associazioni e casi affidati.
-- Quando Aida non riesce a raggiungere una persona (cascata esaurita), propone il volontario più adatto:
-- quartiere, lingua, disponibilità, competenze e carico di lavoro. L'affidamento lo conferma un operatore.

create table if not exists public.volunteers (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete cascade,
  name text not null,
  districts text[] not null default '{}',
  languages text[] not null default '{it}',
  -- telefono, visita (a casa), accompagnamento, auto
  skills text[] not null default '{}',
  -- lun, mar, mer, gio, ven, sab
  days text[] not null default '{}',
  -- mattina, pomeriggio, sera
  bands text[] not null default '{}',
  capacity int not null default 3 check (capacity between 1 and 10),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists volunteers_association on public.volunteers (association_id) where active;

alter table public.human_interventions add column if not exists volunteer_id uuid references public.volunteers(id) on delete set null;
-- La proposta di Aida: volontario scelto, alternative e motivi (spiegabili, senza dati clinici).
alter table public.human_interventions add column if not exists match jsonb;

alter table public.volunteers enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'volunteers' and policyname = 'volunteers_agent_all') then
    create policy volunteers_agent_all on public.volunteers for all to aida_agent using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'volunteers' and policyname = 'volunteers_read') then
    create policy volunteers_read on public.volunteers for select to authenticated
      using (aida.is_admin() or aida.app_role() = 'institutional_operator' or association_id = aida.association_id());
  end if;
end $$;
grant select on public.volunteers to authenticated;
grant select, insert, update, delete on public.volunteers to aida_agent;
