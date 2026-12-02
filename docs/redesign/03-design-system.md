# 3 · Design system condiviso (versione 2)

Fonte unica: `assets/brand/tokens.json`, da cui si generano il CSS del web e i token Swift dell'app. Questo documento definisce i valori della versione 2; i file si aggiornano all'avvio dello sviluppo.

## Colore

| Token | Chiaro | Scuro | Uso |
|---|---|---|---|
| `fondo` | `#F5F7F2` | `#0B1716` | fondo di pagina |
| `foglio` | `#FFFFFF` | `#122120` | piano sollevato (uno per schermata) |
| `campo` | `#214E4B` | `#173A37` | campo immersivo, azione primaria |
| `notte` | `#0E2422` | `#081413` | ambiente "Aida dal vivo" (uguale nei due temi) |
| `quiete` | `#EAF3EC` | `#162B28` | campo di riposo, riga selezionata |
| `linea` | `#E2E8E1` | `#223835` | separatori |
| `testo` | `#102927` | `#E6EFEB` | testo principale |
| `testo-2` | `#435855` | `#A8BCB5` | testo secondario |
| `testo-3` | `#73847F` | `#78908A` | note |
| `filo` | `#629D8C` | `#7DBBA7` | il filo, bordi attivi |
| `aida` | `#B8D8C5` | `#8CCBB6` | Aida in azione |
| `persona` | `#EF9C89` | `#F2A996` | persone e interventi umani |
| `persona-testo` | `#B5573F` | `#F2A996` | testo corallo leggibile |

Stati: `confermato` `#2C7A5B`, `attesa` `#A8761F`, `spostato` `#3B6C99`, `chiuso` `#73847F`, `critico` `#B9433A` (ognuno con variante tenue al 12% per il fondo).

Contrasto: testo su `fondo` e `foglio` almeno 7:1 per il principale, 4,5:1 per il secondario. Il corallo `#EF9C89` non si usa mai per testo su fondo chiaro: per il testo si usa `persona-testo`.

## Tipografia

Scala nel documento 2. Regole d'uso:
- Una sola cifra grande per schermata.
- Numeri sempre tabulari.
- Larghezza massima dei testi: 60 caratteri sul sito, 72 nel gestionale.
- iOS: tutti gli stili seguono Dynamic Type; nessuna dimensione fissa tranne le cifre, che scalano con `@ScaledMetric`.

## Spazi

Base 4. Scala: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 72 · 112 · 160.
- Sito: 160 tra le sezioni (112 su mobile), margini laterali 6% della larghezza.
- Gestionale: margini di pagina 40, 32 tra i gruppi, righe alte 56.
- iOS: margini 20, 28 tra i gruppi, righe e pulsanti alti almeno 56 pt (bersaglio minimo 44 pt ovunque).

## Raggi ed elevazione

| Token | Valore | Uso |
|---|---|---|
| `r-controllo` | 10 | pulsanti, campi, menu |
| `r-foglio` | 16 | fogli, righe evidenziate, pannelli |
| `r-campo` | 28 | campi di colore, telefoni nei mockup |
| `r-tessera` | 22% del lato | tessere (appuntamento, agenti, logo) |
| `ombra-sopra` | `0 12px 40px -16px rgba(16,41,39,.22)` | solo per ciò che sta sopra il contenuto |

Nessuna ombra sui contenuti a riposo.

## Componenti

### Condivisi (stesso nome e stesso comportamento su web e iOS)

