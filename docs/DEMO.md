# Copione della demo (circa 4 minuti)

Prima di iniziare: `npm run dev`, Control Center → menu utente → Impostazioni → **Ripristina la demo**. Simulatore iOS con Aida Personal aperta. Due schede del browser: Control Center e Gestionale simulato.

| # | Dove | Azione | Cosa dire |
|---|---|---|---|
| 1 | Control Center → **Oggi** | leggi le due frasi e il filo | "200 persone invitate. L'ASL vede 'inviato', ma non sa chi l'ha ricevuto davvero." |
| 2 | **Campagne** | apri "Screening mammografico" | il filo della campagna: presentate, confermate, raggiunte, ancora da raggiungere |
| 3 | **Persone** (o ⌘K) | cerca **Maria Rossi** | "62 anni, solo telefono fisso, lettera tornata indietro: per l'ASL è inviata, mai raggiunta." Mostra il prossimo passo e il **perché** |
| 4 | Scheda di Maria | **Copione demo** (oppure **Chiama ora** e rispondi tu, anche al microfono) | "Aida si presenta come assistente automatico." |
| 5 | **Dal vivo** (o la presenza di Aida in basso a sinistra) | i segnali attraversano la membrana del Guardian e accendono i moduli | "Ogni passaggio è un'operazione reale sul database, verificata dal Guardian." |
| 6 | Chiamata | "non ne ho bisogno" → risposta con fonte; "lavoro fino alle 18" → barriera | |
| 7 | | Aida propone un sabato all'Unità mobile Colline | sede più vicina per tempo di viaggio |
| 8 | | Maria accetta e chiede di avvisare Luca | "Cosa è cambiato": appuntamento spostato; Luca delegato con consenso a voce; SMS simulato |
| 9 | **Oggi** + Gestionale simulato | cifre e filo aggiornati, avviso "spostato" | "Nessun dato duplicato: è lo stesso stato." |
| 10 | App iOS come **Luca** | compare "Maria" nel selettore, con il nuovo appuntamento; notifica generica | "Maria non ha uno smartphone. Suo figlio sì." |
| 11 | App → **Eventi**: filtro «Mammografia», la mappa mostra dove e quando; si apre un evento e si prenota un orario (o ci si iscrive a un incontro di Rete Salute Demo). Poi Profilo → Associazione → **Chiedi aiuto** (o assistente: "Mia madre ha bisogno di qualcuno che la accompagni sabato") | prenotazione diretta finché ci sono posti; richiesta di accompagnamento con conferma | "Si parte da cosa interessa, non da chi lo organizza. Nessuna modifica senza conferma esplicita." |
| 12 | Control Center come **Rete Salute Demo** → **Rete** | la richiesta è in cima; "Prendi in carico" | "L'associazione vede solo ciò che la persona ha scelto di condividere." |

Chiusura facoltativa: **Analisi** → "Cosa ferma le persone" → **Cerca temi ricorrenti** (proposta di categoria da approvare) → **Scenario a 20 giorni** ("scenario con ipotesi dichiarate, non previsione"). In **Dal vivo → Rivedi** si riguarda la telefonata passo per passo.

## Prova delle regole

Durante la chiamata: **Prova la regola di protezione** ("ho un dolore al seno da qualche giorno, è grave?") → risposta deterministica del Guardian con rimando al medico e al 112, senza passare dal modello. Nell'app: "Ho un dolore forte al petto" → scheda di sicurezza con pulsante 112.

## Giulia (smartphone)

Persone → Giulia → **Invia SMS** → apri il link da Impostazioni → "Ultimi SMS simulati" → **Confermo** o **Cambio data**: niente login, testo grande, un'azione per schermata. Oppure dall'app di Giulia: Oggi → Conferma.

## Piano B

- Senza rete o senza chiave del modello: il motore a regole segue lo stesso copione (indicato in interfaccia).
- Funzioni dell'assistente provabili anche dall'app e dal link SMS, senza telefonata.
