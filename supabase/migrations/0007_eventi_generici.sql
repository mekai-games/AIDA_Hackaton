-- Aida · 0007 · Eventi di prevenzione più generici.
-- Più temi e tipi (con «altro»), eventi online senza posizione sulla mappa, posti prenotabili per qualunque tema.

-- ───────────── Temi e tipi ─────────────
alter table public.prevention_events drop constraint if exists prevention_events_topic_check;
alter table public.prevention_events add constraint prevention_events_topic_check check (topic in (
  'mammografia', 'cervicale', 'colon', 'vaccinazioni', 'cuore', 'diabete', 'pelle', 'vista_udito', 'bocca',
  'salute_mentale', 'stili_di_vita', 'generale', 'altro'
));

alter table public.prevention_events drop constraint if exists prevention_events_kind_check;
alter table public.prevention_events add constraint prevention_events_kind_check check (kind in (
  'esame', 'vaccinazione', 'informativa', 'incontro', 'laboratorio', 'attivita_fisica', 'online', 'accompagnamento', 'sportello', 'altro'
));

-- ───────────── Eventi online ─────────────
alter table public.prevention_events add column if not exists online_url text check (online_url is null or online_url ~* '^https?://');

-- Un evento pubblicato sta sulla mappa oppure è online.
alter table public.prevention_events drop constraint if exists prevention_events_check2;
alter table public.prevention_events drop constraint if exists prevention_events_published_place_check;
alter table public.prevention_events add constraint prevention_events_published_place_check
  check (status <> 'published' or (lat is not null and lng is not null) or online_url is not null);

-- ───────────── Posti per qualunque tema ─────────────
alter table public.prevention_events drop constraint if exists prevention_events_check1;

alter table public.slots drop constraint if exists slots_program_check;
alter table public.slots add constraint slots_program_check check (program in (
  'mammografia', 'cervicale', 'colon', 'vaccinazioni', 'cuore', 'diabete', 'pelle', 'vista_udito', 'bocca',
  'salute_mentale', 'stili_di_vita', 'generale', 'altro', 'visita'
));

-- Gli appuntamenti presi su eventi non di screening sono «prestazioni».
alter table public.appointments drop constraint if exists appointments_kind_check;
alter table public.appointments add constraint appointments_kind_check check (kind in ('screening', 'visita', 'controllo', 'prestazione'));
