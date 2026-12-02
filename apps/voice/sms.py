"""Invio dell'SMS di conferma, con il primo canale disponibile.

1. Twilio (numero dell'account, TWILIO_PHONE_NUMBER).
2. Telnyx (serve credito sull'account e il numero collegato a un profilo SMS).
3. App Messaggi del Mac, solo con AIDA_SMS_MAC=1 (serve un iPhone collegato con l'inoltro SMS).

Guardian: si scrive solo ai numeri in AIDA_ALLOWED_NUMBERS.
"""

import asyncio
import os
import subprocess

import requests
from loguru import logger


def _allowed(to: str) -> bool:
    allowed = {n.strip() for n in os.environ.get("AIDA_ALLOWED_NUMBERS", "").split(",") if n.strip()}
    return to in allowed


def _twilio(to: str, text: str) -> str | None:
    sid, token = os.environ.get("TWILIO_ACCOUNT_SID"), os.environ.get("TWILIO_AUTH_TOKEN")
    sender = os.environ.get("TWILIO_PHONE_NUMBER")
    if not sid or not token or not sender:
        return "Twilio non configurato"
    r = requests.post(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
        auth=(sid, token),
        data={"From": sender, "To": to, "Body": text},
        timeout=15,
    )
    if r.status_code < 300:
        return None
    data = r.json()
    return f"Twilio: {data.get('message')} ({data.get('code')})"


def _telnyx(to: str, text: str) -> str | None:
    key, sender = os.environ.get("TELNYX_API_KEY"), os.environ.get("TELNYX_PHONE_NUMBER")
    if not key or not sender:
        return "Telnyx non configurato"
    r = requests.post(
        "https://api.telnyx.com/v2/messages",
        headers={"Authorization": f"Bearer {key}"},
        json={"from": sender, "to": to, "text": text},
        timeout=15,
    )
    if r.status_code < 300:
        return None
    errors = r.json().get("errors") or [{}]
    return f"Telnyx: {errors[0].get('title')} ({errors[0].get('code')})"


_APPLESCRIPT = """on run argv
  tell application "Messages"
    set smsService to first account whose service type = SMS
    send (item 2 of argv) to participant (item 1 of argv) of smsService
  end tell
end run"""


def _mac_messages(to: str, text: str) -> str | None:
    p = subprocess.run(["osascript", "-", to, text], input=_APPLESCRIPT, capture_output=True, text=True, timeout=20)
    return None if p.returncode == 0 else f"Messaggi: {p.stderr.strip()}"


def _send(to: str, text: str) -> tuple[bool, str]:
    if not _allowed(to):
        return False, "bloccato dal Guardian: numero non in AIDA_ALLOWED_NUMBERS"
    errors = []
    # Messaggi del Mac è escluso di default: accetta l'invio anche senza iPhone collegato e poi non
    # lo consegna, quindi falserebbe l'esito. Si attiva con AIDA_SMS_MAC=1 (serve l'inoltro SMS).
    channels = [("twilio", _twilio), ("telnyx", _telnyx)]
    if os.environ.get("AIDA_SMS_MAC") == "1":
        channels.append(("messaggi-mac", _mac_messages))
    for name, channel in channels:
        try:
            err = channel(to, text)
        except Exception as e:  # un canale che non risponde non deve far cadere la chiamata
            err = f"{name}: {e}"
        if err is None:
            return True, name
        errors.append(err)
    return False, "; ".join(errors)


async def send_sms(to: str, text: str) -> tuple[bool, str]:
    ok, detail = await asyncio.to_thread(_send, to, text)
    (logger.info if ok else logger.warning)(f"SMS {'inviato' if ok else 'NON inviato'} ({detail})")
    return ok, detail
