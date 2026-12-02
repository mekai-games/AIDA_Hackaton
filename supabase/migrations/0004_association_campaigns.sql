-- Campagne delle associazioni: iniziative di un periodo (accompagnamento, sportelli, passaggi)
-- che il cittadino vede nell'app anche senza essersi collegato a un'associazione.
create table public.association_campaigns (
  id uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations(id) on delete cascade,
  title text not null,
  summary text not null,
  body text not null,
  how_to_join text not null,
  area text not null,
  starts_on date not null,
  ends_on date not null,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index association_campaigns_active on public.association_campaigns (published, ends_on);

alter table public.association_campaigns enable row level security;
create policy association_campaigns_agent_all on public.association_campaigns for all to aida_agent using (true) with check (true);
create policy association_campaigns_read on public.association_campaigns for select to authenticated
  using (published or aida.association_id() = association_id);
grant select on public.association_campaigns to authenticated;
grant select, insert, update, delete on public.association_campaigns to aida_agent;
