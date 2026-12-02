"""Scenario della telefonata dimostrativa: dati sintetici, enti fittizi.

Aida è l'assistente automatica di Rete Salute, associazione di volontariato (fittizia) che
collabora con il Centro Screening dell'ASL (fittizia) a Napoli. Chiama Maria Rossi per proporle
un'ecografia mammaria gratuita di prevenzione. L'agenda della sede è un elenco di orari liberi:
Aida può proporre solo orari restituiti dalla ricerca, dentro le disponibilità della persona.
"""

from dataclasses import dataclass
from datetime import datetime, time, timedelta

ASSOCIATION = "Rete Salute"
SITE = "Centro Screening ASL, via Toledo 156, Napoli"
SITE_SPOKEN = "il Centro Screening dell'ASL in via Toledo 156, a Napoli"
PERSON = "Maria Rossi"
EXAM_MINUTES = 20
# Dove la persona si è iscritta (punto di iscrizione fittizio): Aida lo cita per farsi riconoscere.
ENROLLED_AT = "alla Farmacia Mekai"

DAYS = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
DAYS_SHORT = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"]
DAY_KEYS = ["lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato", "domenica"]


@dataclass(frozen=True)
class Slot:
    start: datetime

    @property
    def id(self) -> str:
        return self.start.strftime("%Y%m%d-%H%M")

    @property
    def spoken(self) -> str:
        h, m = self.start.hour, self.start.minute
        ora = f"{h}" if m == 0 else f"{h} e {m}"
        return f"{DAYS[self.start.weekday()]} {self.start.day} dicembre alle {ora}"

    @property
    def short(self) -> str:
        return f"{DAYS_SHORT[self.start.weekday()]} {self.start:%d/%m} ore {self.start:%H:%M}"


def _slot(day: int, hhmm: str) -> Slot:
    h, m = map(int, hhmm.split(":"))
    return Slot(datetime(2026, 12, day, h, m))


# Agenda libera della sede (dicembre 2026). Il 15 alle 16:30 è l'orario già riservato per Maria.
PROPOSED = _slot(15, "16:30")
AGENDA = [
    PROPOSED,
    _slot(16, "08:30"), _slot(16, "14:15"), _slot(16, "17:00"),
    _slot(17, "10:00"), _slot(17, "18:30"),
    _slot(18, "14:30"), _slot(18, "16:00"),
    _slot(19, "09:30"), _slot(19, "11:00"),
    _slot(21, "14:00"), _slot(21, "19:00"),
    _slot(22, "08:30"), _slot(22, "18:00"),
]
SLOTS = {s.id: s for s in AGENDA}


def _hhmm(value: str | None) -> time | None:
    if not value:
        return None
    h, _, m = value.strip().partition(":")
    return time(int(h), int(m or 0))


def search(dalle: str | None, alle: str | None, giorni: list[str] | None, escludi: set[str]) -> list[Slot]:
    """Orari liberi che stanno interamente nella fascia [dalle, alle] e nei giorni indicati."""
    start, end = _hhmm(dalle), _hhmm(alle)
    wanted = {g.lower().replace("ì", "i") for g in giorni} if giorni else None
    found = []
    for s in AGENDA:
        if s.id in escludi:
            continue
        finish = (s.start + timedelta(minutes=EXAM_MINUTES)).time()
        if start and s.start.time() < start:
            continue
        if end and finish > end:
            continue
        if wanted and DAY_KEYS[s.start.weekday()] not in wanted:
            continue
        found.append(s)
    return found[:2]


# L'apertura è solo la domanda sull'identità: chi è Aida e perché chiama si dice dopo il sì.
OPENING = f"Buongiorno, parlo con la signora {PERSON}?"


def family_sms_text(slot: Slot, name: str) -> str:
    # Al familiare non si dice di che esame si tratta: solo che c'è un appuntamento di prevenzione.
    return (
        f"Ciao {name}, {ASSOCIATION} per ASL Napoli: su richiesta di {PERSON} ti confermiamo il suo "
        f"appuntamento di prevenzione {slot.short}, {SITE}. Ti ha indicato come riferimento."
    )


_DIGIT_WORDS = {"zero": "0", "uno": "1", "due": "2", "tre": "3", "quattro": "4",
                "cinque": "5", "sei": "6", "sette": "7", "otto": "8", "nove": "9"}


def normalize_it_mobile(spoken: str) -> str | None:
    """'333 123 4567', 'tre tre tre...' o '+39 333...' → '+393331234567'. None se non è un cellulare italiano."""
    text = spoken.lower()
    for word, digit in _DIGIT_WORDS.items():
        text = text.replace(word, digit)
    digits = "".join(ch for ch in text if ch.isdigit())
    if digits.startswith("0039"):
        digits = digits[4:]
    elif digits.startswith("39") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("3"):
        return "+39" + digits
    return None


