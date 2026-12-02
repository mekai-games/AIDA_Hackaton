# Eventi di prevenzione al centro — design

Data: 2 dicembre 2026 · Stato: approvato

## Perché

Oggi l'app Aida Personal mette al centro **l'associazione**: una scheda intera è dedicata a «la tua associazione» e alle sue attività. Chi usa l'app però parte da un interesse concreto («voglio fare una mammografia», «c'è un incontro sullo screening vicino a me?»), non da chi lo organizza.

Il cambio: **l'evento di prevenzione diventa l'elemento principale**. La persona sceglie un tema, vede su una mappa tutti gli eventi ancora disponibili, apre quello che le interessa e segue l'iter previsto (riservare un posto, iscriversi, presentarsi). Chi organizza o promuove l'evento (ASL, associazione, altro ente) diventa un dettaglio della scheda.

Lato enti, il Control Center resta lo strumento di chi organizza. Una **campagna** è la parte di comunicazione: chi invitare, con quali canali, con quali risultati. Un **evento** è ciò che si offre: data, luogo, posti. Una campagna può promuovere più eventi; un evento può non avere campagne.

## Obiettivi

1. Un'unica nozione di «evento di prevenzione», valida per qualunque organizzatore (ente sanitario o associazione).
2. Nell'app, una scheda **Eventi** con filtri per tema, **mappa** di tutti gli eventi disponibili e lista equivalente; scheda evento con l'azione giusta.
3. I posti degli esami di screening sono posti di un evento: chi arriva da un invito della campagna e chi arriva dalla mappa prenotano dagli stessi posti, con conteggi coerenti.
4. Nel Control Center: vista di tutti gli eventi; eventi dentro la pagina della campagna; creazione e gestione eventi per enti e associazioni.
5. Le attività attuali delle associazioni (con le iscrizioni già fatte) diventano eventi senza perdere dati.

## Non obiettivi

- Non si toccano inviti, chiamate, SMS, barriere, statistiche e agenti delle campagne: la logica di contatto resta com'è.
- Nessuna ricerca per indirizzo, geolocalizzazione continua o calcolo di percorsi: la mappa mostra gli eventi, la posizione dell'utente è facoltativa.
- Nessuna valutazione di idoneità individuale (età, rischio, storia clinica): l'evento dichiara a chi è rivolto con un testo, come le fonti ufficiali; Aida non decide per la persona.
- Niente web app per i cittadini: la parte cittadino resta l'app iOS (le pagine-link `/c` e `/d` restano come sono).

## Anti-obiettivi (sarebbe un fallimento anche se funzionasse)

- Una mappa affollata di centinaia di puntini uguali (es. un puntino per ogni fascia oraria di screening).
- L'app che suggerisce o promuove un ente/fornitore rispetto a un altro, o che mostra eventi commerciali.
- Prenotazioni dalla mappa che sfuggono all'ente: posti doppi, esami fuori dai posti dell'ASL, appuntamenti che il Control Center non vede.
- Perdere il flusso della demo (Maria, Luca, richiesta di accompagnamento a Rete Salute Demo).

## Vincoli

- Database unico su Supabase, migrazioni in `supabase/migrations` (prossime: `0006_…`), RLS e ruoli esistenti (`authenticated` sola lettura filtrata, scritture come `aida_agent` dal livello di servizio con Guardian).
- Contratti condivisi in `packages/contracts` (zod) usati da web, test e, per forma, dall'app iOS.
- Principi di Aida (README): nessuna diagnosi o indicazione clinica, nessuna attività commerciale, assistente dichiarato automatico, supervisione umana sui fatti delicati.
- App iOS SwiftUI esistente con il suo design system («Il filo», `DesignSystem/*`); MapKit è già usato nel dettaglio appuntamento.
- Online su Vercel: niente lavori lunghi lato server; le migrazioni si applicano all'avvio.

## Approcci considerati

