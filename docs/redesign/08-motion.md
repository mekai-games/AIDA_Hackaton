# 8 · Motion design

Un solo sistema per sito, gestionale e app. Ogni animazione risponde a una di queste domande: cosa è cambiato, cosa sta succedendo, dove sono finito. Se non risponde a nessuna, si toglie.

## Durate

| Nome | Valore | Uso |
|---|---|---|
| `tocco` | 90 ms | pressione di un pulsante |
| `breve` | 180 ms | passaggio del mouse, comparsa di un menu |
| `media` | 320 ms | pannelli, fogli, cambio di vista |
| `ampia` | 520 ms | ingresso dei titoli, disegno del filo |
| `impulso` | 900 ms | un segnale che percorre un filo |
| `racconto` | legato allo scorrimento | scene del sito |

## Curve e molle

| Nome | Web | iOS | Uso |
|---|---|---|---|
| `arrivo` | `cubic-bezier(.16, 1, .3, 1)` | `easeOut` | ciò che entra |
| `uscita` | `cubic-bezier(.4, 0, 1, 1)` | `easeIn` | ciò che esce (più veloce di come è entrato) |
| `passo` | `cubic-bezier(.2, .8, .2, 1)` | `easeInOut` | spostamenti |
| molla `morbida` | rigidità 260, smorzamento 26 | risposta 0,45, smorzamento 0,82 | pannelli, biglietti, filo |
| molla `viva` | rigidità 420, smorzamento 18 | risposta 0,32, smorzamento 0,62 | conferme, tessere |

Scarto tra elementi in sequenza: 40 ms, al massimo otto elementi; oltre, entrano insieme.

## I sette comportamenti

| # | Nome | Cosa fa | Dove |
|---|---|---|---|
| 1 | **Il filo si disegna** | la linea compare da un capo all'altro (`ampia`, `arrivo`) | percorso iOS, grafici, sito, caricamento |
| 2 | **Tratteggio → pieno** | un tratto tratteggiato diventa pieno da sinistra | stato di una persona, appuntamento confermato |
| 3 | **Impulso** | un punto luminoso percorre il filo (`impulso`); menta per Aida, corallo per una persona | Aida dal vivo, Oggi, hero |
| 4 | **Passo** | gli elementi entrano in sequenza con 8 px di salita e dissolvenza | liste, titoli, righe |
| 5 | **Trasformazione condivisa** | un elemento resta e cambia forma tra due viste | biglietto → dettaglio, scheda → chiamata, viste dell'anteprima sul sito |
| 6 | **Conferma** | la tessera si comprime, il segno di spunta si disegna, un impulso parte lungo il filo | ogni operazione riuscita |
| 7 | **Contatore** | le cifre scorrono al nuovo valore | frasi-cifra, sito |

Caricamento e stati vuoti usano gli stessi comportamenti: il caricamento è un filo tratteggiato che scorre (comportamento 2 in attesa), lo stato vuoto è il logo a riposo.

## Stati del logo

Il logo è sempre l'immagine originale. Si anima l'immagine intera e un'**aura** disegnata attorno con il tratto del filo. Il disegno del logo non cambia mai.

| Stato | Logo | Aura | Quando |
|---|---|---|---|
| **Riposo** | respiro: scala 1 → 1,03 in 4 s, inclinazione ferma | nessuna | nulla in corso |
| **Ascolto** | si inclina di 4° verso chi parla, scala 1,04 | un anello di filo che si allarga con il volume della voce | microfono aperto, chiamata in entrata |
| **Elaborazione** | oscillazione lenta di ±2° | un tratto di filo che gira attorno al logo (1,4 s a giro), tratteggiato | Aida sta pensando, operazione in corso |
| **Comunicazione** | piccolo rimbalzo in sincronia con le frasi | il filo attorno vibra come un'onda | Aida parla o scrive |
| **Completamento** | compressione e rilascio con molla viva | l'anello si chiude, diventa pieno e lascia partire un impulso | operazione riuscita |

Passaggi tra stati: 320 ms, l'aura si trasforma senza sparire. Con riduzione del movimento restano solo il cambio dell'aura (tratteggiata, piena) e la frase di stato.

Lo stesso componente serve la barra laterale del gestionale, il centro di Aida dal vivo, la scheda centrale dell'app e la fine del sito.

## Per piattaforma

**Sito**
- Un filo conduttore unico disegnato dallo scorrimento.
- Due sezioni fissate allo schermo (problema e storia di Maria).
- Titoli che entrano parola per parola, una sola volta.
- Nessuna animazione d'ingresso sulle sezioni successive oltre a queste: il movimento è concentrato in tre momenti.

**Gestionale**
- Quasi fermo quando non succede nulla: è uno strumento di lavoro.
- Si muove quando arriva un evento reale: la cifra scorre, il filo della persona si riempie, la riga nuova entra dall'alto e resta evidenziata per due secondi, poi torna neutra.
- Pannelli laterali: entrano da destra in `media` con molla morbida; il contenuto sotto non si sposta.
- Aida dal vivo: l'unico luogo con movimento continuo, e solo durante le sessioni.

**iOS**
- Molle native per ogni spostamento; tocchi aptici su conferma, cambio scheda, errore.
- Geometria condivisa tra biglietto e dettaglio.
- Il filo del percorso si disegna all'apertura.
- Onda reale dal microfono nella scheda Aida.

## Regole

- Mai più di un'animazione continua visibile per schermata (escluso Aida dal vivo).
- Niente che si muova mentre si legge un testo lungo.
- Uscite più rapide delle entrate.
- Solo trasformazioni e opacità; mai animare dimensioni che ricalcolano l'impaginazione.
- Obiettivo 60 fotogrammi al secondo; se una scena scende sotto 50 su un portatile medio, si semplifica.
- `prefers-reduced-motion` e "Riduci movimento": stato finale immediato, dissolvenze di 120 ms, nessun impulso, nessuna scena fissata allo schermo.

## Animazioni di terze parti

React Bits resta disponibile sul web per ciò che copre bene (contatori, testo che entra). Le animazioni che portano l'identità (filo, impulsi, stati del logo, organismo) sono scritte su misura, perché sono il marchio.
