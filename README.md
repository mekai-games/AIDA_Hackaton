# Aida — Cura Connessa

**La prevenzione che fa il primo passo.**
Prototipo di un ecosistema che raggiunge le persone invitate ai programmi di prevenzione sul canale che hanno già (telefono fisso compreso), le accompagna fino all'appuntamento e collega enti sanitari, cittadini e associazioni in un unico stato condiviso.

> Prototipo dimostrativo per Beautiful Hack 2026 · Challenge "Cura Connessa". **Solo dati sintetici**, nessun dato sanitario reale. Chiamate e SMS **simulati**. Nessuna conformità normativa dichiarata. Licenza non commerciale (PolyForm Noncommercial 1.0.0).

## Cosa c'è

| Componente | Dove | Cosa fa |
|---|---|---|
| **Aida Web** | `apps/web` → `/` | Sito istituzionale: problema, funzionamento, ecosistema, app, rete, accessibilità, sicurezza, visione |
| **Aida Control Center** | `apps/web` → `/control` | Gestionale per ASL e associazioni: Oggi, Persone, Agenda, Eventi (mappa e gestione), Campagne, Rete, Aida dal vivo, Analisi |
| **Aida Intelligence** | `apps/web/src/server/agents` | 9 moduli agentici in un unico backend orchestrato, con Guardian deterministico |
| **Aida Personal** | `apps/ios` | App nativa SwiftUI per il cittadino (Oggi, Percorso, Aida, Eventi con mappa, Profilo) |
| **Aida Connect** | pagine `/c/{codice}`, `/d/{codice}`, modulo Associazioni | Rete di supporto: delegati, associazioni, volontari, link senza login |
| Backend condiviso | `apps/web/src/app/api/v1` + `supabase/migrations` | API REST v1 usate da web e iOS, database unico su Supabase (PostgreSQL con Row Level Security), registro eventi e modifiche, eventi in tempo reale via `NOTIFY` |
| Contratti | `packages/contracts` | Schemi zod condivisi, usati anche nei test di contratto |
| Design system | `assets/brand/tokens.json` | Token unici generati per web (CSS) e iOS (Swift) |

## Avvio rapido

Requisiti: Node 22+, Xcode 26 per l'app iOS, un progetto Supabase per il database condiviso (facoltativo in locale). Nessun Docker.

```bash
npm install
```

```bash
npm run dev
```

Apri http://localhost:3000. Al primo avvio il database viene creato con le migrazioni di `supabase/migrations` e popolato con i dati sintetici.

### Database condiviso (Supabase)

Tutti i servizi dell'ecosistema (Control Center, API per web e iOS, Aida Intelligence, integrazioni come il gestionale dell'ente) leggono e scrivono **un unico PostgreSQL su Supabase**, con gli stessi ruoli e la stessa Row Level Security. Anche gli eventi in tempo reale passano dal database (`NOTIFY` sul canale `aida_events`, consegnato solo dopo il commit), quindi un servizio separato li riceve senza condividere memoria con gli altri.

- **Connessione:** `DATABASE_URL` con la stringa **Session pooler** del progetto Supabase (pulsante *Connect* nella dashboard). In locale, se la variabile manca, viene letta da `AIDA_SECRETS_FILE` (default `~/.mekai-hub/aida.env`), fuori dal repository.
- **Migrazioni e dati sintetici:** applicati all'avvio dal primo servizio che si collega (lock consultivo: più servizi avviati insieme non si pestano i piedi). Il seme popola solo un database vuoto.
- **Ruoli:** `authenticated` (utenti, sola lettura filtrata da RLS), `aida_agent` (moduli agentici, niente schema clinico), proprietario (migrazioni, seme). La migrazione `0004_shared_database.sql` toglie i privilegi che Supabase concede di default ad `anon`/`authenticated`: la Data API pubblica non espone nulla.
- **Senza `DATABASE_URL`:** si usa PostgreSQL incorporato (PGlite, in `apps/web/.data`), utile solo per lavorare offline. Stesse migrazioni, stesso comportamento.

### Eventi di prevenzione

L'evento è ciò che si offre (data, luogo, posti), da qualunque organizzatore: ASL, associazioni, altri enti. La campagna è come lo si comunica (inviti, canali, risultati) e può promuovere più eventi. Nell'app il cittadino parte dal tema (mammografia, Pap test, cuore…), vede gli eventi disponibili sulla mappa e prenota un orario o si iscrive. I posti degli esami sono gli stessi per chi è invitato e per chi arriva dalla mappa. Design: [docs/superpowers/specs/2026-12-02-eventi-prevenzione-design.md](docs/superpowers/specs/2026-12-02-eventi-prevenzione-design.md).

### Online su Vercel

Il progetto Vercel `aida` pubblica `apps/web` (regione `fra1`, vicina al database a Francoforte). Le variabili segrete stanno solo su Vercel:

| Variabile | Valore |
|---|---|
| `DATABASE_URL` | Supabase **Transaction pooler** (porta 6543): adatto alle funzioni serverless |
| `DATABASE_LISTEN_URL` | Supabase **Session pooler** (porta 5432): ascolto degli eventi in tempo reale |
| `AIDA_JWT_SECRET` | firma delle sessioni (obbligatoria su Vercel) |
| `ANTHROPIC_API_KEY` | facoltativa: senza, gli agenti usano il motore a regole |

