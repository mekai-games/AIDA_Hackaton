# API v1

Base: `/api/v1` · JSON camelCase · schemi zod in `packages/contracts/src/index.ts` (usati nei test di contratto) e modelli Codable in `apps/ios/AidaPersonal/Core`.

**Autenticazione**
- App iOS: `Authorization: Bearer <accessToken>` (1 ora) + `refreshToken` (30 giorni, ruotato a ogni uso, salvato in Keychain).
- Control Center: cookie `aida_session` httpOnly, SameSite=Lax.
- Nessuna chiave privilegiata nei client: la chiave del modello e i segreti stanno solo sul server.

**Persona di riferimento** (deleghe): header `X-Aida-Subject: <citizenId>` (o `?subject=`). Senza header: la persona stessa. Il server verifica delega attiva e ambito; altrimenti 404/403.

**Errori**: `{ "error": { "code", "message", "details" } }` — `400 bad_request|validation_error`, `401 unauthorized`, `403 forbidden|guardian_blocked`, `404 not_found` (anche per risorse di altri: non si rivela l'esistenza), `409 conflict|confirmation_required` (es. limite di frequenza: serve `override` motivato).

## Autenticazione

| Metodo | Percorso | Corpo | Risposta |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `Tokens` |
| POST | `/auth/demo` | `{ account: "giulia" \| "luca" \| "operatore" \| "associazione" \| "admin" }` (solo `AIDA_DEMO_MODE`) | `Tokens` |
| POST | `/auth/refresh` | `{ refreshToken }` | `Tokens` (il vecchio refresh è revocato) |
| POST | `/auth/logout` | `{ refreshToken }` | `{ ok }` |
| GET | `/auth/demo-accounts` | — | `{ enabled, notice, accounts[] }` |
| POST / DELETE | `/auth/session` | `{ account }` o `{ email, password }` | cookie web (solo enti e associazioni) |

## Aida Personal (cittadino e delegato)

| Metodo | Percorso | Note |
|---|---|---|
| GET | `/me` | utente, `subjects` (sé stessi + persone assistite con ambiti) |
| GET | `/me/today` | saluto, `nextAppointment`, `tasks`, `pathways`, `updates`, `association`, `newDocuments`, `suggestions` |
| GET | `/me/pathways` | percorsi paralleli con passi, appuntamenti, documenti e azioni; `progress` conta solo attività svolte |
| GET | `/me/appointments`, `/me/appointments/{id}` | `Appointment` con `canConfirm`, `canReschedule`, `canCancel` |
| POST | `/me/appointments/{id}/confirm` | Scheduling Agent |
| GET | `/me/appointments/{id}/alternatives?period=&saturday=` | `SlotOption[]` della sede più vicina |
| POST | `/me/appointments/{id}/reschedule` | `{ slotId, confirm: true }` — conferma esplicita obbligatoria, posto rivalidato |
| POST | `/me/appointments/{id}/reminder` | `{ enabled }` |
| GET | `/me/appointments/{id}/calendar` | file `.ics` con promemoria il giorno prima |
| GET | `/me/documents`, `/me/documents/{id}` | schema clinico: titolare o delegato con ambito `documenti`; contenuti sintetici, mai interpretati |
| GET | `/me/association` | profilo, eventi dell'associazione, comunicazioni, richieste, ambiti disponibili, elenco associazioni |
| POST | `/me/association/link` | `{ associationId, scopes[] }` — consenso esplicito e revocabile |
| POST | `/me/association/unlink` | `{ associationId }` |
| GET / POST | `/me/support-requests` | `{ kind, message, appointmentId?, preferredTime? }` |
| GET | `/prevention-events?topic=` | eventi di prevenzione disponibili (tutti gli organizzatori), con temi, luogo e coordinate, disponibilità e `me` (iscritto / appuntamento) |
| GET | `/prevention-events/{id}` · `/prevention-events/{id}/slots?day=YYYY-MM-DD` | dettaglio con giorni liberi; orari liberi del giorno (ora di Roma) |
| POST | `/me/prevention-events/{id}/book` `{ slotId, confirm: true }` | prenota un orario: chiunque, finché ci sono posti; con un invito o un appuntamento dello stesso programma lo **sposta** (mai due). Delega: `appuntamenti_gestire` |
| POST / DELETE | `/me/prevention-events/{id}/register` `{ shareContact? }` | iscrizione / annullamento. `shareContact` (default `false`): nome e telefono all'organizzatore solo con consenso. Delega: `supporto_richiedere` |
| GET | `/me/profile` | dati, preferenze, delegati, persone assistite, consensi, associazioni, assistenza |
| PATCH | `/me/preferences` | `contactPreference`, `preferredTimeBand`, `language`, `simplifiedCommunication`, `communicationNeeds`, `doNotContact` |
| GET / POST | `/me/delegates` | POST `{ name, phone, relation, scopes[], confirm: true }` |
| DELETE | `/me/delegates/{id}` | revoca immediata |
| POST | `/me/consents/{id}/revoke` | revoca consenso (e collegamento correlato) |
| GET | `/me/notifications` · POST `/me/notifications/{id}/read` · POST `/me/notifications/read-all` | `lockScreenText` sempre generico |
| GET | `/me/sync?since=ISO` | `{ serverTime, dataVersion, notifications[] }` — polling della continuità multicanale |

### Assistente

`POST /assistant/messages` `{ message, conversationId?, choice?: { slotId, appointmentId } }` → `{ conversationId, engine: "claude"|"regole"|"guardian", message: { id, role, createdAt, blocks[] } }`

Blocchi: `text`, `appointment`, `slots`, `confirm` (con `actionId`), `association`, `documents`, `directions`, `safety` (`level`, `callNumber: "112"` in emergenza), `done`, `support`, `suggestions`.

`POST /assistant/actions/{id}` `{ decision: "confirm" | "cancel" }` → esegue (o annulla) l'azione proposta, entro 30 minuti, con validazione lato server.

## Control Center

| Metodo | Percorso | Ruoli |
|---|---|---|
| GET | `/control/overview?campaignId=` | ente, admin |
| GET / POST | `/campaigns` · GET / PATCH `/campaigns/{id}` · POST `/campaigns/{id}/import` (CSV) | ente |
| GET | `/invitations?status&district&channel&q&sort&page&pageSize&campaignId` | ente, admin |
| GET | `/citizens/{id}` | scheda completa senza dati clinici, con `nextContact` spiegato |
| POST | `/invitations/{id}/call` `{ mode: "interattiva"\|"copione", override? }` | ente |
| GET | `/calls/{id}` · POST `/calls/{id}/turn` `{ text }` · POST `/calls/{id}/end` · GET `/calls/script` | ente |
| POST | `/invitations/{id}/sms` `{ override? }` | ente |
| POST | `/facts/{id}` `{ decision: "approve"\|"reject" }` | ente |
| GET | `/appointments?status&from&to&site` · PATCH `/appointments/{id}` `{ action: confirm\|cancel\|complete }` | ente |
| GET | `/associations/dashboard` | ente (vista aggregata) o associazione (solo propri iscritti e ambiti) |
| PATCH | `/support-requests/{id}` `{ status, response?, assignedTo? }` | associazione |
| GET | `/prevention-events?all=1` | ente, associazione: anche bozze e annullati propri, sedi dell'ente, `myOrganizationId` |
| POST · PATCH | `/prevention-events` · `/prevention-events/{id}` `{ …EventInput, status? }` | ente, associazione: crea in bozza, modifica, pubblica (servono le coordinate), annulla. Solo l'ente lega eventi alle proprie campagne e crea eventi con posti (mammografia, cervicale) |
| POST | `/prevention-events/{id}/slots/generate` `{ days[], from, to, durationMin }` | ente organizzatore: genera i posti di un evento con posti |
| GET | `/agents` · `/events?after&limit&type` · `/events/stream` (SSE: `event`, `pulse`, `ping`) | ente, admin, associazione (filtrati) |
| GET | `/interventions` · POST `/interventions/{id}` `{ resolution }` | ente, admin |
| GET | `/intelligence` · POST `/intelligence/analyze` · POST `/intelligence/proposals/{id}` | ente, admin |
| POST | `/simulation` | ente, admin — scenario con ipotesi dichiarate |
| GET | `/outbox` | SMS simulati |
| POST | `/admin/reset` · GET `/admin/security-check` | admin (reset anche ente in demo) |

## Pubbliche

| Metodo | Percorso | Note |
|---|---|---|
| GET / POST | `/public/links/{code}?k=c\|d` | pagina del link SMS (persona invitata o delegato): `{ action: "confirm" }` o `{ action: "reschedule", slotId }`; `?alternatives=1` per le date |
| GET | `/integration/alerts` | avvisi in uscita per il gestionale simulato |
| GET | `/health` | stato delle integrazioni (configurate o simulate) |
