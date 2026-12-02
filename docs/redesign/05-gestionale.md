# 5 · Gestionale (Control Center)

L'operatore apre il gestionale e in tre secondi sa: quante persone restano da raggiungere, quanti appuntamenti sono confermati, cosa sta facendo Aida, cosa richiede lui. Tutto il resto sta un livello sotto.

## Barra laterale

Da nove voci piatte a due gruppi, più tre elementi fissi.

```
┌──────────────────────┐
│ [logo] aida          │
│ ┌──────────────────┐ │
│ │ Cerca una persona│ │  ← ricerca globale (anche da tastiera: ⌘K)
│ └──────────────────┘ │
│                      │
│ Oggi            ● 4  │  ← il numero è "serve una persona"
│ Persone              │
│ Agenda               │
│ Campagne             │
│ Rete                 │
│                      │
│ AIDA                 │
│ Dal vivo             │
│ Analisi              │
│                      │
│ ┌──────────────────┐ │
│ │ [aida] In ascolto│ │  ← PresenzaAida: stato in tempo reale
│ │ ultima: 3 min fa │ │     durante una chiamata: "Parla con Maria R. · 0:42"
│ └──────────────────┘ │
│ CB  Chiara Bassi   ⚙ │  ← utente; l'ingranaggio apre Impostazioni
└──────────────────────┘
```

| Prima | Dopo | Perché |
|---|---|---|
| Panoramica | **Oggi** | è una lista di cose da fare, non un cruscotto |
| Cittadini e inviti | **Persone** | per l'operatore sono persone, non inviti |
| Appuntamenti | **Agenda** | |
| Associazioni | **Rete** | |
| Ecosistema AI + Attività | **Dal vivo** | sono la stessa cosa: un solo ambiente con la sequenza degli eventi |
| Intelligence | **Analisi** | |
| Impostazioni | ingranaggio accanto all'utente | si usa di rado |

Larghezza 224, richiudibile a 64 (restano glifi e PresenzaAida). Il referente dell'associazione vede solo Rete e Dal vivo.

La **PresenzaAida** in basso è l'elemento che dà carattere al gestionale: il logo vivo, con una frase che dice cosa sta facendo adesso. Un clic apre "Dal vivo".

## Oggi

Una sola colonna di lettura, niente griglia di riquadri.

```
 Buonasera, Chiara.

 84 persone aspettano ancora un contatto.
 76 appuntamenti sono confermati.

 ●━━━━━━━━━━━━━━━━━━━━━●━━━━━━━━━━━●━━━━━━●┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄○
 200 inviti          105 raggiunte  76 conf. 32 presentate

 ─────────────────────────────────────────────────────────────────────
 Serve una persona · 4                      │  Aida adesso
                                            │
 ◐ Sabrina Ricci vuole parlare con un       │  [aida] In ascolto
   operatore.            ieri   [Richiama]  │
 ◐ Teresa Greco: nessuna risposta dopo      │  20:41  Appuntamento spostato
   quattro tentativi.  3 g fa   [Affida]    │         Maria R. · sab 5, 10:30
 ◐ Maria Rossi: confermi che Luca è il      │  20:41  Luca indicato come delegato
   delegato?  «lo mandate a mio figlio»     │  20:40  Barriera: orario
                      [Sì]  [No]            │
                                            │  Vedi dal vivo
 Pronte per un contatto · 12                │
 ┄┄○ Maria Rossi      chiamata dopo le 18   │
                              [Chiama]      │
 ┄┄○ Giulia Conti     SMS con link [Invia]  │
 Vedi tutte                                 │
 ─────────────────────────────────────────────────────────────────────
 Andamento      [Adesioni] Canali  Barriere        ← un solo grafico, tre viste
 (grafico a filo, alto 220)
```