| Componente | Descrizione |
|---|---|
| **Filo** | linea con stati tratteggiato, pieno, spirale; accetta impulsi; versioni orizzontale (avanzamento) e verticale (percorso) |
| **FiloStato** | mini filo a quattro tappe per una persona: invito, raggiunta, confermata, presentata. Sostituisce i badge di stato |
| **Tessera** | quadrato morbido inclinato di 6°; varianti: appuntamento (giorno e data), agente (glifo animato), Aida (logo) |
| **Biglietto appuntamento** | data in tessera, ora, luogo, stato in una parola; si apre nel dettaglio con transizione condivisa |
| **PresenzaAida** | logo con i cinque stati animati e una frase di stato |
| **Persona** | iniziali su corallo tenue, nome, ruolo, un'azione (chiama, scrivi) |
| **Conferma** | riepilogo in una frase, pulsante primario, pulsante "Non ora"; al completamento la tessera si chiude con il segno di spunta |
| **Frase-cifra** | frase grande con una o due cifre evidenziate |
| **Nota di contesto** | riga unica a piè di pagina per "dati sintetici" e "canali simulati" |

### Solo web

Pulsante (primario, secondario, testo) · Campo di ricerca globale · Segmenti (al posto delle pillole di filtro) · Riga di lista · Pannello laterale · Foglio modale · Menu · Grafico a filo (andamento) · Barre orizzontali · Membrana e cellule (Aida dal vivo).

### Solo iOS

Componenti nativi: `TabView`, `NavigationStack`, `sheet` con altezze medie e grandi, `List` raggruppata nel Profilo, `Button` con stili prominenti, `Gauge` mai usato per il percorso.

## Stati interattivi

| Stato | Web | iOS |
|---|---|---|
| Riposo | — | — |
| Passaggio del mouse | fondo `quiete`, 120 ms | — |
| Pressione | scala 0,98, 90 ms | scala 0,97 con molla e tocco aptico leggero |
| Fuoco da tastiera | anello `filo` di 2 px a distanza 2 | anello di sistema |
| Disattivato | opacità 45%, nessun puntatore | opacità 45% |
| In corso | il testo del pulsante resta, a sinistra un filo che scorre | `ProgressView` lineare sottile sotto il pulsante |

## Caricamento, errore, conferma, vuoto

- **Caricamento**: al posto dei rettangoli grigi, fili tratteggiati che scorrono nella posizione dei contenuti; all'arrivo dei dati diventano pieni e lasciano il posto al contenuto. È lo stesso segno del prodotto.
- **Errore**: una frase che dice cosa è successo e cosa fare, con un pulsante "Riprova". Mai solo rosso, mai "Ops".
- **Conferma**: la tessera interessata si chiude con il segno di spunta disegnato, impulso lungo il filo, tocco aptico di successo su iOS.
- **Vuoto**: PresenzaAida a riposo e una frase che invita all'azione successiva.
- **Blocco del Guardian**: riga corallo tenue con il motivo e, se previsto, il campo per la motivazione dell'operatore.

## Grafici

- Andamento nel tempo: una linea piena (conferme) e una tratteggiata (persone raggiunte): è di nuovo il filo.
- Confronti: barre orizzontali sottili (8 px), etichetta a sinistra, valore a destra; mai più di sette righe.
- Percorso inviti → presenze: il nastro esistente, ridisegnato come fascio di fili che si assottiglia.
- Niente torte, niente legende staccate: le etichette stanno sui dati.
- Animazione d'ingresso unica: i fili si disegnano da sinistra in 700 ms.

## Navigazione

| Piattaforma | Schema |
|---|---|
| Sito | intestazione sottile fissa, quattro voci e un pulsante; lo scorrimento è la navigazione |
| Gestionale | barra laterale con due gruppi (Lavoro, Aida), ricerca globale, PresenzaAida sempre in basso; i dettagli si aprono in pannelli laterali senza cambiare pagina |
| iOS | barra a cinque schede con Aida al centro; i dettagli si aprono in fogli; mai più di due livelli di profondità |

## Accessibilità

- Testi e bersagli grandi per impostazione predefinita, non come opzione nascosta.
- Ogni informazione data dal colore ha anche una parola o una forma (tratteggiato o pieno).
- Riduzione del movimento rispettata: i fili compaiono già disegnati, gli impulsi diventano un cambio di stato istantaneo.
- VoiceOver e lettori di schermo: il filo di stato si legge come frase ("Invito ricevuto, non ancora confermato").
