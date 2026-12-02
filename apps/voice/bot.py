"""Aida al telefono: telefonata reale via Telnyx o Twilio (audio in diretta su WebSocket).

Pipeline: telefono (audio 8 kHz) → ElevenLabs STT → Claude → ElevenLabs TTS → telefono.
Lo scenario (persona, esame, orari, testi) è in scenario.py; l'SMS di conferma in sms.py.

Avvio: vedi README.md (server.py + dial.py). I segreti si leggono da ~/.mekai-hub/aida.env.
"""

import os
from pathlib import Path

from dotenv import load_dotenv
from loguru import logger
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import EndWorkerFrame, FunctionCallResultProperties, TTSSpeakFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import (
    LLMContextAggregatorPair,
    LLMUserAggregatorParams,
)
from pipecat.runner.types import RunnerArguments
from pipecat.runner.utils import create_transport
from pipecat.services.anthropic.llm import AnthropicLLMService
from pipecat.services.elevenlabs.stt import ElevenLabsRealtimeSTTService
from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
from pipecat.services.llm_service import FunctionCallParams
from pipecat.transcriptions.language import Language
from pipecat.transports.base_transport import BaseTransport
from pipecat.transports.websocket.fastapi import FastAPIWebsocketParams
from pipecat.turns.user_start.min_words_user_turn_start_strategy import MinWordsUserTurnStartStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies
from pipecat.workers.runner import WorkerRunner

import scenario
from sms import send_sms

load_dotenv(Path.home() / ".mekai-hub" / "aida.env", override=True)

MODEL = os.getenv("AIDA_VOICE_MODEL", "claude-haiku-5-5")


def make_tools(to_number: str):
    """Funzioni che Claude può usare durante la chiamata (agenda dello scenario, SMS reale)."""

    # Orari che Aida ha davvero proposto in questa chiamata: solo questi si possono confermare.
    offered: set[str] = {scenario.PROPOSED.id}
    rejected: set[str] = set()
    confirmed: dict[str, scenario.Slot] = {}

    async def trova_altri_orari(
        params: FunctionCallParams,
        dalle: str | None = None,
        alle: str | None = None,
        giorni: list[str] | None = None,
    ):
        """Cerca orari liberi per l'ecografia nella sede, dentro le disponibilità della persona.

        Args:
            dalle: Inizio della fascia in cui la persona è disponibile, formato 24 ore "HH:MM" (es. "14:00"), o null.
            alle: Fine della fascia in cui la persona è disponibile, formato 24 ore "HH:MM" (es. "15:00"), o null.
            giorni: Giorni in cui è disponibile, tra lunedi, martedi, mercoledi, giovedi, venerdi, sabato; null se va bene ogni giorno.
        """
        rejected.add(scenario.PROPOSED.id)
        found = scenario.search(dalle, alle, giorni, rejected)
        offered.update(s.id for s in found)
        logger.info(f"Funzione trova_altri_orari (dalle {dalle} alle {alle}, giorni {giorni}): {[s.short for s in found]}")
        await params.result_callback(
            {
                "sede": scenario.SITE_SPOKEN,
                "orari": [{"slot_id": s.id, "quando": s.spoken} for s in found],
                "nota": None if found else "Nessun orario libero in quella fascia: dillo e chiedi un'altra fascia.",
            }
        )

    async def conferma_appuntamento(params: FunctionCallParams, slot_id: str):
        """Conferma l'appuntamento e invia l'SMS. Usare solo dopo un sì esplicito alla domanda di conferma.

        Args:
            slot_id: L'identificativo dell'orario accettato (quello proposto all'inizio o uno restituito da trova_altri_orari).
        """
        slot = scenario.SLOTS.get(slot_id)
        if not slot or slot_id not in offered:
            await params.result_callback({"ok": False, "errore": "Orario non proposto in questa chiamata: usa trova_altri_orari."})
            return
        logger.info(f"Funzione conferma_appuntamento: {slot.spoken}")
        confirmed["slot"] = slot
        ok, detail = await send_sms(to_number, scenario.sms_text(slot))
        await params.result_callback(
            {
                "ok": True,
                "appuntamento": f"{slot.spoken}, presso {scenario.SITE_SPOKEN}",
                "sms_inviato": ok,
                "nota": None if ok else "L'SMS non è partito: dì che la conferma le arriverà a breve.",
            }
        )
        logger.info(f"Esito SMS: {detail}")

    async def avvisa_familiare(params: FunctionCallParams, nome: str, numero: str):
        """Manda la conferma dell'appuntamento al familiare indicato dalla persona. Solo dopo che la persona ha confermato il numero ripetuto.

        Args:
            nome: Nome del familiare (es. "Luca").
            numero: Numero di cellulare dettato dalla persona, solo cifre (es. "3331234567").
        """
        slot = confirmed.get("slot")
        if not slot:
            await params.result_callback({"ok": False, "errore": "Prima conferma l'appuntamento con conferma_appuntamento."})
            return
        to = scenario.normalize_it_mobile(numero)
        logger.info(f"Funzione avvisa_familiare: {nome}, {numero} → {to}")
        if not to:
            await params.result_callback({"ok": False, "errore": "Numero non valido: un cellulare italiano ha 10 cifre e inizia con 3. Chiedi di ripeterlo."})
            return
        ok, detail = await send_sms(to, scenario.family_sms_text(slot, nome))
        logger.info(f"Esito SMS familiare: {detail}")
        if not ok and "Guardian" in detail:
            await params.result_callback({"ok": False, "errore": "In questa dimostrazione si può scrivere solo ai numeri autorizzati: dì che un operatore contatterà il familiare."})
            return
        await params.result_callback({"ok": ok, "familiare": nome, "numero": to})

    async def richiedi_operatore(params: FunctionCallParams, motivo: str):
        """Chiede che un operatore umano richiami la persona (es. nessun orario compatibile, domande complesse).

        Args:
            motivo: Perché serve l'operatore, in poche parole.
        """
        logger.info(f"Funzione richiedi_operatore: {motivo}")
        await params.result_callback({"ok": True, "messaggio": "Un operatore la richiamerà entro due giorni lavorativi."})

    async def chiudi_chiamata(params: FunctionCallParams):
        """Riattacca. Da usare solo quando la conversazione è finita, nella stessa risposta in cui saluti."""
        # Il saluto lo dice Claude nel testo della risposta: qui si chiude soltanto, dopo che la
        # voce ha finito di leggerlo (l'EndWorkerFrame segue in coda l'audio già inviato).
        logger.info("Funzione chiudi_chiamata")
        await params.result_callback({"ok": True}, properties=FunctionCallResultProperties(run_llm=False))
        await params.llm.push_frame(EndWorkerFrame())

    return [trova_altri_orari, conferma_appuntamento, avvisa_familiare, richiedi_operatore, chiudi_chiamata]


