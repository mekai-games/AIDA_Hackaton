# 7 · Aida Personal (iOS)

Pensata per una persona che può essere anziana, poco pratica di telefoni, o in un momento delicato. Ogni schermata ha una cosa sola da dire e un'azione sola da proporre. Testi grandi, pulsanti alti 56 punti, nessun gergo.

Resta nativa: SwiftUI, SF Symbols, fogli e navigazione di sistema, Dynamic Type, VoiceOver, tema chiaro e scuro. Non è il gestionale in piccolo.

## Barra delle schede

Cinque schede, come richiesto: Oggi · Percorso · **Aida** · Associazione · Profilo.

Aida è al centro e non è un'icona di sistema: è il **logo**, più grande delle altre (36 pt contro 24), vivo. Respira a riposo e mostra un punto menta quando ha qualcosa da dire. È il modo in cui "la presenza" di Aida accompagna tutta l'app.

## Oggi

Tre domande, tre blocchi, niente altro.

```
 martedì 1 dicembre                                  🔔
 Buonasera, Giulia.

 Conferma il tuo appuntamento.          ← cosa devo fare oggi
 [        Confermo        ]
 Cambia data

 ┌──────────────────────────────────┐
 │ ╔════╗                           │   ← il prossimo appuntamento
 │ ║MER ║  17:30                    │     (biglietto: si apre nel dettaglio)
 │ ║ 9  ║  Screening cervicale      │
 │ ╚════╝  Ospedale Centrale        │
 │         Via Roma 1        Mappa ›│
 └──────────────────────────────────┘

 Se hai bisogno                         ← a chi mi rivolgo
 [aida]  Parla con Aida                          ›
 (PF)    Paola, Rete Salute Demo        Chiama   ›
 (☎)     Centro Screening               Chiama   ›
```

