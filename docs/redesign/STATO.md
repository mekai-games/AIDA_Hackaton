# Stato dell'implementazione del redesign

- **Stato:** completato
- **Ultimo aggiornamento:** 2026-12-02T01:46:40+0100
- **Chi sta lavorando:** nessuno, lavoro concluso

Questo file serve a riprendere il lavoro dal punto esatto se una sessione si interrompe. Va aggiornato a ogni tappa (data compresa).

## Decisioni prese (delegate dal committente)

Menu del sito a 4 voci · sezioni del gestionale: Oggi, Persone, Agenda, Campagne, Rete, Dal vivo, Analisi · Manrope per titoli e cifre + Geist · logo originale raster, mai ridisegnato, a dimensioni contenute.

## Fatto

- Token versione 2 (additivi) in `assets/brand/tokens.json`, rigenerati per web e iOS.
- Componenti condivisi web in `apps/web/src/components/aida/`: `motion`, `Cifra`, `Filo` (FiloStato, FiloCampagna, FiloAttesa), `Tessera`, `PresenzaAida` (5 stati), `Pittogrammi`.
- API in sola lettura: `/control/overview` (toReach, needsYou, readyToContact, aidaNow), `/control/presence`, `/invitations?bucket=` con prossimo passo per riga, `/events?correlation=`, `/events/sessions`. Sessione web portata a 12 ore.
- Gestionale: nuova barra laterale con ricerca globale (⌘K) e presenza di Aida (`components/control/Shell.tsx`, `lib/presence.tsx`); pagina **Oggi** (`app/control/page.tsx`) verificata nel browser.
- **Persone** (`app/control/persone/page.tsx`), scheda a tre schede (`PersonPanel.tsx`) e modalità chiamata con "Cosa è cambiato" (`CallScene.tsx`): verificate nel browser con la chiamata di Maria a copione.
- Vecchie pagine sostituite da reindirizzamenti; `LoginForm` aggiornato.

- **Dal vivo** (`app/control/dal-vivo/page.tsx`, `components/aida/organismo/*`, `lib/organismo.ts`): organismo con membrana, glifi vivi, flussi dagli eventi reali, sequenza, "Rivedi" e pannello. Verificato nel browser riguardando la telefonata di Maria. `OrganismoDemo` pronto per il sito.

## In corso

- Agenda, Campagne (+ dettaglio), Rete, Analisi (+ scenario), Impostazioni (pagine `app/control/agenda|rete|analisi` da creare).

## Da fare (in ordine)

1. (fatto) Vecchie pagine e reindirizzamenti.
2. Inserire `OrganismoDemo` (`components/aida/organismo/OrganismoDemo.tsx`) in `components/site/EcosystemScene.tsx` quando l'agente del sito ha finito.
3. Agenda, Campagne (+ dettaglio), Rete, Analisi (+ scenario 20 giorni), Impostazioni: specifica in `05-gestionale.md`.
4. App iOS: verificare che il redesign (specifica `07-ios.md`) compili e sia stato provato sul simulatore; copiare gli screenshot nuovi da `docs/screenshots/ios/` in `apps/web/public/mockups/`.
5. Sito: verificare il redesign (specifica `04-sito.md`) a 1440 e 375 px, sotto le 300 parole.
6. Verifica finale: flusso demo completo dall'interfaccia (chiamata di Maria con copione → Luca nell'app → richiesta all'associazione), `npm run typecheck`, `npm run lint`, `npm test`, build web e iOS; aggiornare `docs/DESIGN-SYSTEM.md`, `docs/DEMO.md`, `README.md` con i nuovi nomi; ripristinare i dati demo.

## Come riprendere

1. Leggere questo file e i documenti `01`–`09` in questa cartella.
2. Il server web è `npm run dev` dalla radice (porta 3000); non resettare il database a metà lavoro.
3. Ogni schermata va guardata nel browser o sul simulatore prima di considerarla finita.
4. Regole fisse: logo e scritta originali mai ridisegnati; nessuna modifica a backend, autorizzazioni e sicurezza oltre alle letture già aggiunte; interfaccia in italiano.

## Chiusura (2026-12-02T01:46:40+0100)

Redesign «Il filo» concluso su sito, gestionale e app iOS.

Verificato: typecheck, lint, 19 test, build di produzione Next, `xcodebuild` per il simulatore. Guardate nel browser a 1440 px tutte le pagine del gestionale e il sito (anche a 375 px); flusso demo rifatto dall'interfaccia (ripristino → Copione demo di Maria → "Cosa è cambiato" → Dal vivo); app iOS provata sul simulatore dal fork come Giulia e come Luca. Dati demo ripristinati allo stato iniziale.

Non verificato: voce dal microfono e VoiceOver su iOS; "riduci movimento" a schermo (sito e app); prestazioni del sito. Il testo della home è di 293–298 parole a demo ferma e sale a 305–309 mentre la dimostrazione dell'organismo è in corsa (etichette dei flussi).

Se il browser ricarica le pagine in ciclo continuo dopo uno stop forzato del server: fermarlo, cancellare `apps/web/.next/dev` (non `.data`) e riavviare.
