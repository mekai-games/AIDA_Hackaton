"""Server della telefonata reale di Aida.

    uv run server.py --host-pubblico <host>

- POST /   → TwiML: Twilio collega l'audio della chiamata al WebSocket /ws
- WS   /ws → una sessione del bot Pipecat (bot.py) per ogni chiamata
"""

import argparse
import os
import uuid

import uvicorn
from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import Response
from loguru import logger
from pipecat.runner.types import WebSocketRunnerArguments

import bot

app = FastAPI()
PUBLIC_HOST = os.getenv("AIDA_VOICE_PUBLIC_HOST", "")


def twiml() -> str:
    preamble = os.getenv("AIDA_VOICE_TWIML_PREAMBLE", "")
    say = f'<Say language="it-IT">{preamble}</Say>' if preamble else ""
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<Response>{say}<Connect><Stream url="wss://{PUBLIC_HOST}/ws"/></Connect></Response>'
    )


@app.post("/")
async def call_webhook() -> Response:
    logger.info("Twilio chiede le istruzioni della chiamata")
    return Response(content=twiml(), media_type="application/xml")


@app.post("/status")
async def call_status() -> dict:
    return {"ok": True}


@app.post("/telnyx/texml")
async def telnyx_texml() -> Response:
    """TeXML (Telnyx): collega l'audio della chiamata al WebSocket /ws in modalità bidirezionale."""
    logger.info("Telnyx chiede le istruzioni della chiamata")
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<Response><Connect><Stream url="wss://{PUBLIC_HOST}/ws" bidirectionalMode="rtp" '
        'bidirectionalCodec="PCMU"/></Connect></Response>'
    )
    return Response(content=xml, media_type="application/xml")


@app.post("/telnyx/events")
async def telnyx_events(request: Request) -> dict:
    """Notifiche della Voice API Telnyx (squilla, risposta, fine chiamata): per ora solo log."""
    try:
        data = (await request.json()).get("data", {})
        logger.info(f"Telnyx: {data.get('event_type')} {data.get('payload', {}).get('hangup_cause', '')}")
    except Exception:
        logger.info("Telnyx: notifica non leggibile")
    return {"ok": True}


@app.websocket("/ws")
async def call_stream(websocket: WebSocket) -> None:
    await websocket.accept()
    logger.info("Twilio ha aperto il canale audio")
    args = WebSocketRunnerArguments(websocket=websocket, session_id=str(uuid.uuid4()))
    args.handle_sigint = False
    await bot.bot(args)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host-pubblico", required=True)
    parser.add_argument("--port", type=int, default=7860)
    a = parser.parse_args()
    PUBLIC_HOST = a.host_pubblico.removeprefix("https://").rstrip("/")
    uvicorn.run(app, host="127.0.0.1", port=a.port)
