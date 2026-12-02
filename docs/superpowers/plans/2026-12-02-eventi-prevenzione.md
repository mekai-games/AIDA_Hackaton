# Eventi di prevenzione al centro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendere l'evento di prevenzione l'elemento principale: una tabella unica di eventi (qualunque organizzatore), prenotazione diretta dei posti, iscrizioni con condivisione facoltativa dei contatti, scheda «Eventi» con mappa nell'app iOS e gestione eventi nel Control Center.

**Architecture:** Nuova tabella `prevention_events` (+ `event_registrations`, `slots.event_id`) creata dalla migrazione `0006`, che migra le attività delle associazioni e aggancia i posti di screening a un evento per (sede, programma). Un nuovo servizio `services/prevention-events.ts` espone lettura, prenotazione (riusa lo Scheduling Agent), iscrizione e gestione, sotto il prefisso API `/prevention-events`. L'app iOS sostituisce la scheda Associazione con la scheda Eventi (MapKit); il Control Center aggiunge la pagina Eventi (Leaflet) e gli eventi nella pagina campagna.

**Tech Stack:** PostgreSQL (Supabase/PGlite) + RLS · Next.js 16 route handlers · zod (`@aida/contracts`) · node:test · SwiftUI + MapKit · Leaflet/react-leaflet (nuovo, solo client).

**Spec:** `docs/superpowers/specs/2026-12-02-eventi-prevenzione-design.md`

## Global Constraints

- Prefisso API `/prevention-events` (e `/me/prevention-events`); tipi di evento di sistema `prevention_event.*`. `/events` resta il registro di sistema.
- Temi (`topic`): `mammografia`, `cervicale`, `colon`, `vaccinazioni`, `cuore`, `stili_di_vita`, `generale`. Tipi (`kind`): `esame`, `informativa`, `incontro`, `accompagnamento`, `sportello`. Iter (`participation`): `posto`, `iscrizione`, `libero`. Stato: `draft`, `published`, `cancelled`.
- Iter `posto` solo per i programmi con posti: `mammografia`, `cervicale`.
- Un posto (`slots`) appartiene a un solo evento.
- Evento disponibile = `published` ∧ `ends_at > now()` ∧ (`posto`: ≥1 posto libero futuro; `iscrizione`: iscritti attivi < capienza o capienza nulla; `libero`: sempre).
- Prenotazione diretta per chiunque finché ci sono posti; posto preso nella stessa transazione con `update … where status='free' returning`. Con invito aperto dello stesso programma la prenotazione si lega all'invito (sposta l'appuntamento dell'invito se esiste).
- Iscrizione: `share_contact` facoltativo, default `false`; senza consenso l'organizzatore vede solo il numero. Per membri già collegati valgono gli ambiti condivisi.
- Un evento non si pubblica senza `lat`/`lng`.
- Scritture solo dal livello di servizio come `aida_agent` (Guardian); letture utente come `authenticated` con RLS.
- Deleghe: prenotare richiede ambito `appuntamenti_gestire`; iscriversi `supporto_richiedere`.
- Testi in italiano, tono esistente; nessun fornitore promosso, nessuna valutazione di idoneità individuale.
- **Sviluppo e test sempre sul database locale:** avviare il server con `AIDA_SECRETS_FILE=/dev/null` (PGlite, nessun dato condiviso toccato). Supabase si aggiorna solo nell'ultimo task.

## Review Focus

1. **Due prenotazioni simultanee sullo stesso posto** → una sola riesce, l'altra riceve 409 «posto appena occupato». Test nel Task 3.
2. **Persona invitata che prenota dalla mappa** → nessun secondo appuntamento; l'appuntamento dell'invito si sposta, l'invito risulta `spostato`/`confermato` e sparisce da «da raggiungere». Test nel Task 3.
3. **Evento in bozza o annullato** → invisibile all'app e agli altri enti, visibile all'organizzatore. Test nel Task 2.
4. **Iscrizione senza consenso a un evento di un'associazione non collegata** → la dashboard dell'associazione mostra solo il conteggio, nessun nome. Test nel Task 4.
5. **Delegato senza ambito `appuntamenti_gestire`** che prova a prenotare per la persona assistita → 403. Test nel Task 3.

