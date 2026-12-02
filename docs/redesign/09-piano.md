# 9 · Piano di implementazione e verifica

Stato al 1 dicembre: **solo specifiche**. Nessun file dell'applicazione è stato modificato per il redesign. Lo sviluppo parte quando è consentito.

## Cosa non cambia

Backend, API v1, database, autorizzazioni e Row Level Security, Guardian, agenti, dati sintetici, test. Il redesign tocca solo ciò che si vede, più tre piccole aggiunte in lettura (sotto).

## Ordine di lavoro

Priorità al percorso della demo. Le fasi 3 e 4 procedono in parallelo alle fasi 1 e 2.

| Fase | Contenuto | Stima |
|---|---|---|
| 0 · Fondamenta | token versione 2 (colori, scala, raggi, movimento) generati per web e iOS; componenti Filo, FiloStato, Tessera, PresenzaAida con i cinque stati; pittogrammi | 40 min |
| 1 · Gestionale, percorso della demo | barra laterale con ricerca e PresenzaAida; Oggi; Persone; scheda a tre schede; modalità chiamata con "Cosa è cambiato" | 100 min |
| 2 · Aida dal vivo | organismo, membrana, glifi animati, fili e tracce, sequenza, Rivedi, richieste di intervento | 80 min |
| 3 · App iOS (in parallelo) | barra con Aida al centro; Oggi; biglietto e dettaglio; Percorso con il filo; Aida come presenza; Associazione | 130 min |
| 4 · Sito (in parallelo) | hero con la scena dei fili; problema; storia di Maria; poi istituzioni, ecosistema, persone, fiducia, visione | 130 min |
| 5 · Resto del gestionale | Agenda, Campagne, Rete, Analisi, Impostazioni | 45 min |
| 6 · Verifica finale | giro completo della demo su web e simulatore, schermate nuove per i mockup del sito, test | 30 min |

Se il tempo stringe si fermano le fasi 5 e la seconda metà della 4: le schermate attuali restano funzionanti con i nuovi token.

## File interessati

| Area | File |
|---|---|
| Token | `assets/brand/tokens.json`, `scripts/build-tokens.mjs`, `apps/web/src/styles/*`, `apps/ios/AidaPersonal/DesignSystem/*` |
| Componenti condivisi web | nuova cartella `apps/web/src/components/aida/` (Filo, FiloStato, Tessera, PresenzaAida, Pittogrammi, FraseCifra) |
| Gestionale | `apps/web/src/components/control/*`, `apps/web/src/app/control/**` (le pagine `ecosistema` e `attivita` confluiscono in `dal-vivo`; `cittadini` → `persone`; `appuntamenti` → `agenda`; `associazioni` → `rete`; `intelligence` → `analisi`, con reindirizzamenti dai vecchi indirizzi) |
| Sito | `apps/web/src/app/(site)/*`, `apps/web/src/components/site/*` |
| iOS | `apps/ios/AidaPersonal/Features/*`, `DesignSystem/*`, `App/RootView` |
| Documenti | `docs/DESIGN-SYSTEM.md` aggiornato alla versione 2 a fine lavoro |

## Aggiunte alle API (solo lettura, compatibili)

1. `GET /control/overview`: aggiunge `toReach`, `needsYou` (richieste aperte, fatti da confermare, proposte), `readyToContact` (persone consigliate con canale), `aidaNow` (stato e ultime azioni in parole semplici).
2. `GET /invitations?bucket=da_raggiungere|in_attesa|confermate|chiuse`: i quattro segmenti di Persone.
3. `GET /events?correlation=…`: gli eventi di una sessione, per "Rivedi". Ogni evento espone anche `channelIn` e `target` ricavati dal tipo.

Nessuna modifica a ruoli, policy o scritture. I test esistenti devono restare verdi; si aggiunge un test per ciascuna aggiunta.

## Difetti trovati durante l'analisi (si correggono con il redesign)

- Attività: le righe restano evidenziate in verde dopo l'animazione.
- Panoramica: "Attività recenti degli agenti" vuoto senza messaggio dopo il ripristino dei dati.
- Intelligence: grafico delle fasce orarie vuoto dopo il ripristino (da verificare la causa).
- Appuntamenti: calendario illeggibile oltre i venti appuntamenti al giorno.

## Ciclo di verifica per ogni schermata

Una schermata è finita solo quando ha superato tutti i passi, non quando il codice compila.

1. Avvio del progetto (web già attivo; app sul simulatore).
2. Apertura della schermata nel browser a 1440 e a 375 di larghezza, oppure sul simulatore in chiaro, scuro e con testo molto grande.
3. Controllo visivo su schermata catturata: un solo elemento dominante, allineamenti, respiro, niente testo tagliato, contrasto.
4. Prova delle interazioni e delle animazioni, anche con riduzione del movimento.
5. Prova del flusso reale con dati veri del backend (nessun dato finto dove la funzione è dichiarata operativa).
6. Elenco dei problemi, correzione, nuova cattura.
7. Console del browser senza errori; `npm run typecheck`, `npm run lint`, `npm test`; build iOS senza avvisi.

### Criteri di accettazione

| Criterio | Come si misura |
|---|---|
| Comprensibile al primo sguardo | in tre secondi si sa dire cosa mostra la schermata e qual è l'azione principale |
| Niente superfluo | ogni elemento tolto renderebbe la schermata meno utile; altrimenti si toglie |
| Coerenza | filo, tessera, corallo e cifre si comportano allo stesso modo su web e iOS |
| Accessibilità | contrasto 4,5:1, bersagli di 44 pt, tastiera e VoiceOver, testo grande senza tagli |
| Fluidità | 60 fotogrammi al secondo nelle scene animate; nessuno scatto all'apertura dei pannelli |
| Testi | sito sotto 300 parole; nessuna descrizione sotto i titoli del gestionale |
| Demo | i dodici passi della demo si completano senza uscire dal percorso previsto |

## Rischi

| Rischio | Contromisura |
|---|---|
| Logo sfocato a grandi dimensioni (originale largo 190 px) | chiedere l'originale ad alta risoluzione o vettoriale; fino ad allora la presenza di Aida non supera i 72 pt sul web e i 96 pt su iOS |
| Tempo insufficiente il giorno dell'evento | ordine per priorità della demo; le schermate non rifatte ereditano comunque i nuovi token |
| Scene legate allo scorrimento pesanti su portatili lenti | solo trasformazioni e tratti SVG; versione statica automatica se i fotogrammi scendono |
| Rinomina delle sezioni del gestionale | reindirizzamenti dai vecchi indirizzi; nomi confermati prima di partire |
| Regolamento dell'hackathon | sviluppo solo dall'inizio ufficiale; da chiarire con gli organizzatori l'uso del codice già scritto |