- **Cosa devo fare oggi**: una frase grande (28 pt) e al massimo un pulsante. Se non c'è nulla: "Oggi non devi fare nulla." con il logo a riposo.
- **Il prossimo appuntamento**: un **biglietto** su fondo bianco, senza cerchi né sfumature. La data sta in una tessera inclinata come il logo. Toccandolo si apre il dettaglio con transizione condivisa (la tessera vola al suo posto).
- **Se hai bisogno**: tre persone, tre righe alte. Aida, il referente dell'associazione, il centro. Un tocco per parlare o chiamare.
- Tolti dalla home: suggerimenti, ultimi aggiornamenti (stanno nella campanella), documenti nuovi, avanzamento del percorso, "cosa portare" (sta nel dettaglio dell'appuntamento).
- Il delegato vede in alto il selettore "Tu / Maria" e, quando guarda Maria, una riga corallo tenue: "Stai aiutando Maria".

### Dettaglio dell'appuntamento

Foglio a tutta altezza. In alto data, ora e luogo molto grandi. Sotto, una mappa piccola. Poi quattro azioni grandi in griglia 2×2: Indicazioni · Calendario · Chiama la struttura · Chiedi un accompagnatore. Poi "Cosa portare" in tre righe. In fondo "Cambia data".

Cambio data: tre proposte come biglietti impilati; se ne tocca una, si vede il riepilogo "Da… a…", pulsante "Sì, sposta". Alla conferma la tessera gira e mostra la nuova data, con tocco aptico di successo.

## Percorso

Il filo è il protagonista: una linea verticale continua sul lato sinistro, che si disegna dall'alto all'apertura.

```
 Screening cervicale        Controllo annuale        ← percorsi paralleli
 ━━━━━━━━━━━━━━━━━━━

 2 passi fatti · 4 da fare

 ●  Invito ricevuto                          26 nov
 ┃
 ●  Presenza confermata                       1 dic
 ┃
 ◉  Appuntamento                                     ← il passo di adesso:
 ┃  ┌────────────────────────────────┐                 grande, con azioni
 ┃  │ mer 9 dicembre · 17:30         │
 ┃  │ Ospedale Centrale              │
 ┃  │ [Indicazioni]  [Cosa portare]  │
 ┃  └────────────────────────────────┘
 ┊
 ○  Esame                                            ← futuro: tratteggiato,
 ┊                                                     attenuato
 ○  Esito disponibile
 ┊
 ○  Prossimo controllo
```

- **Fatto**: tratto pieno e punto pieno. Una riga sola: titolo e data.
- **Adesso**: l'unico passo espanso, con le sue azioni. Il punto pulsa piano.
- **Da fare**: tratto tratteggiato, punto vuoto, testo attenuato.
- Niente anello, niente percentuali: al posto di "2/6" la frase "2 passi fatti · 4 da fare". Conta attività, non salute.
- Toccando un passo passato o futuro si apre un foglio medio con chi lo gestisce, le informazioni pratiche e l'eventuale documento.
- Percorsi paralleli: titoli in alto come segmenti, si passa dall'uno all'altro anche scorrendo di lato.
- "Il mio spazio sanitario" (documenti condivisi) si raggiunge da qui con una riga in fondo: elenco semplice con chi ha condiviso e quando, e l'avviso che Aida non interpreta i documenti.

## Aida

Non una chat. Uno **spazio con una presenza**: Aida occupa la parte alta dello schermo e risponde con una cosa alla volta.

```
              ╭──────────╮
              │  [aida]  │        ← presenza: logo grande (120 pt) con stato
              ╰──────────╯
            Ti ascolto.

  ~~~~~~~~~~~ il filo vibra con la tua voce ~~~~~~~~~~~

  «Posso spostare la visita al sabato?»              ← ciò che hai detto

  Sì. Ho trovato tre sabati liberi.                  ← risposta: grande, una
  Tocca quello che preferisci.

  ┌ sab 12 dicembre · 11:00 · Casa della Comunità Est ┐
  ┌ sab 19 dicembre · 11:00 · Casa della Comunità Est ┐
  ┌ sab 26 dicembre · 11:00 · Casa della Comunità Est ┐

  Il mio appuntamento    Sposta    Chiedi un accompagnatore

  ⌨        (  🎙  tieni premuto o tocca  )        Parla con una persona
```

- **Presenza**: il logo grande con i cinque stati (riposo, ascolto, elaborazione, comunicazione, completamento) e una frase breve sotto ("Ti ascolto", "Ci penso", "Fatto").
- **Voce al centro**: il microfono è il pulsante principale, grande (72 pt), in basso al centro. La tastiera è secondaria, a sinistra.
- **Il filo come onda**: mentre parli, una linea orizzontale vibra con il volume reale del microfono; mentre Aida risponde, vibra con la sua voce. Nessuna barra finta.
- **Una risposta alla volta**: sullo schermo c'è l'ultima domanda (piccola) e la risposta (grande, 22 pt) con le sue schede interattive. Lo scambio precedente scivola in alto e si attenua; "Prima" in alto a sinistra apre la cronologia in un foglio.
- **Schede**: biglietto dell'appuntamento, date proposte, indicazioni, contatti dell'associazione, riepilogo di conferma. Stessi componenti del resto dell'app.
- **Azioni rapide**: al massimo tre, contestuali, scritte come le direbbe la persona.
- **Supporto umano**: "Parla con una persona" sempre presente in basso a destra; apre referente e centro screening.
- **Sicurezza**: a una domanda clinica Aida passa a uno stato fermo, il testo dice di rivolgersi al medico; in emergenza compare un pulsante 112 a tutta larghezza.
- **Conferme**: ogni modifica mostra un riepilogo in una frase e due pulsanti; alla conferma il logo fa lo stato di completamento.

## Associazione

Una schermata sola, costruita attorno a una persona.

```
 Rete Salute Demo

        ( PF )                        ← il tuo referente, grande
     Paola Ferri
  Referente dei volontari
  [  Chiama  ]   [  Scrivi  ]

 [        Chiedi aiuto         ]      ← azione principale

 Le tue richieste
 ●━━○  Accompagnamento · sab 5        presa in carico

 Prossime attività                    ← scorrimento orizzontale
 [Sportello · gio 4] [Incontro · lun 7] [Caffè · lun 14]

 Novità
 Nuovi turni di accompagnamento il sabato

 Cosa condividi con l'associazione  ›
```

- **Chiedi aiuto** apre un foglio con tre scelte grandi: "Qualcuno che mi accompagni", "Aiuto con una prenotazione", "Voglio essere richiamata". Poi un riepilogo e "Invia". Due tocchi più la conferma.
- Lo stato delle richieste usa il filo: inviata, presa in carico, completata.
- Attività: un tocco per partecipare, con conferma.
- "Cosa condividi" apre il foglio con gli interruttori degli ambiti e "Scollega l'associazione".
- Senza associazione collegata: logo a riposo, una frase, pulsante "Collega un'associazione".

## Profilo

Lista raggruppata di sistema, sei gruppi: Tu · Come contattarti · Accessibilità · Persone di fiducia (delegati e persone che assisti) · Privacy e consensi · Sicurezza e assistenza. Nessuna card personalizzata.

In Accessibilità, in evidenza: testo più grande, meno animazioni, comunicazione semplificata.

## Benvenuto e accesso

Tre schermate legate da un filo che continua da una all'altra mentre si scorre: il filo parte dal logo, incontra un appuntamento, arriva a una persona. Poi l'accesso dimostrativo con due scelte grandi (Giulia, Luca) e la nota che non è una verifica dell'identità.

## Cosa rende l'esperienza nativa

| Momento | Comportamento |
|---|---|
| Biglietto → dettaglio | transizione a geometria condivisa |
| Conferma | molla viva, segno di spunta disegnato, tocco aptico di successo |
| Cambio scheda | tocco aptico leggero |
| Percorso | il filo si disegna con una molla morbida all'apertura |
| Aida | stati del logo, onda dal volume reale |
| Fogli | altezze medie e grandi, trascinabili |
| Notifiche | testo generico sulla schermata di blocco |
| Riduci movimento | fili già disegnati, dissolvenze al posto delle molle |
| Testo grande | le righe vanno a capo, i pulsanti crescono, nessun testo tagliato |
| VoiceOver | ogni passo del percorso si legge come frase completa |

## Tema scuro

Fondo `#0B1716`, fogli `#122120`, filo `#7DBBA7`. Il biglietto dell'appuntamento resta il piano più chiaro. Niente campi petrolio pieni: in scuro diventano fogli con il filo come unico accento.
