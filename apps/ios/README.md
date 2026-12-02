# Aida Personal (iOS)

App nativa SwiftUI del cittadino, collegata allo stesso backend del Control Center (`/api/v1`).
Prototipo con **dati sintetici** e **accesso dimostrativo** (non è una verifica istituzionale dell'identità).

## Avvio

1. Avvia il backend web (`npm run dev` dalla radice del repo, porta 3000).
2. Apri `AidaPersonal.xcodeproj` in Xcode 26 (iOS 18+) oppure:

```bash
xcodebuild -project apps/ios/AidaPersonal.xcodeproj -scheme AidaPersonal -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath apps/ios/build/DerivedData build
```

3. Nel simulatore il Mac è raggiungibile su `http://localhost:3000`. Su iPhone reale imposta l'indirizzo del Mac in **Profilo › Sviluppo › Server API**.
4. Accedi come **Giulia** (cittadina con app) o **Luca** (figlio di Maria: diventa delegato dopo la telefonata di Aida dal Control Center).

## Struttura

| Cartella | Contenuto |
|---|---|
| `App/` | entry point, root (benvenuto · setup · blocco · schede), router, barra a cinque schede con il logo di Aida al centro, selettore persona |
| `Core/` | modelli dei contratti API, `APIClient` (async/await, refresh token con rotazione), Portachiavi, sessione, sincronizzazione (polling `/me/sync`), notifiche locali, Face ID, calendario, voce |
| `DesignSystem/` | `AidaTokens.swift` (generato da `scripts/build-tokens.mjs`, non modificare) · `Filo.swift` (tratto pieno/tratteggiato, stato a tappe, onda, caricamento) · `Tessera.swift` (tessera con la data, biglietto dell'appuntamento, proposta) · `Presenza.swift` (logo con i cinque stati) · `Components.swift` · `Effects.swift` |
| `Features/` | Onboarding, Oggi, Percorso, Appuntamenti, Spazio sanitario, Aida (assistente), Associazione, Profilo |

Il progetto usa una cartella sincronizzata (`PBXFileSystemSynchronizedRootGroup`): ogni file aggiunto in `AidaPersonal/` è compilato automaticamente.

## Note e limiti del prototipo

- **Marchio**: icona e scritta sono le immagini originali fornite (`AidaIcon`, `AidaWordmark`), mai ridisegnate; il "logo animato" anima l'immagine.
- **Design**: linguaggio "Il filo" (`docs/redesign/07-ios.md`, `08-motion.md`). Tratteggiato = da fare, pieno = fatto, corallo = una persona, tessera = un appuntamento. Liste a righe, non card; pulsanti alti 56 pt.
- **Schede**: la barra è personalizzata (il logo vivo al centro). Le cinque pile di navigazione si creano alla prima visita e restano vive; non si usa `TabView`, perché il margine inferiore non arriva ai contenuti delle schede.
- **Animazioni**: durate e molle da `AidaMotion`; stati del logo in `PresenzaAida` (riposo, ascolto, elaborazione, comunicazione, completamento). Rispettano Riduci movimento (sistema) e "Meno animazioni" nel Profilo.
- **Notifiche**: locali, generate dal polling (APNs non configurato). Sulla schermata di blocco solo «Hai un nuovo aggiornamento in Aida».
- **Voce**: riconoscimento `it-IT` (Speech) e lettura con AVSpeechSynthesizer; nel simulatore il microfono dipende dal Mac e può non essere disponibile.
- **Mappe**: sedi dimostrative; le tessere della mappa possono impiegare qualche secondo a caricarsi nel simulatore.
- **Concorrenza**: niente isolamento di default `MainActor` a livello di progetto: i colori dinamici di `AidaTokens.swift` vengono risolti da SwiftUI fuori dal main thread; le classi dell'app sono annotate `@MainActor` esplicitamente.