- **Due frasi-cifra** in apertura: rispondono alle prime due domande. Le cifre si aggiornano con contatore quando arriva un evento.
- **Il filo della campagna** sotto le frasi: il vecchio nastro, più sottile. La parte tratteggiata a destra è ciò che resta da fare.
- **Serve una persona**: unisce richieste di intervento, fatti da approvare e proposte dell'analisi. Ogni riga è una frase con una o due azioni. È la risposta alla quarta domanda e la prima cosa su cui lavorare.
- **Pronte per un contatto**: le persone che Aida consiglia di contattare ora, con il canale suggerito e il pulsante per farlo. Un clic.
- **Aida adesso**: stato e ultime cinque azioni, in parole semplici, senza nomi tecnici. Risposta alla terza domanda.
- **Andamento**: un solo grafico con tre viste a segmenti. Campagne, distretti e dettagli stanno in Campagne e Analisi.
- Selettore della campagna: piccolo, accanto al saluto ("Tutte le campagne ▾").
- Stato vuoto di "Serve una persona": "Nessuna richiesta aperta. Aida ti avvisa quando serve."

Indicatori in pagina: quattro (da raggiungere, confermati, presentati dentro il filo, richieste aperte). Gli altri scendono di livello.

## Persone

```
 Persone                                              [ Cerca… ]  Filtri ▾

 Da raggiungere 85   In attesa di risposta 12   Confermate 44   Chiuse 59   Tutte

 Maria Rossi          ●┄┄┄○ ┄ ┄        Chiamata dopo le 18       [Chiama]
 62 anni · Colline    lettera tornata  mar 15, 10:00 · Osp. Centrale
 ─────────────────────────────────────────────────────────────────────────
 Giulia Conti         ●┄┄┄○            SMS con link              [Invia SMS]
 34 anni · Centro     invito inviato   mer 9, 17:30 · Osp. Centrale
 ─────────────────────────────────────────────────────────────────────────
 Grazia Bellini       ●━━━●━━━●┄┄○     Solo promemoria
 58 anni · Per. Est   confermata       mer 2, 12:30 · Casa Com. Est
```

- **Quattro segmenti** al posto di nove pillole, costruiti sul lavoro da fare. Lo stato preciso, il distretto e la campagna stanno nel menu Filtri.
- Ogni riga: persona · **FiloStato** con una parola sotto · prossimo passo consigliato · azione diretta. Da sette colonne a quattro.
- L'azione compare a destra di ogni riga: un clic per chiamare o inviare l'SMS.
- La selezione multipla compare solo quando serve (passaggio del mouse a sinistra della riga); con righe selezionate, in basso appare una barra "Invia SMS a 6 persone".

### Scheda persona

Pannello laterale largo 520. Da dodici sezioni impilate a un'intestazione, una zona d'azione e tre schede.

```
 Maria Rossi                                    ✕
 62 anni · Colline · solo telefono fisso

 ●┄┄┄○ ┄ ┄   Invitata, mai raggiunta. La lettera è tornata indietro.

 ┌──────────────────────────────────────────────┐
 │ Prossimo passo                                │
 │ Chiamata dopo le 18                           │
 │ Le persone come lei rispondono al telefono    │
 │ nell'86% dei casi. Perché? ▾                  │
 │                                               │
 │ [ Chiama ora ]   Invia SMS   Copione demo     │
 └──────────────────────────────────────────────┘

 Storia        Profilo        Da confermare · 2

 oggi 20:40  Telefonata · risposta · 0:29         ▾ trascrizione
             ↳ appuntamento spostato a sab 5, 10:30
             ↳ «lavoro fino alle 18» → preferisce dopo le 18
 16 nov      Lettera · tornata indietro
```

- **Storia**: un'unica cronologia che unisce contatti, appuntamenti, barriere e fatti estratti. Sotto ogni contatto, rientrati, gli effetti che ha prodotto.
- **Profilo**: preferenze, recapiti, delegati, associazione, percorso. Tutto ciò che si consulta di rado.
- **Da confermare**: i fatti in attesa, ognuno con la frase originale e due pulsanti. Il numero compare nel titolo della scheda.
- "Perché?" apre la spiegazione e i punteggi per canale: restano, ma a richiesta.

