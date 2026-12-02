"""Fa partire una telefonata reale di Aida.

    uv run dial.py <host-pubblico> [maria|luca] [--twilio]

Di default usa Telnyx (TeXML): Telnyx chiama il numero e chiede le istruzioni a
https://<host>/telnyx/texml, dove il server collega l'audio al WebSocket /ws.
Con --twilio usa Twilio (istruzioni a https://<host>/); col Trial Twilio l'audio
in diretta è bloccato. Si possono chiamare solo i numeri in AIDA_ALLOWED_NUMBERS.
"""

import os
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv

load_dotenv(Path.home() / ".mekai-hub" / "aida.env", override=True)

# Con l'account Trial Twilio non si può comprare un numero: si usa quello condiviso della prova.
TWILIO_TRIAL_FROM = "+4915888620339"


def dial_telnyx(host: str, to: str) -> str:
    app_id = os.environ["TELNYX_TEXML_APP_ID"]
    r = requests.post(
        f"https://api.telnyx.com/v2/texml/calls/{app_id}",
        headers={"Authorization": f"Bearer {os.environ['TELNYX_API_KEY']}"},
        json={"To": to, "From": os.environ["TELNYX_PHONE_NUMBER"], "Url": f"https://{host}/telnyx/texml"},
        timeout=15,
    )
    data = r.json()
    if r.status_code >= 300:
        sys.exit(f"Telnyx ha rifiutato la chiamata: {data.get('errors') or data}")
    return f"{data.get('call_sid')} ({data.get('status')})"


def dial_twilio(host: str, to: str) -> str:
    sid, token = os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"]
    r = requests.post(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Calls.json",
        auth=(sid, token),
        # Col Trial Twilio sono ammessi solo To, From e Url (niente Method né Twiml).
        # Mittente: numero Twilio se c'è; altrimenti un caller ID verificato; col Trial il numero condiviso.
        data={
            "To": to,
            "From": os.environ.get("TWILIO_PHONE_NUMBER") or os.environ.get("TWILIO_CALLER_ID") or TWILIO_TRIAL_FROM,
            "Url": f"https://{host}/",
        },
        timeout=15,
    )
    data = r.json()
    if r.status_code >= 300:
        sys.exit(f"Twilio ha rifiutato la chiamata: {data.get('code')} {data.get('message')}")
    return f"{data['sid']} ({data['status']})"


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        sys.exit("Uso: uv run dial.py <host-pubblico> [maria|luca] [--twilio]")
    host = args[0].removeprefix("https://").removeprefix("http://").rstrip("/")
    who = (args[1] if len(args) > 1 else "maria").lower()
    to = os.environ["NUMERO_MARIA" if who == "maria" else "NUMERO_LUCA"]

    allowed = {n.strip() for n in os.environ.get("AIDA_ALLOWED_NUMBERS", "").split(",") if n.strip()}
    if to not in allowed:
        sys.exit("Numero non consentito: non è in AIDA_ALLOWED_NUMBERS.")

    result = dial_twilio(host, to) if "--twilio" in sys.argv else dial_telnyx(host, to)
    print(f"Chiamata avviata verso {who}: {result}")


if __name__ == "__main__":
    main()