---

### Task 1: Migrazione `0006` e seme

**Files:**
- Create: `supabase/migrations/0006_prevention_events.sql`
- Modify: `apps/web/src/server/seed.ts` (sezioni sedi/posti ~172–215, attività ~150, nuove righe eventi)
- Test: `apps/web/tests/api.test.ts` (test «database: ruoli, privilegi e RLS» esistente + nuovo test)

**Interfaces:**
- Produces: tabelle `public.prevention_events(id, organization_id, campaign_id, topic, kind, title, description, audience, participation, starts_at, ends_at, site_id, place_name, address, lat, lng, capacity, status, created_by, created_at, updated_at)`, `public.event_registrations(event_id, citizen_id, status, share_contact, created_at, created_by, primary key(event_id, citizen_id))`, colonna `slots.event_id uuid references prevention_events(id) on delete set null`, indice `slots(event_id, status, starts_at)`. Tabelle `association_activities` e `activity_participations` rimosse.
- RLS: `prevention_events` select per `authenticated` se `status='published'` oppure `organization_id = aida.org_id()` oppure organizzazione dell'associazione dell'utente (`exists (select 1 from associations a where a.id = aida.association_id() and a.organization_id = prevention_events.organization_id)`) oppure `aida.is_admin()`. `event_registrations` select se `aida.can_view_citizen(citizen_id, 'supporto_richiedere')` oppure l'evento è dell'organizzazione dell'utente (vedi sopra). `appointments`: nuova policy select per il personale dell'ente organizzatore: `aida.is_staff() and organization_id = aida.org_id()`. `citizens`: nuova policy select per `institutional_operator` se esiste un appuntamento non annullato della persona con `organization_id = aida.org_id()`. Privilegi: come 0003/0004 (select ad `authenticated`, CRUD ad `aida_agent`).

- [ ] **Step 1: Test che fallisce** — in `api.test.ts` aggiungi `test("eventi: tabella, posti agganciati e migrazione attività")` che con il token admin chiama `GET /admin/security-check` e verifica che la risposta contenga i nuovi controlli (Step 3) tutti `ok: true`.
- [ ] **Step 2: Esegui** `cd apps/web && AIDA_SECRETS_FILE=/dev/null npm run dev` (altro terminale) e `npm test` → FAIL (controlli assenti).
- [ ] **Step 3: Scrivi la migrazione** nell'ordine dello spec (crea; copia attività → eventi con stesso `id`, `published=false→draft`, `location`→`place_name` e `address`, `participation = case when capacity is not null then 'iscrizione' else 'libero' end`, `topic='generale'`, `ends_at = starts_at + interval '2 hours'`; copia iscrizioni con `share_contact=true` per chi era già membro attivo; per ogni (sede, programma) in `slots` crea un evento `esame`/`posto` con titolo `«Mammografia · {sede}»`/`«Pap test e HPV test · {sede}»` (per `solo_sabato`: `«Mammografia il sabato · {sede}»`), `organization_id` della sede, `campaign_id` della campagna attiva dello stesso programma, periodo = min/max dei posti, luogo dalla sede; `update slots set event_id`; drop delle vecchie tabelle; RLS e grant). In `apps/web/src/app/api/v1/admin/security-check/route.ts` aggiungi i controlli: `posti senza evento = 0` (programmi mammografia/cervicale), `aida_agent può scrivere prevention_events`, `authenticated non può scrivere prevention_events`.
- [ ] **Step 4: Aggiorna il seme** — sedi con coordinate già presenti; crea gli eventi per sede come la migrazione (posti con `event_id`); sostituisci le 4 attività con eventi di Rete Salute Demo con coordinate sintetiche plausibili vicino alle sedi (stessi titoli, `participation` come sopra, temi: «Come funziona lo screening» → `generale`/`informativa`, «Accompagnamento di gruppo · Unità mobile Colline» → `mammografia`/`accompagnamento`); aggiungi l'evento ASL «Giornata di prevenzione · Litorale» (`generale`, `incontro`, `libero`, `draft`, legato alla campagna in bozza) e un evento ASL `cuore`/`informativa`/`iscrizione` (capienza 40) per avere più temi sulla mappa. Iscrizioni demo: Giulia iscritta all'incontro informativo con `share_contact=true`.
- [ ] **Step 5: Esegui** `npm run db:reset` (server spento), riavvia con `AIDA_SECRETS_FILE=/dev/null`, `npm test` → PASS (tutti i test, compresi i vecchi).
- [ ] **Step 6: Commit** `git add supabase/migrations/0006_prevention_events.sql apps/web/src/server/seed.ts apps/web/src/app/api/v1/admin/security-check/route.ts apps/web/tests/api.test.ts && git commit -m "Eventi di prevenzione: tabella unica, posti agganciati, migrazione attività"`