### Modalità chiamata

Premendo "Chiama ora" il pannello si trasforma (stessa superficie, transizione condivisa) in una scena dedicata, senza altro intorno.

```
 [aida · sta parlando]        Maria Rossi · fisso        0:42   Simulata
 ~~~~~~~~~~~~~~~~~~ (il filo vibra con la voce) ~~~~~~~~~~~~~~~~~~

   Aida   La chiamo per la mammografia di martedì 15 alle 10.
          Le va bene?

                              Maria   Il martedì lavoro fino alle 18.

   Aida   Le andrebbe sabato 5 alle 10 e mezza, all'Unità mobile
          Colline, a dodici minuti da casa?
          ● registra barriera   ● trova date

 Voice ━ Scheduling ━ Guardian        ← i moduli attivi, come fili accesi

 [ Rispondi come Maria…                              ] 🎙  [Termina]
```

- Testo grande (17), una battuta per volta in evidenza.
- Le funzioni eseguite compaiono come piccoli punti con nome in chiaro sotto la battuta che le ha prodotte.
- Alla chiusura, il pannello mostra **"Cosa è cambiato"**: appuntamento spostato, delegato aggiunto, fatti appresi (applicati o da confermare). Tre righe, poi si torna alla scheda aggiornata.
- "Simulata" è dichiarato una volta, in alto a destra.

## Agenda

- In alto la **settimana in sette colonne strette**: giorno, numero di appuntamenti e una barretta con le proporzioni di stato. Si seleziona un giorno.
- Sotto, **il giorno scelto** come lista raggruppata per sede, ordinata per ora: ora · persona · stato in una parola · azione (Conferma, Presente, Disdici).
- Cinque segmenti di stato come filtro. Niente muro di etichette.

## Campagne

- Ogni campagna è una riga alta con nome, periodo in parole ("fino al 30 gennaio") e il proprio **filo**. Stato in una parola.
- "Nuova campagna" apre un foglio in tre passi (cosa, dove e quando, chi invitare: carica il file). Si crea in bozza.
- Il dettaglio riusa i blocchi di Oggi, limitati alla campagna.

## Rete

Due colonne come una casella di posta.

- A sinistra le **richieste**: nuove in cima, una frase ciascuna ("Luca chiede un accompagnamento per Maria · sab 5, 10:30").
- A destra la richiesta aperta: messaggio, appuntamento collegato se condiviso, campo di risposta, "Prendi in carico" e "Completata".
- Persone collegate e attività in due schede secondarie.
- Vista dell'ente: l'elenco delle associazioni con il numero di persone collegate e le richieste in corso, in sola lettura.

## Analisi

Tre domande come schede: **Cosa funziona** (canali e fasce orarie) · **Cosa ferma le persone** (barriere; qui compaiono le proposte di nuove categorie, come suggerimento da approvare) · **Dove** (distretti). Un grafico per scheda, una frase di lettura sopra ("La voce funziona meglio dopo le 18").

Lo scenario a 20 giorni diventa una pagina propria, raggiungibile da Analisi, con la dicitura "Scenario con ipotesi dichiarate, non previsione" sempre visibile.

## Impostazioni

Elenco semplice in tre gruppi: Collegamenti (cosa è attivo e cosa è simulato), Regole di sicurezza, Dati dimostrativi. La tabella dei ruoli resta, richiudibile.

## Clic per operazione

| Operazione | Prima | Dopo |
|---|---|---|
| Chiamare la prossima persona consigliata | 4 | 1 (da Oggi) |
| Chiamare una persona per nome | 4 | ricerca → Invio → Chiama |
| Approvare un fatto | 3 più scorrimento | 1 (da Oggi) |
| Vedere cosa fa Aida | 1 clic, due pagine possibili | sempre visibile |
| Rispondere a una richiesta dell'associazione | 2 più scorrimento | 2 |
