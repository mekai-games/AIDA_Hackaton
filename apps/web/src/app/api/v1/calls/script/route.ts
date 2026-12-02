import { MARIA_SCRIPT, RULES_SCRIPT } from "@/server/agents/voice";
import { route, STAFF } from "@/server/http";

export const GET = route(STAFF, async () => ({ maria: MARIA_SCRIPT, rules: RULES_SCRIPT, note: "Copione dimostrativo (documento di progetto, sez. 15.2): le battute della persona sono lette dal sistema; le risposte di Aida sono generate dal vivo." }));