### Task 2: Contratti e lettura eventi

**Files:**
- Modify: `packages/contracts/src/index.ts`
- Create: `apps/web/src/server/services/prevention-events.ts`
- Create: `apps/web/src/app/api/v1/prevention-events/route.ts`, `apps/web/src/app/api/v1/prevention-events/[id]/route.ts`, `apps/web/src/app/api/v1/prevention-events/[id]/slots/route.ts`
- Test: `apps/web/tests/api.test.ts`

**Interfaces:**
- Produces (contracts): `Topic`, `EventKind`, `Participation`, `EventStatus` (z.enum dei valori globali); `PreventionEvent = z.object({ id, title, description, audience: nullable string, topic, topicLabel, kind, kindLabel, participation, status, startsAt, endsAt, dateLabel, organizer: { id, name, kind: z.enum(["asl","association","platform"]), associationId: nullable uuid }, campaignId: nullable uuid, place: { name, address, lat: nullable number, lng: nullable number }, availability: { available: boolean, freeSlots: nullable int, registered: nullable int, capacity: nullable int, label: string }, me: { registered: boolean, appointmentId: nullable uuid } })`; `PreventionEventList = z.object({ items: z.array(PreventionEvent), topics: z.array(z.object({ key: Topic, label: string, count: int })) })`; `EventSlotDay = z.object({ day: string /* YYYY-MM-DD Roma */, label: string, free: int })`; `PreventionEventDetail = PreventionEvent.extend({ days: z.array(EventSlotDay) })`; `EventSlot = z.object({ slotId: uuid, startsAt: string, label: string })`. Aggiungi le route all'elenco `ROUTES`.
- Produces (server): `listPreventionEvents(user: SessionUser, f: { topic?: string | null; includeAll?: boolean; subject?: Subject | null }): Promise<PreventionEventList>` (includeAll = Control Center: anche bozze/annullati visibili per RLS e non disponibili); `getPreventionEvent(user, id, subject?): Promise<PreventionEventDetail>`; `eventSlots(user, id, day: string): Promise<EventSlot[]>`. Etichette tema: `mammografia→"Mammografia"`, `cervicale→"Pap test e HPV test"`, `colon→"Colon-retto"`, `vaccinazioni→"Vaccinazioni"`, `cuore→"Cuore e pressione"`, `stili_di_vita→"Stili di vita"`, `generale→"Prevenzione in generale"`.
- Routes: `GET /prevention-events?topic=&all=1` (`"any"` ruolo autenticato; `all=1` solo `OPERATORS`), `GET /prevention-events/{id}`, `GET /prevention-events/{id}/slots?day=YYYY-MM-DD`. Per `PERSONAL` il soggetto da `subjectFrom(ctx)` (persona assistita) popola `me`.

