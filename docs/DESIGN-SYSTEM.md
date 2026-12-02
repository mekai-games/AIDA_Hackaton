# Design system · versione 2 «Il filo»

Sito, gestionale e app sono tre facce dello stesso prodotto. Un'unica fonte di token, `assets/brand/tokens.json`, genera `apps/web/src/styles/tokens.css` e `apps/ios/AidaPersonal/DesignSystem/AidaTokens.swift` (`npm run tokens`). Le scelte e le motivazioni complete stanno in `docs/redesign/` (direzione artistica `02`, sistema `03`, movimento `08`).

## L'idea

Aida tiene insieme persone e servizi con un filo. Il filo è il segno grafico di tutto il prodotto:

| Segno | Significato |
|---|---|
| filo **tratteggiato** | persona non ancora raggiunta, passo ancora da fare |
| filo **pieno** | passo fatto |
| **punto pieno** | traguardo |
| **spirale** | telefonata |
| **impulso** | sta succedendo qualcosa: menta se è Aida, corallo se è una persona |
| **tessera** (quadrato arrotondato inclinato, la forma del logo) | un momento importante: un appuntamento |

Regole di pagina: frasi al posto delle schede con numeri; una sola superficie bianca per pagina; il corallo solo per le persone; lo stato in una parola.

## Marchio

Logo e scritta sono **quelli forniti** (`logo.png`, variante 01), ritagliati senza ridisegno: `assets/brand/aida-icon.png`, `aida-wordmark.png`. Non si ridisegnano in SVG. La presenza di Aida (`PresenzaAida` sul web, `Presenza.swift` su iOS) è l'icona originale con cinque stati: riposo, ascolto, elaborazione, comunicazione, completamento.

## Colore

| Nome | Hex | Ruolo |
|---|---|---|
| Deep Teal | `#214E4B` | azioni primarie, filo pieno |
| Soft Sage | `#629D8C` | filo secondario (`thread`), Aida |
| Light Mint | `#B8D8C5` | impulso di Aida, superfici di supporto |
| Warm Coral | `#EF9C89` | **solo le persone**: richieste, delegati, "serve una persona". Mai errori |
| Notte | `#0E2422` | campo scuro di "Dal vivo" |
| Quiete | `#EAF3EC` | campo calmo per il prossimo passo e le proposte |
| Warm Ivory | `#F5F7F2` | sfondo |

Stati operativi: confermato `#2C7A5B`, in attesa `#A8761F`, spostato `#3B6C99`, disdetto `#73847F`, critico `#B9433A` (solo emergenze ed errori). Tema scuro con accento `#8CCBB6`.

## Tipografia

- **Web**: Manrope per titoli, frasi e cifre (`font-display`, classe `.cifra`); Geist per l'interfaccia.
- **iOS**: SF Pro con Dynamic Type; SF Pro Rounded per cifre ed elementi di marca.
- Le frasi di pagina vanno da 32 a 40 px con tracking negativo; il testo di lavoro da 13,5 a 15 px.

## Raggi e superfici

`control` 10 (pulsanti, campi), `sheet` 16 (il foglio bianco, i pannelli), `field` 28 (grandi campi). Ombre leggere tinte di verde; `shadow-sopra` solo per ciò che sta sopra la pagina (fogli, menu).

## Componenti condivisi (web, `apps/web/src/components/aida`)

| Componente | Uso |
|---|---|
| `FiloStato`, `parolaStato` | lo stato di una persona come filo a quattro tappe |
| `FiloCampagna` | inviti → raggiunte → confermate → presentate |
| `FiloAttesa` | caricamento |
| `Cifra` | numero che scorre al nuovo valore |
| `Tessera` | data di un appuntamento |
| `PresenzaAida` | il logo vivo, cinque stati |
| `Pitto` | pittogrammi a tratto |
| `organismo/Organismo`, `OrganismoDemo` | i moduli di Aida dentro la membrana del Guardian (dal vivo e dimostrazione del sito) |

Gestionale (`components/control`): `Shell` con `Pagina`, `Segmenti`, `PersonPanel`, `CallScene`, grafici. iOS (`DesignSystem/`): `Filo.swift`, `Tessera.swift`, `Presenza.swift`, `Components.swift`, `Effects.swift`.

## Movimento

Durate: tocco 90 ms, breve 180, media 320, ampia 520, impulso 900. Curve: `arrivo` `cubic-bezier(.16,1,.3,1)`, `uscita` `cubic-bezier(.4,0,1,1)`, `passo` `cubic-bezier(.2,.8,.2,1)`. Molle: `morbida` (260/26) per pannelli e filo, `viva` (420/18) per conferme e tessere. Scarto in sequenza 40 ms, al massimo otto elementi. Ogni animazione dice cosa è cambiato, cosa sta succedendo o dove si è arrivati; `prefers-reduced-motion` e "Riduci movimento" sono rispettati ovunque.

## Grafici

Il filo è anche il grafico: tratto pieno per ciò che è fatto, tratteggiato per ciò che manca. Una frase di lettura sopra ogni grafico, un grafico per vista, etichette dirette, cifre tabulari. Per i distretti quattro toni dello stesso verde, mai il corallo.
