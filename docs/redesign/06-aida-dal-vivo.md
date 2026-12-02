# 6 · Aida dal vivo (ecosistema agentico)

La componente più riconoscibile del progetto. Non un diagramma: un ambiente in cui si guarda Aida lavorare.

## L'immagine: un organismo

Fondo **notte** (`#0E2422`), uguale in tema chiaro e scuro: è il solo luogo buio del gestionale, e si capisce subito che è un posto diverso.

```
                     ┌──────────────── membrana (Guardian) ───────────────┐
   MONDO             │                                                    │        MONDO
                     │   contatto            organizzazione               │
  ☎ Telefono ━━━━━━━━┿━▶ ( Voice )━━━━━━━━━▶ ( Scheduling )               │
  ✉ SMS e link ┄┄┄┄┄┄┿┄▶ ( Outreach )                                     ┿━━▶ Operatore   ◐ 2
  ▢ App ━━━━━━━━━━━━━┿━▶ ( Navigator )━━━━━▶ ( Community ) ━━━━━━━━━━━━━━━┿━━▶ Associazione
                     │              ╲      ╱                              ┿━━▶ Gestionale dell'ente
                     │               [ aida ]   ← orchestratore           │
                     │              ╱      ╲                              │
                     │      ( Memory )    ( Insight )                     │
                     │            apprendimento                           │
                     └────────────────────────────────────────────────────┘

 20:40:12 ☎ entra ▸ Guardian ▸ Voice ▸ Scheduling·trova date ▸ Voice ▸ Scheduling·sposta ▸ SMS esce
 └──────────────────────────── sequenza della sessione ────────────────────────────────────────┘
```

Quattro scelte che lo distinguono da "icone collegate da linee":

1. **Il Guardian è una membrana, non un nodo.** Circonda tutto. Ogni flusso che entra o esce la attraversa, e il punto di attraversamento si illumina. Se il Guardian blocca qualcosa, l'impulso rimbalza indietro e la membrana resta accesa in corallo in quel punto, con il motivo.
2. **L'orchestratore è Aida stessa.** Al centro c'è il logo con i suoi stati animati, non un'icona.
3. **I moduli stanno in tre zone**, secondo quello che fanno: contatto (Voice, Outreach, Care Navigator), organizzazione (Scheduling, Community), apprendimento (Memory, Insight). La posizione ha un significato.
4. **Fuori dalla membrana c'è il mondo**: a sinistra i canali da cui arrivano le persone (telefono, SMS e link, app), a destra chi riceve (operatore, associazione, gestionale dell'ente). Si vede da dove parte una richiesta e dove va a finire.

## I moduli: cellule con un glifo vivo

Ogni modulo è una tessera morbida con un glifo che, quando lavora, mostra **cosa** sta facendo.

| Modulo | A riposo | Al lavoro |
|---|---|---|
| Voice | cinque barrette ferme | le barrette diventano una forma d'onda |
| Outreach | un punto con due archi | gli archi si allargano come un segnale |
| Scheduling | griglia di quattro caselle | una casella si svuota e un'altra si riempie |
| Memory | tre strati | uno strato nuovo scende sulla pila |
| Care Navigator | una linea curva tra due punti | la linea si disegna da un punto all'altro |
| Community | due anelli vicini | gli anelli si agganciano |
| Insight | quattro barre | le barre si riordinano |
| Aida (orchestratore) | logo che respira | stati del logo (documento 8) |

## Stati operativi

| Stato | Aspetto |
|---|---|
| Riposo | tessera attenuata al 55%, respiro lento (4 s) |
| Attivo | piena luminosità, anello menta, glifo in movimento |
| In attesa di una persona | anello corallo tratteggiato che ruota lentamente; un gettone corallo esce verso "Operatore" |
| Bloccato dal Guardian | l'impulso torna indietro; segmento di membrana in corallo; etichetta con la regola |
| Errore | anello critico fermo; il modulo passa al motore a regole e lo dichiara ("regole") |
| Motore a regole | piccolo segno "regole" accanto al nome, senza allarme |

## Connessioni e flussi