Per lavorare in locale sullo stesso database, una volta sola:

```bash
npx vercel login
```

```bash
npx vercel link --project aida
```

```bash
npx vercel env pull apps/web/.env.local
```

Per aggiornare i segreti su Vercel dal proprio file `~/.mekai-hub/aida.env` (senza stamparli): `bash scripts/vercel-env.sh`. Per pubblicare: `npx vercel deploy --prod`. Lo stream degli eventi del Control Center si chiude ogni ~4,5 minuti (limite delle funzioni) e il browser si ricollega recuperando dal registro gli eventi persi.

- **Control Center:** http://localhost:3000/accesso → account dimostrativi (operatrice ASL Demo, referente Rete Salute Demo, amministratore). Password degli account demo, se serve il form: definita in `apps/web/src/server/seed.ts` (`DEMO_PASSWORD`).
- **App iOS:** apri `apps/ios/AidaPersonal.xcodeproj`, avvia sul simulatore, accedi come Giulia o Luca (accesso dimostrativo). Di default l'app usa il server online (https://aida-ruby.vercel.app); per il server sul Mac: Profilo → Server → `http://localhost:3000`.
- **Gestionale simulato dell'ente:** http://localhost:3000/gestionale-simulato

**Claude** (Voice Agent, Memory Agent, Care Navigator, Insight Agent): chiave solo lato server in `ANTHROPIC_API_KEY`. In locale, se la variabile manca, viene letta da `AIDA_SECRETS_FILE` (default `~/.mekai-hub/aida.env`), fuori dal repository. Senza chiave ogni modulo usa un **motore a regole dichiarato** e la demo funziona comunque. Modello: `claude-opus-5-5` con fallback lato server in caso di rifiuto.

Altri comandi:

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run ios:build
```

```bash
npm run tokens
```

`npm test` esegue i test della logica deterministica e, se il server è attivo, i test di autorizzazione, RLS e contratti contro le API reali. Per ripristinare i dati: Control Center → Impostazioni → Ripristina la demo (svuota le tabelle e ripopola, sia su Supabase sia in locale). `npm run db:reset` a server spento elimina solo il database locale PGlite.

## La demo in 12 passi

Copione completo in [docs/DEMO.md](docs/DEMO.md).

1. Control Center → Oggi: 200 inviti sintetici; il filo mostra presentate, confermate, raggiunte e chi resta da raggiungere.
2. Campagna "Screening mammografico".
3. Persone → **Maria Rossi**: inviata, mai raggiunta, lettera tornata indietro, solo telefono fisso.
4. **Copione demo** (oppure "Chiama ora" e rispondi tu come Maria, scrivendo o al microfono).
5. Dal vivo: i segnali passano dalla membrana del Guardian e accendono Orchestrator, Outreach, Voice, Scheduling, Memory, Community.
6. Barriere registrate ("non ne ho bisogno", "lavoro fino alle 18").
7. Aida propone un sabato all'Unità mobile Colline.
8. Maria accetta: appuntamento spostato e confermato; Luca diventa delegato (consenso a voce registrato), SMS simulato al suo numero.
9. Cifre e filo aggiornati in tempo reale; il gestionale simulato riceve l'avviso "spostato".
10. **Aida Personal** con l'account di Luca: compare "Maria Rossi" tra le persone assistite, con il nuovo appuntamento e una notifica generica.
11. Luca chiede dall'app un accompagnamento a **Rete Salute Demo** (scheda di conferma esplicita).
12. Control Center come referente di Rete Salute Demo → Rete: la richiesta è in cima, con data e sede dell'appuntamento.

Aida funziona **con e senza smartphone**: Maria usa solo il fisso; Luca e Giulia usano l'app; Giulia può anche confermare dal link SMS senza login.

## Principi rispettati

Nessuna diagnosi, interpretazione di referti o sintomi, valutazione del rischio individuale, indicazione su farmaci o vaccini. Domande cliniche → medico; emergenze → 112, intercettate **prima** del modello linguistico. Assistente sempre dichiarato come automatico. Nessuna attività commerciale, nessun fornitore promosso nell'interfaccia. Rifiuti rispettati, massimo un contatto al giorno, supervisione umana per i fatti delicati. Dettagli in [docs/AUTORIZZAZIONI.md](docs/AUTORIZZAZIONI.md).

## Documentazione

- [API v1](docs/API.md) — contratti per web e iOS
- [Autorizzazioni e sicurezza](docs/AUTORIZZAZIONI.md) — ruoli, RLS, Guardian, privacy
- [Design system](docs/DESIGN-SYSTEM.md) — token, tipografia, stati, componenti, animazioni
- [Checklist P0/P1/P2](docs/CHECKLIST.md)
- [Copione della demo](docs/DEMO.md)
- [Redesign: analisi e specifiche](docs/redesign/README.md) — direzione artistica «Il filo»

## Fonti

Dati della challenge: adesione 2025 allo screening mammografico 58% e cervicale 44% (Osservatorio Nazionale Screening). Base di conoscenza dell'assistente: bozza dal documento di progetto basata su Ministero della Salute, Osservatorio Nazionale Screening e ISS/EpiCentro, **da verificare riga per riga sulle pagine ufficiali** prima di qualsiasi uso reale (`apps/web/src/server/agents/knowledge.ts`).