| | Approccio | Pro | Contro |
|---|---|---|---|
| **A (scelto)** | Nuova tabella unica `prevention_events`; le attività delle associazioni migrano lì; i posti di screening (`slots`) si agganciano a un evento | Un'unica fonte per mappa, filtri, Control Center; regge nuovi tipi di evento; chiunque può organizzare | Migrazione dei dati e aggiornamento dei punti che leggono `association_activities` |
| B | Tabelle attuali, unite in sola lettura da un'API | Meno modifiche al database | Ogni fonte ha regole e azioni diverse; creare eventi «da chiunque» diventa un caso speciale per tipo |
| C | Allargare `association_activities` anche agli enti | Migrazione piccola | Una tabella «delle associazioni» usata da tutti; confonde chi legge il codice |

Scelta dell'utente: **A**, «con attenzione». Campagna ed evento restano due cose collegate (comunicazione ↔ offerta), non una tabella sola: inviti e agenti dipendono dalle campagne.

## Il modello

### Evento (`public.prevention_events`)

| Campo | Significato |
|---|---|
| `id` | uuid |
| `organization_id` | chi organizza (sempre un ente in `organizations`; le associazioni hanno già il loro `organization_id`) |
| `campaign_id` | facoltativo: la campagna che lo promuove |
| `topic` | tema per i filtri: `mammografia`, `cervicale`, `colon`, `vaccinazioni`, `cuore`, `stili_di_vita`, `generale` |
| `kind` | `esame`, `informativa`, `incontro`, `accompagnamento`, `sportello` |
| `title`, `description` | testi pubblici |
| `audience` | a chi è rivolto, testo libero dichiarativo (es. «Donne tra 50 e 69 anni invitate dal programma regionale») |
| `participation` | iter: `posto` (si riserva un orario tra i posti dell'evento), `iscrizione` (si conferma la partecipazione, con capienza), `libero` (ci si presenta, nessuna azione) |
| `starts_at`, `ends_at` | periodo in cui l'evento si svolge (una sera, un sabato, o un periodo di settimane per un punto di screening) |
| `site_id` | facoltativo: sede dell'ente (eredita nome, indirizzo, coordinate) |
| `place_name`, `address`, `lat`, `lng` | luogo quando non è una sede (biblioteca, piazza, sede associativa); con `site_id` si copiano dalla sede |
| `capacity` | per `iscrizione`; per `posto` la capienza sono i posti (`slots`) |
| `status` | `draft`, `published`, `cancelled` |
| `created_by`, `created_at`, `updated_at` | |

Un evento è **disponibile** se `status = 'published'`, `ends_at > now()` e (per `posto`) ha almeno un posto libero futuro, (per `iscrizione`) iscritti < capienza.

### Posti e prenotazioni

- `slots` riceve `event_id` (facoltativo). Ogni posto di screening appartiene a un evento: la migrazione crea, per ogni coppia (sede, programma) con posti, un evento `esame`/`posto` che copre il periodo dei posti (es. «Mammografia · Ospedale Centrale», fino al 6 gennaio). Così la mappa mostra **un punto per sede**, non uno per orario.
- Gli appuntamenti continuano a usare `slots` come oggi (inviti, spostamenti, Scheduling Agent): nessuna modifica alla logica, il posto preso resta preso per tutti.
- **Iscrizioni** (`public.event_registrations`: `event_id`, `citizen_id`, `status` `attiva|annullata`, `share_contact` (consenso facoltativo a lasciare nome e telefono all'organizzatore), `created_at`, `created_by`) sostituiscono `activity_participations`.

### Campagne

Restano `prevention_campaigns`, con inviti e statistiche. Gli eventi con `campaign_id` sono «gli eventi della campagna». La campagna «Giornata di prevenzione · Litorale» (oggi in bozza, tipo `giornata`) avrà il suo evento.

### Migrazione `0006_prevention_events.sql`

1. Crea `prevention_events`, `event_registrations`, aggiunge `slots.event_id`.
2. Copia `association_activities` → `prevention_events` (stesso `id`; `organization_id` = organizzazione dell'associazione; `topic` = `generale` salvo titoli riconoscibili; `kind` dal vecchio `kind`; `participation` = `iscrizione` se c'è capienza, altrimenti `libero`; `published=false` → `draft`, altrimenti `published`; il testo `location` va in `place_name` e in `address`; coordinate vuote se non note).
3. Copia `activity_participations` → `event_registrations`.
4. Crea gli eventi per (sede, programma) e aggancia i posti esistenti.
5. Rimuove `association_activities` e `activity_participations`.
6. RLS: eventi `published` leggibili da tutti gli `authenticated`; bozze solo dal proprio ente/associazione e dall'amministratore. Iscrizioni: la persona (o chi la rappresenta con delega) vede le proprie; l'organizzatore vede le iscrizioni ai propri eventi (nome visibile solo se l'iscrizione lo prevede: per gli eventi associativi, come oggi, nome e recapito secondo gli ambiti condivisi). Scritture solo dal livello di servizio.

Il seme (`seed.ts`) crea direttamente eventi coerenti: i punti di screening, gli incontri di Rete Salute Demo con coordinate plausibili, un open day di mammografia di sabato all'Unità mobile Colline (campagna mammografica), e l'evento della giornata Litorale.

## Esperienza nell'app (iOS)

### Scheda «Eventi» (al posto di «Associazione»)

```
 Eventi                               [Giulia ▾]
 ┌─────────────────────────────────────────────┐
 │ (Tutti) (Mammografia) (Cervicale) (Incontri)…│  ← filtri per tema
 ├─────────────────────────────────────────────┤
 │                 MAPPA                        │
 │      ● Ospedale Centrale (2)                 │  ← un punto per luogo,
 │            ● Biblioteca Litorale             │    numero se più eventi
 │   ● Unità mobile Colline                     │
 ├─────────────────────────────────────────────┤
 │ [ Mappa | Elenco ]                           │
 │ Sab 12 dic · Mammografia                     │  ← scheda in basso con
 │ Open day all'Unità mobile Colline            │    gli eventi del punto
 │ 14 posti liberi                    Apri ›    │    toccato (o i prossimi)
 └─────────────────────────────────────────────┘
```

- Filtri: chip per tema, «Tutti» predefinito. Il tema scelto si ricorda.
- Mappa: centrata sul distretto della persona (dato già noto) o sulla posizione se l'utente la concede; un segnaposto per luogo, con il numero di eventi se più d'uno.
- Elenco: stessi eventi in ordine di data, con tema, luogo, disponibilità. Accessibile (VoiceOver) come alternativa completa alla mappa.
- Eventi a cui la persona è già iscritta o con un appuntamento: segnati.

### Scheda evento

Titolo, tema, data o periodo, luogo (mappa piccola + Indicazioni), **a chi è rivolto**, descrizione, disponibilità («14 posti liberi», «8 posti su 20», «accesso libero»), il pulsante dell'iter, e in fondo «Organizzato da …» (con, per le associazioni, recapiti e «Chiedi aiuto all'associazione»).

Iter:
- **posto** → scelta di giorno e orario tra i posti liberi → conferma esplicita (come lo spostamento attuale) → appuntamento **confermato subito**, visibile in Oggi/Percorso e nell'Agenda dell'ente. **Chiunque può prenotare finché ci sono posti**, con o senza invito: lo scopo di Aida è aumentare l'affluenza, e i posti esauriti sono un risultato, non un rischio. Il database è l'unica fonte: il posto viene preso nella stessa transazione (nessun doppione anche con prenotazioni simultanee).
  - Se la persona ha un **invito aperto** per lo stesso programma, la prenotazione si lega all'invito: se esiste già un appuntamento dell'invito viene **spostato** sul nuovo posto (riusa lo spostamento esistente), altrimenti il nuovo appuntamento porta `invitation_id` e l'invito risulta confermato. Così la campagna lo conta e gli agenti smettono di sollecitarla.
  - Se **non ha un invito**, l'appuntamento nasce senza invito, con `organization_id` dell'organizzatore dell'evento. L'ente lo vede in Agenda anche se la persona non appartiene ai suoi elenchi (le regole di visibilità vanno estese: il personale vede gli appuntamenti presi nei propri eventi e i dati minimi della persona necessari a gestirli).
  - Se ha già un appuntamento attivo per lo stesso programma (non legato a inviti), l'azione proposta è spostarlo, non crearne un secondo.
- **iscrizione** → conferma («Partecipi a …?») → iscrizione; annullabile. Nella conferma, se l'organizzatore è un'associazione a cui la persona non è collegata, una casella facoltativa (non spuntata): «Lascia nome e telefono a {associazione} per essere ricontattata». Senza spunta l'associazione vede solo il numero degli iscritti; per chi è già collegato valgono gli ambiti condivisi.
- **libero** → nessuna azione, solo «Aggiungi al calendario» e Indicazioni.

### Dove finisce il resto della scheda «Associazione»

- Collegamento con un'associazione e ambiti condivisi → **Profilo** («La tua associazione»), stessa logica e stessi fogli di oggi.
- «Chiedi aiuto» (richieste di supporto, accompagnamento) → nella scheda dell'evento organizzato da un'associazione, nel dettaglio appuntamento (già presente: «Chiedi un accompagnatore») e nel Profilo. Le richieste inviate restano visibili nel Profilo.
- Notizie dell'associazione (`association_posts`) → nella pagina dell'associazione raggiungibile da «Organizzato da» e dal Profilo.
- Rimandi da Oggi e dall'assistente che aprivano la scheda Associazione → aprono il Profilo, sezione associazione.

## Control Center

- **Nuova pagina «Eventi»** (enti e associazioni): elenco e mappa di tutti gli eventi disponibili di tutti gli organizzatori (sola lettura per quelli altrui), con filtri per tema, organizzatore, stato. Per i propri: crea, modifica, pubblica, annulla; posti presi/liberi o iscritti/capienza.
- **Pagina campagna**: nuova sezione «Eventi della campagna» con gli stessi dati e «Nuovo evento» già legato alla campagna.
- **Rete (vista associazione)**: le «attività» diventano gli eventi dell'associazione, con iscritti, come oggi.
- Creazione evento: titolo, tema, tipo, iter, periodo, luogo (sede dell'ente o luogo libero con coordinate), a chi è rivolto, descrizione, capienza; per gli eventi `posto` di un ente sanitario: sede e programma, e i posti si generano per fasce (giorni, orari, durata) — la generazione dei posti è nuova ma semplice.

## API (v1)

Prefisso **`/prevention-events`**: `/events` esiste già ed è il registro degli eventi di sistema (Dal vivo, stream SSE). Anche i tipi di evento di sistema nuovi usano il prefisso `prevention_event.*` per non confondersi.

- `GET /prevention-events?topic=&from=&to=` → eventi disponibili (per app e Control Center), con disponibilità calcolata, organizzatore, luogo e coordinate, e per l'utente se è già iscritto/prenotato.
- `GET /prevention-events/{id}` → dettaglio; per `posto` anche i giorni con posti liberi; `GET /prevention-events/{id}/slots?day=` → orari liberi.
- `POST /me/prevention-events/{id}/book` `{ slotId, confirm }` → crea l'appuntamento o sposta quello esistente dello stesso programma (Scheduling Agent, conferma esplicita come oggi).
- `POST /me/prevention-events/{id}/register` · `DELETE /me/prevention-events/{id}/register` → iscrizione (Community Agent).
- Control Center: `POST /prevention-events`, `PATCH /prevention-events/{id}`, `POST /prevention-events/{id}/slots` (generazione posti), `GET /campaigns/{id}` include gli eventi.
- Rimossi: `/me/activities/{id}/join`. `/me/association` resta (collegamento, richieste, notizie) ma senza `activities`.
- Contratti zod aggiornati in `packages/contracts`, con test di contratto.

Eventi di sistema nuovi per il tempo reale e «Dal vivo»: `prevention_event.published`, `prevention_event.updated`, `prevention_event.cancelled`, `prevention_event.registered`, `prevention_event.unregistered`; le prenotazioni riusano `appointment.*`.

## Cosa decide chi costruisce

- Nomi esatti di colonne, endpoint e componenti, purché coerenti con il codice esistente.
- Raggruppamento dei segnaposto e stile della mappa nel design system «Il filo».
- Come generare i posti per fasce nel Control Center (form semplice).
- Testi e microcopy, nel tono esistente.
- Test: aggiornare quelli che toccano attività/associazioni; aggiungere test su disponibilità, prenotazione senza doppioni, RLS degli eventi in bozza, contratti.

## Decisioni prese dopo la revisione (scelte di chi progetta, da verificare)

1. **Prefisso API `/prevention-events`** e tipi `prevention_event.*` (collisione con `/events` esistente).
2. **Iter `posto` solo per i programmi con posti esistenti** (`mammografia`, `cervicale`; `visita` resta interno). Gli eventi di altri temi (colon, vaccinazioni, cuore, stili di vita) usano `iscrizione` o `libero`. Allargare i programmi con posti è un lavoro successivo (vincolo `slots.program` e Scheduling Agent).
3. **Un posto appartiene a un solo evento.** Niente open day sovrapposti a un evento per sede: l'Unità mobile Colline lavora solo il sabato, quindi il suo evento per sede si chiama «Mammografia il sabato · Unità mobile Colline» e copre già gli open day. Un ente che vuole una sessione speciale la crea con posti propri (generati per quell'evento).
4. **Coordinate:** il seme le assegna a mano a sedi e luoghi delle associazioni. Nel Control Center un evento non si pubblica senza coordinate (posizione scelta sulla mappa o presa dalla sede). Un evento senza coordinate compare solo nell'elenco.
5. **Campagne e associazioni:** solo il personale dell'ente che possiede la campagna lega eventi alla campagna. Le associazioni creano eventi propri, senza campagna. La «Giornata di prevenzione · Litorale» è organizzata dalla ASL (evento in bozza finché la campagna è in bozza); Rete Salute Demo può avere un suo evento collegato per contenuto, non per campagna.
6. **Mappa nel Control Center:** nuova dipendenza leggera (Leaflet con tessere OpenStreetMap), solo lato client.
7. **Delega:** per iscriversi o prenotare a nome di qualcuno valgono gli ambiti già usati (`appuntamenti_gestire` per le prenotazioni, `supporto_richiedere` per le iscrizioni, come l'attuale «partecipa»).
8. **Annullare l'iscrizione** è nuovo (oggi non esiste): previsto.
9. **Punti di codice che leggono le attività e vanno aggiornati:** `personal.ts` (Oggi e `/me/association`), `navigator.ts` (assistente), `control.ts` (`associationDashboard`) e la pagina `/control/rete`, `community.ts` (`joinActivity`), app iOS (`AssociationView`, `TodayView`, `AssistantView`, `Models.swift`), `seed.ts`, contratti e test.
10. **Comportamento nuovo, non solo migrazione:** oggi vede e si iscrive alle attività solo chi è collegato all'associazione. Con gli eventi chiunque vede e si iscrive a quelli pubblicati.

## Decisioni dell'utente

- **Prenotazione diretta per tutti** finché ci sono posti, con o senza invito; con invito la prenotazione si lega all'invito (vedi «Scheda evento»). Esaurire i posti è l'obiettivo, non un rischio.
- **Iscrizioni agli eventi delle associazioni:** l'associazione vede solo il numero degli iscritti, salvo consenso facoltativo a lasciare nome e telefono al momento dell'iscrizione; per i membri già collegati valgono gli ambiti condivisi.