- Tra i moduli non ci sono linee fisse sempre visibili. A riposo si vede solo una trama molto tenue.
- Quando arriva un evento reale, **un filo si accende** tra i due moduli coinvolti e un impulso lo percorre in circa 900 ms. Il colore dice chi agisce: menta per Aida, corallo quando entra o esce una persona.
- Sul filo, a metà percorso, compare per due secondi il nome dell'operazione in chiaro ("trova date", "sposta appuntamento").
- Ogni **sessione** (una telefonata, una prenotazione dall'app) lascia una **traccia**: il percorso completo resta visibile per venti secondi e poi svanisce. Così si legge la collaborazione, non solo l'ultimo salto.
- Più sessioni contemporanee hanno tracce distinte per luminosità; quella selezionata è in primo piano.

## Sequenza delle operazioni

In basso, una striscia orizzontale che scorre da destra: la sequenza della sessione in corso, operazione per operazione, con ora, modulo e nome in chiaro.

- Passando sopra un'operazione, il tratto corrispondente si riaccende nell'organismo.
- Un clic apre il dettaglio dell'operazione (cosa è entrato, cosa è uscito, esito del Guardian).
- Selettore a sinistra: **Dal vivo** · **Rivedi** (scegli una sessione passata e riguardala passo per passo, con pausa e avanti/indietro).

"Rivedi" riproduce **eventi reali registrati**, e lo dice: "Stai rivedendo la telefonata delle 20:40". È lo strumento più utile in demo: dopo la chiamata di Maria si riguarda tutto con calma.

## Frase di stato

In alto a sinistra, sempre: **cosa sta facendo Aida adesso**, in una frase.

- "In ascolto. Ultima attività 3 minuti fa."
- "Sta parlando con Maria R. · 0:42"
- "Sta spostando un appuntamento su richiesta di Luca R. dall'app."
- "Serve una persona: 2 richieste aperte."

## Richieste di intervento umano

A destra, fuori dalla membrana, accanto a "Operatore": un contatore corallo con i gettoni delle richieste aperte. Ogni gettone, quando nasce, si vede uscire dall'organismo. Un clic apre la richiesta, con l'azione per risolverla senza cambiare pagina.

## Pannello di approfondimento

Non è più fisso. Compare da destra alla selezione di un modulo e contiene tre cose:

1. Cosa fa, in una frase. Cosa non fa, in una frase.
2. Cosa sta facendo o ha appena fatto (ultime cinque operazioni in parole semplici).
3. "Dettagli tecnici", richiuso: funzioni, eventi ricevuti e prodotti, contatori, errori.

## Durante la demo

Telefonata di Maria, cosa si vede:

1. Un impulso corallo entra da **Telefono**, attraversa la membrana (si accende) e raggiunge **Voice**. Aida al centro passa a "comunicazione".
2. Maria dice che lavora: da Voice parte un filo verso **Scheduling** con scritto "trova date"; la casella di Scheduling si sposta; l'impulso torna a Voice.
3. Maria accetta: "sposta appuntamento"; da Scheduling un impulso esce a destra verso **Gestionale dell'ente** (l'avviso).
4. Maria nomina Luca: Voice → **Community**, attraversamento della membrana (verifica del consenso), un impulso esce da **SMS e link**.
5. Fine chiamata: Voice → **Memory** ("estrai fatti"); un gettone corallo esce verso **Operatore** (il fatto "delegato" da confermare).
6. Sulla striscia in basso resta l'intera sequenza, pronta per "Rivedi".

## Reale e simulato

- Ogni animazione nasce da un evento del registro: nessun movimento finto nel gestionale.
- Le sessioni su canali simulati (telefonate e SMS) portano l'etichetta "canale simulato" nella frase di stato e sulla striscia, una volta sola.
- Lo storico sintetico caricato con i dati dimostrativi non viene animato: è consultabile solo in "Rivedi", marcato "storico sintetico".
- Sul sito la stessa scena gira in ciclo ed è marcata "Dimostrazione simulata".

## Dati necessari

Gli eventi esistenti bastano quasi del tutto (ogni evento ha già moduli coinvolti, origine e identificativo di sessione). Servono due aggiunte piccole e non distruttive:

- filtro per sessione nell'elenco degli eventi, per "Rivedi";
- canale di ingresso e destinatario esterno nell'evento (telefono, SMS, app, operatore, associazione, gestionale), ricavabili dal tipo di evento.

## Realizzazione

SVG con Motion per moduli, membrana e fili; tela 2D solo per le tracce che svaniscono, se servisse per le prestazioni. Disposizione fissa progettata a mano, non automatica. Navigabile da tastiera: Tab tra i moduli, Invio per aprire, frecce sulla striscia. Con riduzione del movimento: gli impulsi diventano accensioni istantanee e la traccia compare già completa.
