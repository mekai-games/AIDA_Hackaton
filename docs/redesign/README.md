# Redesign di Aida · specifiche

Versione del 1 dicembre 2026. **Solo specifiche: nessun codice è stato modificato.** L'implementazione parte quando lo sviluppo è consentito, seguendo il piano del documento 9.

## In una pagina

Il prodotto attuale funziona ma si presenta come una serie di riquadri equivalenti, con troppo testo e nessuna idea visiva propria. Il redesign introduce un solo segno, **il filo**: una linea tratteggiata è una persona non ancora raggiunta, una linea piena è una persona raggiunta. Sito, gestionale e app raccontano la stessa cosa con lo stesso segno.

| Piattaforma | Prima | Dopo |
|---|---|---|
| Sito | dieci sezioni con la stessa forma, circa 1.200 parole | otto sezioni diverse, sotto le 300 parole; un filo che attraversa la pagina e racconta la storia di Maria |
| Gestionale | nove voci di menu, cruscotto con sette riquadri | sette voci in due gruppi; "Oggi" con due frasi, la coda "Serve una persona" e Aida sempre visibile |
| Agenti | otto icone collegate al centro | un organismo: il Guardian è la membrana, le sessioni lasciano una traccia, si può rivedere una telefonata passo per passo |
| App | home con sei blocchi, chat a fumetti | home con tre risposte; percorso come filo; Aida come presenza che ascolta e risponde una cosa alla volta |

## Documenti

1. [Analisi dello stato attuale](01-analisi.md)
2. [Direzione artistica: "Il filo"](02-direzione-artistica.md)
3. [Design system condiviso, versione 2](03-design-system.md)
4. [Sito istituzionale](04-sito.md)
5. [Gestionale](05-gestionale.md)
6. [Aida dal vivo: l'ecosistema agentico](06-aida-dal-vivo.md)
7. [App iOS](07-ios.md)
8. [Motion design e stati del logo](08-motion.md)
9. [Piano di implementazione e verifica](09-piano.md)

## Decisioni che servono dal committente

| # | Decisione | Proposta |
|---|---|---|
| 1 | Quando parte lo sviluppo | dall'inizio ufficiale dell'hackathon, come indicato nel brief |
| 2 | Logo ad alta risoluzione o vettoriale | serve per gli stati animati a grandi dimensioni e per l'icona dell'app; l'attuale è largo 190 px |
| 3 | Menu del sito | quattro voci invece di sette (le altre in "Altro") |
| 4 | Nomi delle sezioni del gestionale | Oggi, Persone, Agenda, Campagne, Rete, Dal vivo, Analisi al posto dei nomi del primo brief |
| 5 | Caratteri | Manrope per titoli e cifre anche nel gestionale, Geist per il resto, SF Pro Rounded su iOS |

Le decisioni 3 e 4 modificano richieste esplicite del primo brief: senza conferma restano i nomi e le voci originali.