- [ ] **Step 1: Test che falliscono** — `test("eventi: Giulia vede eventi pubblicati con mappa e temi")`: `GET /prevention-events` come giulia → `PreventionEventList.parse`, esiste un evento `topic==="mammografia"` con `place.lat!==null` e `availability.freeSlots>0`; nessun evento `status!=="published"`. `test("eventi: bozza visibile solo all'organizzatore")`: come operatore con `?all=1` compare «Giornata di prevenzione · Litorale» (`draft`); come giulia non compare; come associazione con `?all=1` non compare. `test("eventi: giorni e orari liberi")`: dettaglio dell'evento mammografia ha `days.length>0`; `GET …/slots?day=days[0].day` → ≥1 `EventSlot`.
- [ ] **Step 2: Esegui** `npm test` → FAIL (404).
- [ ] **Step 3: Implementa** schemi, servizio (lettura come `withUser(claimsFor(user))`, disponibilità calcolata in SQL con sottoquery su `slots`/`event_registrations`; filtro disponibili quando non `includeAll`; ordinamento per prossima data utile) e route.
- [ ] **Step 4: Esegui** `npm test` e `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Eventi: contratti e API di lettura"` (file del task).

### Task 3: Prenotazione e iscrizione

**Files:**
- Modify: `apps/web/src/server/services/prevention-events.ts`, `apps/web/src/server/services/scheduling.ts`
- Create: `apps/web/src/app/api/v1/me/prevention-events/[id]/book/route.ts`, `apps/web/src/app/api/v1/me/prevention-events/[id]/register/route.ts`
- Delete: `apps/web/src/app/api/v1/me/activities/[id]/join/route.ts`; `joinActivity` in `community.ts`
- Test: `apps/web/tests/api.test.ts`

**Interfaces:**
- Consumes: `loadAppointment`, `rescheduleAppointment`, `confirmAppointment` (scheduling.ts), `resolveSubject`/`subjectFrom`, `track`/`emit`/`audit`/`notifyCitizen` (events.ts).
- Produces: in `scheduling.ts` `bookSlot(q: Q, citizenId: string, slotId: string, via: Via, actor: Actor, opts?): Promise<{ appointmentId: string; startsAt: string; siteName: string; label: string; moved: boolean }>` — regole: posto libero, futuro (≥1h), programma `mammografia|cervicale`; se esiste invito della persona con campagna dello stesso programma e stato non chiuso → se ha appuntamento attivo lo sposta con `rescheduleAppointment` (`moved:true`), altrimenti crea l'appuntamento con `invitation_id` e imposta invito `confermato`; altrimenti, se c'è un appuntamento attivo futuro dello stesso programma → sposta; altrimenti crea appuntamento (`organization_id` della sede, `title` «Mammografia»/«Pap test e HPV test», `status='confirmed'`, `confirmed_via`) prendendo il posto con `update … where status='free' returning`. Emette `appointment.confirmed` o `appointment.rescheduled`, notifica, `syncScreeningPathway`. In `prevention-events.ts`: `bookEvent(user, eventId, slotId, subject)`, `registerEvent(user, eventId, subject, shareContact: boolean)`, `unregisterEvent(user, eventId, subject)` (Community Agent; capienza controllata in transazione; evento `prevention_event.registered`/`.unregistered`).
- Routes: `POST /me/prevention-events/{id}/book` body `{ slotId: uuid, confirm: true }` → `{ appointment }` (stessa forma di `/me/appointments/{id}`); `POST /me/prevention-events/{id}/register` body `{ shareContact?: boolean }` → `{ eventId, registered: true }`; `DELETE` stessa route → `{ eventId, registered: false }`.

