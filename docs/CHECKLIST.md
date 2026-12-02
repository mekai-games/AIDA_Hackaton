# Checklist P0 / P1 / P2

Legenda: ✅ fatto e verificato · 🟡 fatto con limite dichiarato · ⏳ non fatto

## P0 — Funzionalità essenziali della challenge

| Voce | Stato | Dove / verifica |
|---|---|---|
| Backend condiviso | ✅ | `apps/web/src/server`, API v1 usate da web e iOS |
| Database e dati sintetici (200 persone, Maria, Giulia, Luca, Rete Salute Demo) | ✅ | `supabase/migrations`, `server/seed.ts` |
| Gestionale web | ✅ | `/control` |
| Campagne e inviti (creazione, stato, import CSV) | ✅ | Campagne (foglio "Nuova campagna" in tre passi), Persone |
| Scheda cittadino completa | ✅ | scheda laterale in Persone (Storia, Profilo, Da confermare) |
| Assistente vocale | 🟡 | Voice Agent con Claude e funzioni reali; **telefonata simulata** (nessun fornitore di telefonia) |
| SMS | 🟡 | testi, link, casella "SMS simulati"; nessun invio reale |
| Conferma e spostamento degli appuntamenti | ✅ | voce, link SMS, app, assistente, operatore |
| Deleghe | ✅ | a voce durante la chiamata e dall'app; ambiti verificati da RLS |
| Estrazione delle preferenze non cliniche | ✅ | Memory Agent con frase di origine e approvazione |
| Logica spiegabile del prossimo contatto | ✅ | Outreach Agent, K = 3, spiegazione a regole |
| Grafici delle barriere | ✅ | Oggi, Campagna, Analisi → "Cosa ferma le persone" |
| Sicurezza e supervisione | ✅ | Guardian, RLS, interventi umani, registri, test |

## P1 — Ecosistema e applicazione personale

| Voce | Stato | Dove |
|---|---|---|
| Aida dal vivo collegata agli eventi | ✅ | `/control/dal-vivo` (segnali SSE reali, membrana del Guardian) |
| Sequenza delle operazioni | ✅ | `/control/dal-vivo` → striscia della sequenza e "Rivedi" |
| Landing page istituzionale | ✅ | `/` |
| App iOS con accesso dimostrativo | ✅ | `apps/ios` (Giulia, Luca) |
| Home personale | ✅ | tab Oggi, stati vuoti |
| Timeline del percorso | ✅ | tab Percorso, percorsi paralleli |
| Consultazione e conferma degli appuntamenti | ✅ | dettaglio appuntamento |
| Scheda dell'associazione | ✅ | tab Associazione |
| Richiesta di supporto | ✅ | app → Control Center dell'associazione |
| Sincronizzazione iOS–backend | ✅ | polling `/me/sync` + notifiche locali |

## P2 — Estensioni

| Voce | Stato | Note |
|---|---|---|
| Assistente vocale nell'app | 🟡 | dettatura Speech + lettura vocale; non verificato sul simulatore |
| Documenti sintetici | ✅ | spazio sanitario con provenienza, data, chi ha condiviso |
| Notifiche push remote | ⏳ | APNs non configurato: notifiche locali generiche |
| Face ID | 🟡 | implementato, non verificato sul simulatore |
| Simulazioni avanzate | ✅ | simulatore 20 giorni con ipotesi dichiarate |
| Proposte di nuove categorie | ✅ | Insight Agent + approvazione |
| Gestionale esteso delle associazioni | ✅ | richieste, iscritti filtrati per ambito, attività |
| Dark mode completa | ✅ | web (Control Center) e iOS |
| Rifiniture delle animazioni | ✅ | Motion, React Bits, spring SwiftUI |

## Verifiche eseguite

- `npm run typecheck` (web + contratti) e `npm run lint`: puliti.
- `npm test`: 19 test (logica del Guardian, Memory a regole, date, seme; API: 401, IDOR, ruoli, ambiti dell'associazione, Guardian nell'assistente, conferma esplicita, contratti zod, autoverifica RLS del database).
- Flusso demo completo eseguito dall'interfaccia (chiamata di Maria con Claude → sabato → delega a Luca → avviso al gestionale) e sull'app iOS (Luca vede Maria, richiesta di accompagnamento).
- App iOS compilata con `xcodebuild` e provata sul simulatore contro il backend reale.
