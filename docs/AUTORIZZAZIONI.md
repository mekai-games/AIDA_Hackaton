# Autorizzazioni, sicurezza, privacy

## Ruoli

| Ruolo | Può | Non può |
|---|---|---|
| **Citizen** | proprie informazioni, appuntamenti, percorsi, documenti, consensi, deleghe; agire per altri solo se delegato | vedere dati di altri cittadini |
| **Institutional Operator** | campagne, inviti, chiamate, SMS, appuntamenti dei cittadini del **proprio ente** | vedere cittadini di altri enti; leggere documenti non condivisi dall'ente |
| **Association Operator** | iscritti della **propria associazione** e solo negli ambiti condivisi (contatti, richieste, date degli appuntamenti) | anagrafe completa, spazio sanitario, campagne |
| **Authorized Delegate** | le sole attività della delega (vedere/gestire appuntamenti, chiedere supporto, documenti, notifiche) | ciò che non è nella delega |
| **Administrator** | configurazioni, reset della demo, autoverifica di sicurezza | contenuti clinici |
| **AI Service** (`aida_agent`) | operazioni sui dati organizzativi per conto dei flussi autorizzati | **nessun privilegio sullo schema `clinical`** |

Nel prototipo il delegato è un cittadino con account (Luca) che riceve una delega: le policy controllano la delega, non il tipo di account.

## Livelli di protezione

1. **Route API** — `route(roles, handler)` verifica il token firmato (HS256, issuer/audience, scadenza) e il ruolo.
2. **Row Level Security** — ogni tabella ha RLS; le letture avvengono come `authenticated` con le claim della richiesta. Funzioni `security definer` (`aida.can_view_citizen`, `aida.association_can_see`) evitano ricorsioni e centralizzano la regola. Un id cambiato nell'URL dà 404.
3. **Guardian** — controlli deterministici prima di ogni operazione: rifiuti e "già fatto", massimo 1 contatto al giorno e 3 a settimana (oltre serve una motivazione registrata), numeri ammessi per canali reali, posti realmente liberi e proposti nella stessa conversazione, deleghe e ambiti, filtro clinico in ingresso (emergenze → 112, sintomi → medico, farmaci/vaccini → nessuna indicazione) e in uscita.
4. **Privilegi del database** — il ruolo dei moduli agentici non può leggere i documenti sanitari: verificato da `GET /api/v1/admin/security-check` e dal test `database: ruoli, privilegi e RLS`.
5. **Registri** — `system_events` (cosa è successo, chi, quali moduli, origine reale/sintetica/simulata), `audit_log` (prima/dopo, autore, motivazione), `agent_tasks`.

## Dati

- Dati amministrativi e organizzativi in `public`; documenti in `clinical`, accesso solo esplicito.
- Il profilo di contatto e il calcolo del prossimo contatto non usano dati clinici.
- Memory Agent: solo fasce orarie, canale, lingua, esigenze di comunicazione, delegato, barriera, recapito; ogni fatto ha la frase di origine; delegati, recapiti e lingua richiedono approvazione umana; le domande cliniche diventano solo "domanda clinica, rimandata al medico".
- Insight Agent: solo aggregati; nessun punteggio di rischio individuale; categorie applicate dopo approvazione.
- Notifiche: sulla schermata di blocco sempre "Hai un nuovo aggiornamento in Aida".
- Link SMS: codice casuale di 24 caratteri, nessun dato personale nell'URL, scadenza dopo l'appuntamento, pagine `noindex`.
- Associazioni: collegamento con scelta degli ambiti, revocabile in ogni momento; mai accesso allo spazio sanitario.
- Segreti: solo variabili d'ambiente lato server; in locale la chiave del modello è letta da un file fuori dal repository. Password con scrypt; refresh token salvati solo come hash e ruotati.

## Cosa NON è dichiarato

Il progetto **non** è dichiarato conforme al GDPR né pronto per l'uso clinico. Un'implementazione reale richiede: valutazione d'impatto (DPIA), basi giuridiche per ente e associazione, accordi di contitolarità o nomina a responsabile, identificazione verificata (SPID/CIE) per l'abbinamento account–cittadino, verifica delle integrazioni con i gestionali e con il Fascicolo Sanitario Elettronico, revisione della base di conoscenza sulle fonti ufficiali, test di sicurezza indipendenti.