- [ ] **Step 1: Test che falliscono** — `test("prenotazione: senza conferma 400, con conferma appuntamento nuovo")` (persona senza invito di quel programma: usa Luca/Giulia secondo i dati del seme); `test("prenotazione: posto conteso, una sola riesce")` (due `book` in parallelo sullo stesso `slotId` → uno 200, uno 409); `test("prenotazione: persona invitata sposta l'appuntamento dell'invito")` (Giulia sul suo programma: dopo `book` `/me/appointments` ha lo stesso numero di appuntamenti attivi e l'appuntamento ha il nuovo `startsAt`); `test("prenotazione: delegato senza ambito → 403")`; `test("iscrizione: capienza, annullamento")` (register → registered; DELETE → false; `availability.registered` torna al valore iniziale).
- [ ] **Step 2: Esegui** `npm test` → FAIL.
- [ ] **Step 3: Implementa** `bookSlot`, servizi e route; rimuovi `joinActivity` e la route `/me/activities/{id}/join` (e dall'elenco `ROUTES`).
- [ ] **Step 4: Esegui** `npm test`, `npm run typecheck`, `npm run lint` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Eventi: prenotazione diretta dei posti e iscrizioni"`.

### Task 4: Punti che leggevano le attività

**Files:**
- Modify: `apps/web/src/server/services/personal.ts` (`today` ~237, `associationView` ~273), `apps/web/src/server/agents/navigator.ts` (~144), `apps/web/src/server/services/control.ts` (`associationDashboard` ~380), `apps/web/src/app/control/rete/page.tsx`, `packages/contracts/src/index.ts` (`Today.association.nextActivity`)
- Test: `apps/web/tests/api.test.ts`

**Interfaces:**
- `Today.association.nextActivity` mantiene nome e forma (`{ id, title, startsAt, dateLabel, location, kind }`), ora letto dal prossimo evento pubblicato dell'organizzazione dell'associazione (`location` = `place_name`).
- `/me/association`: `association.activities` rimosso; aggiunto `association.events: PreventionEvent[]` (eventi pubblicati disponibili dell'associazione).
- Navigator: lo strumento `attivita_associazione` diventa `eventi_vicini` con input `{ tema?: Topic }` → testo con i prossimi 5 eventi disponibili (titolo · data · luogo · disponibilità) e blocco `{ type: "events", items: PreventionEvent[] }`; non richiede più un'associazione collegata. Aggiorna descrizione strumento e prompt.
- `associationDashboard` (vista associazione): `activities` → `events: { id, title, kind, label, place, capacity, registered, contacts: { name, phone }[] }` dove `contacts` contiene solo iscritti con `share_contact` o membri attivi con ambito `contatti`.

- [ ] **Step 1: Test che fallisce** — `test("associazione: iscritti senza consenso solo contati")`: Luca (non collegato a Rete Salute Demo) si iscrive a un evento dell'associazione senza `shareContact`; `GET /associations/dashboard` come associazione → l'evento ha `registered` aumentato e nessun contatto di Luca. Aggiorna il test contratti `Today` se tocca `nextActivity`.
- [ ] **Step 2: Esegui** `npm test` → FAIL.
- [ ] **Step 3: Implementa** le modifiche sopra; pagina `/control/rete` mostra «Eventi» con iscritti e contatti condivisi; `useLiveRefresh` filtra anche `prevention_event`.
- [ ] **Step 4: Esegui** `npm test`, `npm run typecheck`, `npm run lint` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Eventi: oggi, assistente e dashboard associazione"`.

### Task 5: Control Center — pagina Eventi e campagne

**Files:**
- Modify: `apps/web/package.json` (+ `leaflet`, `react-leaflet`, `@types/leaflet`), `apps/web/src/components/control/Shell.tsx` (voce nav «Eventi», icona `MapPin`, ruoli `OPERATORS`), `apps/web/src/app/control/campagne/[id]/page.tsx`, `apps/web/src/server/services/control.ts` (`overview` per campagna include `events`)
- Create: `apps/web/src/app/control/eventi/page.tsx`, `apps/web/src/components/control/EventiMappa.tsx` (client, `dynamic(..., { ssr:false })`), `apps/web/src/components/control/EventoForm.tsx`, `apps/web/src/app/api/v1/prevention-events/[id]/slots/generate/route.ts`
- Modify: `apps/web/src/app/api/v1/prevention-events/route.ts` (POST), `apps/web/src/app/api/v1/prevention-events/[id]/route.ts` (PATCH)
- Test: `apps/web/tests/api.test.ts`

**Interfaces:**
- `createPreventionEvent(user, input: EventInput): Promise<{ id: string }>`; `updatePreventionEvent(user, id, patch: Partial<EventInput> & { status?: EventStatus })`; `generateSlots(user, id, g: { days: string[] /* YYYY-MM-DD */, from: "HH:MM", to: "HH:MM", durationMin: number }): Promise<{ created: number }>`. `EventInput` (contracts) = `{ title, description, audience?, topic, kind, participation, startsAt, endsAt, siteId?, placeName?, address?, lat?, lng?, capacity?, campaignId? }`.
- Regole: chi crea = organizzazione dell'utente (staff → `org_id`; associazione → `organization_id` dell'associazione); `campaignId` ammesso solo se la campagna è dell'ente dell'utente; `participation='posto'` solo per staff con `siteId` e topic `mammografia|cervicale`; pubblicare richiede `lat/lng` (dalla sede se `siteId`); solo l'organizzatore modifica; `cancelled` non si ripubblica. Generazione posti: solo eventi `posto` propri, `program` = topic, fasce entro `startsAt..endsAt`.
- POST/PATCH ruoli `OPERATORS`; generate ruoli `STAFF`.
- Eventi di sistema: `prevention_event.published` (bozza→pubblicato o creato pubblicato), `prevention_event.updated`, `prevention_event.cancelled`, con `organizationId` (e `associationId` se l'organizzatore è un'associazione) così lo stream li filtra come gli altri.

- [ ] **Step 1: Test che falliscono** — `test("eventi CC: associazione crea e pubblica un incontro")`; `test("eventi CC: pubblicare senza coordinate → 400")`; `test("eventi CC: associazione non può legare una campagna ASL → 403")`; `test("eventi CC: operatore genera posti per un open day")` (crea evento `posto` mammografia su sede, genera 1 giorno 9:00–10:00 da 20 min → `created===3`, l'evento risulta disponibile con `freeSlots===3`).
- [ ] **Step 2: Esegui** `npm test` → FAIL.
- [ ] **Step 3: Implementa** servizi e route; pagina `/control/eventi`: filtri tema/organizzatore/stato, mappa Leaflet (tessere OSM, segnaposto per luogo con conteggio) e tabella; «Nuovo evento» apre `EventoForm` (luogo da sede o clic sulla mappa per le coordinate); per gli eventi `posto` propri un riquadro «Genera posti». Pagina campagna: sezione «Eventi della campagna» (stessa riga della tabella) con «Nuovo evento» precompilato `campaignId`.
- [ ] **Step 4: Verifica nel browser** (`preview_start aida-web` con `AIDA_SECRETS_FILE=/dev/null`): come operatrice crea un evento, generane i posti, pubblicalo e vedilo sulla mappa; come associazione crea un incontro. `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Control Center: pagina Eventi, eventi nelle campagne"`.

### Task 6: App iOS — scheda Eventi

**Files:**
- Modify: `apps/ios/AidaPersonal/Core/Models.swift` (modelli evento; rimuovi `AssociationActivity`), `apps/ios/AidaPersonal/App/AidaPersonalApp.swift` (`TabKey.association` → `.events`), `apps/ios/AidaPersonal/App/RootView.swift` (pila e voce barra «Eventi», icona `map`), `apps/ios/AidaPersonal/Features/Today/TodayView.swift` (~214–230), `apps/ios/AidaPersonal/Features/Assistant/AssistantView.swift` (~700, blocco `events`), `apps/ios/AidaPersonal/Features/Profile/ProfileView.swift` (sezione «La tua associazione»), `apps/ios/AidaPersonal.xcodeproj/project.pbxproj` (nuovi file)
- Create: `apps/ios/AidaPersonal/Features/Events/EventsView.swift` (scheda: chip temi, `Map` con `Annotation` per luogo e conteggio, interruttore Mappa/Elenco, foglio in basso con gli eventi del luogo), `apps/ios/AidaPersonal/Features/Events/EventDetailView.swift` (scheda evento, iter), `apps/ios/AidaPersonal/Features/Events/SlotPickerSheet.swift` (giorni → orari → conferma), `apps/ios/AidaPersonal/Features/Events/EventsModel.swift`
- Move: contenuto di `Features/Association/AssociationView.swift` → `AssociationSection` usata dal Profilo (collegamento, ambiti, richieste, notizie); `SharingSheet` e `SupportRequestSheet` restano riutilizzati.

**Interfaces:**
- Consumes: API dei Task 2–3 tramite `APIClient.shared.get/post/delete(…, subject:)`.
- Swift: `struct PreventionEvent: Codable, Identifiable, Hashable` con i campi del contratto; `struct PreventionEventList`, `EventSlotDay`, `EventSlot`, `PreventionEventDetail`. `@Observable final class EventsModel { var list: PreventionEventList?; var topic: String? /* persistito in UserDefaults "eventsTopic" */; var mode: Mode /* .map | .list */; func reload(subject:) async; func book(eventId:slotId:subject:) async throws -> AppointmentDetail; func register(eventId:shareContact:subject:) async throws; func unregister(eventId:subject:) async throws }`.
- Mappa: `Map(initialPosition: .automatic)` che inquadra tutti gli eventi filtrati; un `Annotation` per coppia (lat,lng) arrotondata a 4 decimali, etichetta con numero se >1. Eventi senza coordinate solo nell'elenco. Elenco come alternativa completa per VoiceOver.
- Scheda evento: titolo, tema, data/periodo, mappa piccola + Indicazioni (`Directions`), «A chi è rivolto», descrizione, disponibilità, pulsante iter («Scegli giorno e ora» / «Partecipo» / «Aggiungi al calendario»), «Organizzato da …» in fondo con, per associazioni, «Chiedi aiuto» (`SupportRequestSheet`). Iscrizione: dialogo di conferma con `Toggle` «Lascia nome e telefono a {organizzatore} per essere ricontattata» (off) se organizzatore è associazione non collegata. Prenotazione: conferma esplicita come lo spostamento esistente; dopo il successo toast e `sync.reloadToken` aggiornato.
- Rimandi: da Oggi e dall'assistente «associazione» → `router.tab = .profile` (sezione associazione); prossimo evento in Oggi → apre `EventDetailView`.

- [ ] **Step 1: Implementa** modelli, `EventsModel`, viste e spostamenti; aggiungi i file al progetto Xcode.
- [ ] **Step 2: Compila** `npm run ios:build` → `** BUILD SUCCEEDED **`.
- [ ] **Step 3: Verifica nel simulatore** (server locale `AIDA_SECRETS_FILE=/dev/null`, app Profilo → Server → `http://localhost:3000`): come Giulia filtra «Mammografia», tocca il segnaposto Ospedale Centrale, prenota un orario (si sposta l'appuntamento dell'invito); come Luca iscriviti all'incontro di Rete Salute Demo senza condividere; elenco con VoiceOver leggibile; Profilo mostra «La tua associazione» con le richieste.
- [ ] **Step 4: Commit** `git commit -m "App: scheda Eventi con mappa, prenotazione e iscrizione"`.

### Task 7: Documentazione, Supabase e pubblicazione

**Files:**
- Modify: `docs/API.md` (sezione eventi, rimozione `/me/activities`), `docs/DEMO.md` (passi 10–12: Luca trova e prenota/iscrive dagli Eventi), `README.md` (tabella componenti), `docs/superpowers/specs/2026-12-02-eventi-prevenzione-design.md` (stato: approvato e implementato)

- [ ] **Step 1: Aggiorna i documenti.**
- [ ] **Step 2: Test completi in locale** `npm test` (server `AIDA_SECRETS_FILE=/dev/null`), `npm run typecheck`, `npm run lint`, `npm run build`, `npm run ios:build` → tutto PASS.
- [ ] **Step 3: Commit e push** `git push origin main`.
- [ ] **Step 4: Supabase** — chiedere all'utente prima di procedere: la migrazione `0006` si applica al primo avvio del server collegato a Supabase; poi «Ripristina la demo» (azzera e ripopola i dati condivisi con il nuovo seme). Avvia il server locale con il file dei segreti, verifica `aida.schema_migrations` contiene `0006_prevention_events.sql` e `GET /admin/security-check` tutto ok.
- [ ] **Step 5: Vercel** `npx vercel deploy --prod`, poi `AIDA_TEST_URL=https://aida-ruby.vercel.app/api/v1 npm test` → PASS.