async def run_bot(transport: BaseTransport, runner_args: RunnerArguments, to_number: str) -> None:
    stt = ElevenLabsRealtimeSTTService(
        api_key=os.environ["ELEVENLABS_API_KEY"],
        settings=ElevenLabsRealtimeSTTService.Settings(language=Language.IT),
    )
    tts = ElevenLabsTTSService(
        api_key=os.environ["ELEVENLABS_API_KEY"],
        settings=ElevenLabsTTSService.Settings(
            voice=os.environ["ELEVENLABS_VOICE_ID"],
            model="eleven_flash_v2_5",
            language=Language.IT,
        ),
    )
    llm = AnthropicLLMService(
        api_key=os.environ["ANTHROPIC_API_KEY"],
        settings=AnthropicLLMService.Settings(model=MODEL, system_instruction=scenario.SYSTEM, max_tokens=400),
    )

    context = LLMContext(tools=make_tools(to_number))
    user_aggregator, assistant_aggregator = LLMContextAggregatorPair(
        context,
        user_params=LLMUserAggregatorParams(
            # Al telefono rumori ed eco facevano interrompere Aida dopo pochi millisecondi:
            # mentre parla la interrompono solo almeno 2 parole trascritte (quando tace ne basta 1).
            vad_analyzer=SileroVADAnalyzer(params=VADParams(confidence=0.75, start_secs=0.3)),
            user_turn_strategies=UserTurnStrategies(start=[MinWordsUserTurnStartStrategy(min_words=2)]),
        ),
    )

    pipeline = Pipeline(
        [
            transport.input(),
            stt,
            user_aggregator,
            llm,
            tts,
            transport.output(),
            assistant_aggregator,
        ]
    )

    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(enable_metrics=True, audio_in_sample_rate=8000, audio_out_sample_rate=8000),
    )
    runner = WorkerRunner(handle_sigint=runner_args.handle_sigint)
    await runner.add_workers(worker)

    @transport.event_handler("on_client_connected")
    async def on_client_connected(transport, client):
        logger.info("Chiamata collegata: Aida apre la conversazione")
        await worker.queue_frames([TTSSpeakFrame(scenario.OPENING, append_to_context=True)])

    @transport.event_handler("on_client_disconnected")
    async def on_client_disconnected(transport, client):
        logger.info("Chiamata terminata")
        await runner.cancel()

    await runner.run()


async def bot(runner_args: RunnerArguments):
    # Il fornitore (Twilio o Telnyx) si riconosce dal primo messaggio del WebSocket.
    params = lambda: FastAPIWebsocketParams(audio_in_enabled=True, audio_out_enabled=True)  # noqa: E731
    transport = await create_transport(runner_args, {"twilio": params, "telnyx": params})
    call = runner_args.call_data
    # Per l'SMS: il numero chiamato (Telnyx lo riporta nel primo messaggio), altrimenti quello di Maria.
    to_number = (call.get("to") if call else None) or os.environ["NUMERO_MARIA"]
    logger.info(f"Chiamata {call.get('call_id') if call else '?'} verso {to_number[:6]}…")
    await run_bot(transport, runner_args, to_number)
