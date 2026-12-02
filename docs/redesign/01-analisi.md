# 1 · Analisi dello stato attuale

Ispezione del 1 dicembre 2026 sulle schermate reali: sito a 1440 px (10 sezioni), gestionale (11 pagine, tema chiaro e scuro), app iOS (11 schermate dal simulatore), pagine dei link SMS.

## Il problema di fondo

Il prodotto funziona, ma si presenta come un insieme di contenitori. Ogni schermata mette tutto sullo stesso piano e lascia a chi guarda il compito di capire cosa conta. Manca un'idea visiva che appartenga solo ad Aida.

## Difetti comuni alle tre piattaforme

| # | Difetto | Dove si vede |
|---|---|---|
| 1 | **Una sola struttura ripetuta**: etichetta piccola, titolo, paragrafo, griglia di riquadri | 9 sezioni del sito su 10; ogni pagina del gestionale |
| 2 | **Troppi contenitori** con bordo e ombra, tutti di pari peso | Panoramica: 7 riquadri. Scheda cittadino: 12 blocchi. Home iOS: 5 card |
| 3 | **Nessun elemento memorabile**: il logo al centro con etichette intorno è lo schema più comune che esista | Hero del sito, Agent Studio |
| 4 | **Troppo testo**: ogni titolo ha sotto una spiegazione; ogni pagina ha una descrizione di due righe | Sito, intestazioni del gestionale, card iOS |
| 5 | **Badge decorativi** che non aiutano a decidere | "Dati sintetici", "Control", "demo", "Fatto", "Ora", "Storico sintetico" su ogni riga |
| 6 | **Icone generiche** usate come riempitivo | Sidebar, elenchi puntati del sito, righe della scheda |
| 7 | **Movimento assente o senza significato**: il sito è fermo durante lo scorrimento; l'Agent Studio a riposo è immobile | Sito, Agent Studio |
| 8 | **Tre linguaggi diversi**: iOS usa card verdi con cerchi e sfumature; il web usa riquadri bianchi con bordo; i titoli in Manrope esistono solo sul sito | Confronto tra piattaforme |
| 9 | **Ripetizioni**: lo stesso appuntamento compare tre volte nella home iOS; "dati sintetici" è scritto cinque volte nella stessa pagina | Home iOS, Panoramica |

## Sito

| Sezione | Cosa non va |
|---|---|
| Hero | La grafica occupa meno di metà larghezza e non racconta nulla: sette etichette intorno al logo. In cinque secondi si legge lo slogan, non il problema né la soluzione |
| Il problema | I numeri 58 e 44 sono piccoli; due griglie di puntini quasi identiche; tre statistiche in fila senza gerarchia |
| Come funziona | Cinque colonne di testo numerate. Nessuna immagine, nessun movimento |
| Control Center | Anteprima statica piccola accanto a un elenco puntato |
| Ecosistema | Una tabella di otto riquadri di testo: il punto più lontano dall'ambizione del progetto |
| App | Tre telefoni uguali, piccoli, affiancati |
| Associazioni, accessibilità, sicurezza | Tre sezioni consecutive con la stessa forma; la sicurezza è composta da due elenchi |
| Visione | Blocco scuro con un elenco di voci di roadmap |

## Gestionale

| Schermata | Cosa non va |
|---|---|
| Sidebar | Nove voci piatte con lo stesso peso. "Ecosistema AI" e "Attività" mostrano la stessa cosa da due lati |
| Panoramica | I quattro numeri in alto non rispondono alle domande dell'operatore: "quante persone restano da raggiungere" è un link piccolo a destra. Sotto, sei riquadri equivalenti. "Attività recenti" appare vuoto, senza messaggio |
| Cittadini e inviti | Nove filtri a pillola più tre menu; tabella a sette colonne. Per chiamare una persona servono quattro clic |
| Scheda cittadino | Dodici sezioni impilate, tre schermate di scorrimento. La chiamata, che è il momento centrale della demo, è schiacciata in mezzo |
| Appuntamenti | Il calendario è un muro di oltre cento etichette identiche |
| Campagne | Tabella con colonne strette e testo a capo |
| Attività | Tre badge e un nome tecnico per ogni riga; le righe restano con lo sfondo verde dopo l'animazione (difetto) |
| Agent Studio | Otto icone in cerchio collegate al centro. Pannello destro fisso con nove blocchi di testo. Non si capisce "cosa sta facendo Aida adesso" |
| Intelligence | Sei riquadri; il grafico delle fasce orarie appare vuoto dopo il ripristino dei dati (difetto da verificare) |

## App iOS

| Schermata | Cosa non va |
|---|---|
| Oggi | Sei blocchi. Manca la risposta a "a chi mi rivolgo?". L'appuntamento è ripetuto in "Da fare" e in "Cosa portare" |
| Card appuntamento | Cerchi decorativi, sfumatura, etichetta in maiuscolo: decorazione senza funzione |
| Percorso | L'anello "2/6" può essere letto come un punteggio. Ogni passo è una card con badge; la linea, che dovrebbe essere la protagonista, è un dettaglio |
| Aida | Fumetti e suggerimenti a pillola: è una chat generica. Logo piccolo, microfono piccolo |
| Associazione | Prima una descrizione lunga, poi il referente; l'azione principale è a metà schermo |
| Tab bar | Cinque icone di sistema equivalenti: Aida non si distingue |
| Icona dell'app | Sfocata: il logo fornito è largo circa 190 px |

## Cosa funziona e resta

- Backend, API, autorizzazioni, registro eventi: non si toccano.
- L'idea del nastro inviti → raggiunte → confermate → presentate.
- Le pagine dei link SMS: già grandi, semplici, con una sola azione.
- La spiegazione "perché" del prossimo contatto.
- La trascrizione della telefonata in tempo reale.
- Il selettore della persona assistita nell'app.

## Percorsi troppo lunghi

| Operazione | Oggi | Obiettivo |
|---|---|---|
| Chiamare una persona | Cittadini → cerca → apri riga → scorri → Chiama (4 passaggi) | 1 clic dalla coda di Oggi, oppure ricerca globale → Invio → Chiama |
| Vedere cosa sta facendo Aida | Ecosistema AI oppure Attività (due pagine) | Sempre visibile in basso nella sidebar; un clic per il dettaglio |
| Approvare un fatto estratto | Cittadini → riga → scorri fino a "Fatti" | Compare nella coda "Serve una persona" di Oggi |
| Chiedere un accompagnatore (app) | Associazione → scorri → Richiedi → modulo | Oggi → persona di riferimento → Chiedi aiuto (2 tocchi) |
