# Aida al telefono: chiamata reale

Aida chiama davvero un telefono, parla in italiano, propone un controllo di prevenzione, trova un orario
compatibile con la persona, conferma l'appuntamento e manda l'SMS di conferma (anche a un familiare, se
la persona lo chiede).

```
telefono ⇄ Twilio ⇄ WebSocket (server.py) ⇄ Pipecat: ElevenLabs STT → Claude → ElevenLabs TTS
```

Dati e enti sono **fittizi** (Rete Salute, Centro Screening ASL, Farmacia Mekai, Maria Rossi).

## File

| File | Cosa fa |
|---|---|
| `scenario.py` | Persona, agenda degli orari liberi, ricerca per fascia oraria, testi degli SMS, prompt di Aida |
| `bot.py` | Pipeline Pipecat e funzioni di Aida: `trova_altri_orari`, `conferma_appuntamento`, `avvisa_familiare`, `richiedi_operatore`, `chiudi_chiamata` |
| `sms.py` | Invio SMS (Twilio, poi Telnyx) con Guardian: si scrive solo ai numeri autorizzati |
| `server.py` | FastAPI: istruzioni della chiamata per Twilio/Telnyx e WebSocket dell'audio |
| `dial.py` | Fa partire la chiamata |

## Come si avvia

Serve Python 3.12 con [uv](https://docs.astral.sh/uv/). I segreti stanno **fuori dal repository** in
`~/.mekai-hub/aida.env`:

```
ANTHROPIC_API_KEY=...
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID=...
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=+1...          # numero Twilio con voce e SMS
NUMERO_MARIA=+39...                # telefono di chi interpreta Maria
NUMERO_LUCA=+39...                 # telefono di chi interpreta il figlio
AIDA_ALLOWED_NUMBERS=+39...,+39... # Guardian: chiamate e SMS solo verso questi numeri
```

1. Tunnel pubblico verso la porta 7860 (es. `cloudflared tunnel --url http://127.0.0.1:7860`), che dà un host
   tipo `qualcosa.trycloudflare.com`.
2. Server: `uv run server.py --host-pubblico qualcosa.trycloudflare.com`
3. Chiamata: `uv run dial.py qualcosa.trycloudflare.com maria --twilio`

Il log mostra trascrizioni, funzioni chiamate ed esito degli SMS.

## Regole di sicurezza

- Chiamate e SMS partono solo verso i numeri in `AIDA_ALLOWED_NUMBERS`.
- Aida dichiara di essere un'assistente automatica, chiede l'identità prima di dire perché chiama, non fa
  diagnosi e per i sintomi rimanda al medico o al 112.
- Conferma solo orari che ha davvero proposto e dopo un sì esplicito.
