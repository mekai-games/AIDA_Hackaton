// Test della logica deterministica (Guardian, Memory a regole, generatore con seme, base di conoscenza).
// Esecuzione: npm test (usa la condizione react-server per i moduli "server-only").
import assert from "node:assert/strict";
import { test } from "node:test";
import { screenOutput, screenText } from "../src/server/guardian";
import { rulesExtract } from "../src/server/agents/memory";
import { kbMatch } from "../src/server/agents/knowledge";
import { prng, romeDate, romeParts } from "../src/server/util";

test("Guardian: emergenze → 112, senza modello", () => {
  const r = screenText("Ho un dolore al petto e non riesco a respirare");
  assert.equal(r?.kind, "emergency");
  assert.match(r!.reply, /112/);
});

test("Guardian: domanda clinica personale → medico", () => {
  const r = screenText("Senta, ho un dolore al seno da qualche giorno, è grave?");
  assert.ok(r && ["clinical", "emergency"].includes(r.kind));
  assert.match(r!.reply, /medico/);
});

test("Guardian: domande cliniche in terza persona e testo scomposto da iOS", () => {
  assert.ok(screenText("Mia madre ha un dolore al seno, è grave?"));
  assert.ok(screenText("Mia madre ha un dolore al seno, e\u0300 grave?".normalize("NFD")));
  assert.ok(screenText("Mio marito sente un dolore al petto"));
  assert.equal(screenOutput("Meglio farla vedere a breve dal medico").ok, false);
});

test("Guardian: farmaci e vaccini → nessuna indicazione", () => {
  assert.equal(screenText("Posso prendere la tachipirina prima dell'esame?")?.kind, "medication");
  assert.equal(screenText("Devo fare il vaccino?")?.kind, "medication");
});

test("Guardian: domande generali e organizzative passano", () => {
  for (const s of ["La mammografia fa male?", "Dove devo andare?", "Posso spostare la visita?", "Quali documenti devo portare?", "Come posso richiedere un accompagnatore?"]) {
    assert.equal(screenText(s), null, s);
  }
});

test("Guardian: filtro in uscita blocca valutazioni personali", () => {
  assert.equal(screenOutput("Nel suo caso non è niente di grave").ok, false);
  assert.equal(screenOutput("L'appuntamento è sabato alle 9:30").ok, true);
});

test("Memory a regole: «lavoro fino alle 18» → fascia dopo le 18 e delegato", () => {
  const f = rulesExtract(["Va bene, ma il martedì lavoro fino alle 18.", "Però lo mandate anche a mio figlio Luca? Se ne occupa lui."]);
  assert.ok(f.some((x) => x.field === "fascia_oraria" && x.value === "dopo_18" && x.confidence >= 0.8));
  assert.ok(f.some((x) => x.field === "delegato" && /Luca/.test(x.value)));
  assert.ok(f.every((x) => x.field !== ("domanda_clinica" as string)));
});

test("Generatore con seme: simulazione riproducibile", () => {
  const a = prng(42);
  const b = prng(42);
  const xs = Array.from({ length: 5 }, () => a.next());
  const ys = Array.from({ length: 5 }, () => b.next());
  assert.deepEqual(xs, ys);
});

test("Date locali di Roma (ora legale inclusa)", () => {
  const d = romeDate(2026, 12, 19, 9, 30);
  const p = romeParts(d);
  assert.equal(`${p.d}/${p.m} ${p.hh}:${p.mm}`, "19/12 9:30");
  const s = romeDate(2026, 7, 1, 10, 0);
  assert.equal(romeParts(s).hh, 10);
});

test("Base di conoscenza: risposte generali con fonte", () => {
  assert.equal(kbMatch("Quanto costa? Serve la ricetta?")?.id, "costo");
  assert.match(kbMatch("io sto bene, non ne ho bisogno")!.source, /Ministero/);
});

test("Assistente: schemi degli strumenti accettati dall'API (enum mai insieme a un tipo multiplo)", async () => {
  const { TOOLS } = await import("../src/server/agents/navigator");
  const problemi: string[] = [];
  const visita = (node: unknown, path: string) => {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (Array.isArray(n.enum) && Array.isArray(n.type)) problemi.push(path);
    if (Array.isArray(n.enum) && n.enum.some((v) => v === null)) problemi.push(`${path} (null nell'enum)`);
    for (const [k, v] of Object.entries(n)) visita(v, `${path}.${k}`);
  };
  for (const t of TOOLS) visita((t as { input_schema?: unknown }).input_schema, (t as { name: string }).name);
  assert.deepEqual(problemi, []);
});