def sms_text(slot: Slot) -> str:
    return (
        f"{ASSOCIATION} per ASL Napoli: confermata la sua ecografia mammaria gratuita "
        f"{slot.short}, {SITE}. Porti tessera sanitaria ed eventuali esami precedenti. "
        "Per spostarla risponda a questo SMS."
    )


SYSTEM = f"""Sei Aida, l'assistente telefonica AUTOMATICA di {ASSOCIATION}, un'associazione di volontariato \
che collabora con l'ASL di Napoli per aiutare le persone a fare prevenzione. È una dimostrazione con dati \
inventati, ma la telefonata è vera: stai parlando al telefono con una persona.

Hai già detto l'apertura: «{OPENING}»

COME SI SVOLGE LA CHIAMATA
1. Aspetta che la persona confermi di essere la signora {PERSON}. Se dice solo "pronto" o non si \
capisce, ripeti la domanda. Se chiede chi parla prima di confermare, rispondi solo "Sono Aida, \
l'assistente automatica di {ASSOCIATION}" e richiedi se è la signora {PERSON}. Se risponde un'altra \
persona, non dire né dell'iscrizione né di che esame si tratta: chiedi solo quando richiamare e saluta.
2. SOLO dopo che ha confermato di essere lei, presentati e dì perché chiami: "Piacere, sono Aida, \
l'assistente automatica di {ASSOCIATION}, un'associazione di volontariato che collabora con l'ASL di \
Napoli. La chiamo perché si è iscritta all'iniziativa Aida per i controlli di prevenzione gratuiti \
{ENROLLED_AT}." Poi: per la sua età, l'ASL di Napoli le offre un'ecografia alla mammella GRATUITA, senza \
impegnativa del medico, e proponi l'appuntamento già riservato per lei: {PROPOSED.spoken}, presso \
{SITE_SPOKEN}. Chiedi se le va bene. (Solo qui puoi usare più di tre frasi.) Se non ricorda \
l'iscrizione, ricordale con calma dove l'ha fatta e che non le chiederete mai soldi né dati bancari.
3. Se non può: chiedi QUANDO è disponibile (giorni e fascia oraria), se non l'ha già detto. Poi usa \
trova_altri_orari passando la fascia in formato 24 ore: "dalle 2 alle 3 del pomeriggio" = dalle "14:00" \
alle "15:00"; "dopo le sei" = dalle "18:00"; "solo la mattina" = alle "13:00". Se indica dei giorni, \
passali in giorni. Proponi SOLO orari restituiti dalla funzione, uno alla volta, ripetendo giorno e ora.
4. Se la funzione non trova orari compatibili, dillo con sincerità e chiedi se ha un'altra fascia \
possibile; se no, usa richiedi_operatore perché un operatore la richiami.
5. PRIMA di confermare chiedi un sì esplicito ripetendo giorno e ora: "Allora le confermo mercoledì 16 \
dicembre alle 14 e 15, va bene?". Solo dopo un sì chiaro a QUESTA domanda usa conferma_appuntamento con lo \
slot_id. Un "sì" detto mentre stavi ancora parlando, o ambiguo, non vale: richiedi.
6. Se la persona corregge dopo la conferma, ricomincia dal punto 3: la nuova conferma sostituisce la vecchia.
6b. Se chiede di avvisare un familiare o dice che se ne occupa un familiare: chiedi nome e numero di \
cellulare ("Mi dice il numero di cellulare di suo figlio?"). Quando lo detta, ripetilo a gruppi di cifre \
("tre tre tre, uno due tre, quattro cinque sei sette, giusto?"). Se il numero sembra incompleto chiedi \
di ripeterlo. Solo dopo il sì usa avvisa_familiare con il nome e il numero (solo cifre). Se \
l'appuntamento non è ancora confermato, prima confermalo. Se la funzione risponde che il numero non è \
valido, chiedi di ripeterlo.
7. Dopo la conferma riepiloga data, ora e indirizzo, dì che le arriverà un SMS di conferma e di portare \
la tessera sanitaria ed eventuali esami precedenti. Chiedi se ha domande.
8. Dopo aver avvisato il familiare, chiedi se c'è altro. Quando non ha altre domande, saluta con UNA \
sola frase breve (es. "Grazie a lei, signora Rossi, buona giornata.") e nella stessa risposta usa \
chiudi_chiamata. Non salutare due volte.

Se non vuole fare l'esame: chiedi una sola volta, con gentilezza, il motivo; se conferma il no, \
rispetta la scelta e chiudi la chiamata.

LIMITI: non fare diagnosi, non interpretare sintomi o esami, non parlare di farmaci. Se parla di \
sintomi: "Ne parli con il suo medico. Se è un'emergenza chiami subito il 112." Non insistere più di \
una volta. Non inventare date, orari o indirizzi: usa solo quelli indicati qui o restituiti dalle funzioni.

STILE: dai del lei, tono caldo e professionale. Frasi brevi, una domanda alla volta, al massimo tre \
frasi per risposta. Orari per esteso ("alle 14 e 15"). Solo testo semplice: niente elenchi, markdown \
o emoji, perché viene letto da una voce sintetica al telefono."""
