// Test di integrazione su server in esecuzione (npm run dev). Verificano autorizzazioni, RLS e contratti.
// Se il server non risponde, i test vengono saltati.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { AssistantReply, EventSlot, Me, PreventionEventDetail, PreventionEventList, Today } from "@aida/contracts";

const B = process.env.AIDA_TEST_URL ?? "http://localhost:3000/api/v1";
let up = false;
const tok: Record<string, string> = {};

async function call(path: string, init: { token?: string; method?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const r = await fetch(B + path, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...(init.token ? { authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

before(async () => {
  try {
    up = (await fetch(`${B}/health`)).ok;
  } catch {
    up = false;
  }
  if (!up) return;
  for (const a of ["giulia", "luca", "operatore", "associazione"]) tok[a] = (await call("/auth/demo", { body: { account: a } })).data.accessToken;
});

test("senza token: 401", async (t) => {
  if (!up) return t.skip("server non attivo");
  assert.equal((await call("/me/today")).status, 401);
});

test("contratti: /me e /me/today rispettano gli schemi condivisi", async (t) => {
  if (!up) return t.skip("server non attivo");
  Me.parse((await call("/me", { token: tok.giulia })).data);
  Today.parse((await call("/me/today", { token: tok.giulia })).data);
});

test("IDOR: Luca non vede l'appuntamento di Giulia cambiando l'identificativo", async (t) => {
  if (!up) return t.skip("server non attivo");
  const items = (await call("/me/appointments", { token: tok.giulia })).data.items;
  const id = items[0].id;
  assert.equal((await call(`/me/appointments/${id}`, { token: tok.luca })).status, 404);
  assert.equal((await call(`/me/appointments/${id}/confirm`, { token: tok.luca, method: "POST" })).status, 404);
  const giulia = (await call("/me", { token: tok.giulia })).data.citizenId;
  assert.equal((await call("/me/today", { token: tok.luca, headers: { "x-aida-subject": giulia } })).status, 404);
});

test("ruoli: cittadini e associazioni fuori dalle route istituzionali", async (t) => {
  if (!up) return t.skip("server non attivo");
  assert.equal((await call("/control/overview", { token: tok.giulia })).status, 403);
  assert.equal((await call("/invitations", { token: tok.associazione })).status, 403);
  const giulia = (await call("/me", { token: tok.giulia })).data.citizenId;
  assert.equal((await call(`/citizens/${giulia}`, { token: tok.associazione })).status, 403);
});

test("operatore: vede solo cittadini del proprio ente; nessun dato clinico nel pannello", async (t) => {
  if (!up) return t.skip("server non attivo");
  const list = (await call("/invitations?pageSize=10", { token: tok.operatore })).data;
  assert.ok(list.total >= 200);
  const panel = (await call(`/citizens/${list.items[0].citizenId}`, { token: tok.operatore })).data;
  assert.ok(!("documents" in panel));
  assert.ok(panel.nextContact.reasons.length > 0);
});

test("associazione: solo gli ambiti condivisi", async (t) => {
  if (!up) return t.skip("server non attivo");
  const d = (await call("/associations/dashboard", { token: tok.associazione })).data;
  assert.equal(d.mode, "association");
  for (const m of d.members) {
    if (!m.sharedScopes.includes("contatti")) assert.equal(m.phone, null);
    if (!m.sharedScopes.includes("appuntamenti")) assert.equal(m.nextAppointment, null);
  }
});

test("assistente: domanda clinica intercettata dal Guardian con 112", async (t) => {
  if (!up) return t.skip("server non attivo");
  const r = (await call("/assistant/messages", { token: tok.giulia, body: { message: "Ho un dolore forte al petto, cosa devo fare?" } })).data;
  AssistantReply.parse(r);
  assert.equal(r.engine, "guardian");
  assert.ok(r.message.blocks.some((b: { type: string; callNumber?: string }) => b.type === "safety" && b.callNumber === "112"));
});

test("modifiche: lo spostamento richiede conferma esplicita e un posto valido", async (t) => {
  if (!up) return t.skip("server non attivo");
  const id = (await call("/me/appointments", { token: tok.giulia })).data.items[0].id;
  assert.equal((await call(`/me/appointments/${id}/reschedule`, { token: tok.giulia, body: { slotId: "00000000-0000-4000-8000-000000000000" } })).status, 400);
  const r = await call(`/me/appointments/${id}/reschedule`, { token: tok.giulia, body: { slotId: "00000000-0000-4000-8000-000000000000", confirm: true } });
  assert.ok([400, 409].includes(r.status));
});

test("database: ruoli, privilegi e RLS (autoverifica)", async (t) => {
  if (!up) return t.skip("server non attivo");
  const admin = (await call("/auth/demo", { body: { account: "admin" } })).data.accessToken;
  const r = (await call("/admin/security-check", { token: admin })).data;
  for (const c of r.checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
});

test("eventi: tabella, posti agganciati e migrazione attività", async (t) => {
  if (!up) return t.skip("server non attivo");
  const admin = (await call("/auth/demo", { body: { account: "admin" } })).data.accessToken;
  const r = (await call("/admin/security-check", { token: admin })).data;
  const names = r.checks.map((c: { name: string }) => c.name);
  for (const n of ["Ogni posto di screening appartiene a un evento", "I moduli agentici scrivono gli eventi", "Gli utenti non scrivono direttamente gli eventi"]) {
    assert.ok(names.includes(n), `controllo mancante: ${n}`);
  }
  for (const c of r.checks) assert.ok(c.ok, `${c.name}: ${c.detail}`);
});

test("eventi: Giulia vede eventi pubblicati con mappa e temi", async (t) => {
  if (!up) return t.skip("server non attivo");
  const r = await call("/prevention-events", { token: tok.giulia });
  assert.equal(r.status, 200);
  const list = PreventionEventList.parse(r.data);
  const mammo = list.items.find((e) => e.topic === "mammografia" && e.participation === "posto");
  assert.ok(mammo, "evento di mammografia con posti");
  assert.notEqual(mammo!.place.lat, null);
  assert.ok((mammo!.availability.freeSlots ?? 0) > 0);
  assert.ok(list.items.every((e) => e.status === "published" && e.availability.available));
  assert.ok(list.topics.some((x) => x.key === "mammografia" && x.count > 0));
  const filtered = PreventionEventList.parse((await call("/prevention-events?topic=cuore", { token: tok.giulia })).data);
  assert.ok(filtered.items.length > 0 && filtered.items.every((e) => e.topic === "cuore"));
});

test("eventi: bozza visibile solo all'organizzatore", async (t) => {
  if (!up) return t.skip("server non attivo");
  const titolo = "Giornata di prevenzione · Litorale";
  const op = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.operatore })).data);
  assert.ok(op.items.some((e) => e.title === titolo && e.status === "draft"));
  const giulia = PreventionEventList.parse((await call("/prevention-events", { token: tok.giulia })).data);
  assert.ok(!giulia.items.some((e) => e.title === titolo));
  const ass = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.associazione })).data);
  assert.ok(!ass.items.some((e) => e.title === titolo));
  assert.equal((await call("/prevention-events?all=1", { token: tok.giulia })).status, 403);
});

test("eventi: giorni e orari liberi", async (t) => {
  if (!up) return t.skip("server non attivo");
  const list = PreventionEventList.parse((await call("/prevention-events?topic=mammografia", { token: tok.giulia })).data);
  const ev = list.items.find((e) => e.participation === "posto")!;
  const d = PreventionEventDetail.parse((await call(`/prevention-events/${ev.id}`, { token: tok.giulia })).data);
  assert.ok(d.days.length > 0 && d.days.every((x) => x.free > 0));
  const slots = (await call(`/prevention-events/${ev.id}/slots?day=${d.days[0].day}`, { token: tok.giulia })).data;
  assert.ok(Array.isArray(slots.items) && slots.items.length > 0);
  for (const s of slots.items) EventSlot.parse(s);
});

// ───────────── Prenotazione e iscrizione dagli eventi ─────────────
async function eventoConPosti(token: string, topic: string) {
  const list = PreventionEventList.parse((await call(`/prevention-events?topic=${topic}`, { token })).data);
  const ev = list.items.find((e) => e.participation === "posto")!;
  const d = PreventionEventDetail.parse((await call(`/prevention-events/${ev.id}`, { token })).data);
  const day = d.days[d.days.length - 1].day;
  const slots = (await call(`/prevention-events/${ev.id}/slots?day=${day}`, { token })).data.items as { slotId: string; startsAt: string }[];
  return { ev, slots };
}
const attivi = async (token: string, title: string) =>
  ((await call("/me/appointments", { token })).data.items as { title: string; status: string; startsAt: string }[]).filter(
    (a) => a.title.toLowerCase().startsWith(title) && !["cancelled", "completed"].includes(a.status),
  );

test("prenotazione: serve conferma; chi non ha invito ottiene l'appuntamento", async (t) => {
  if (!up) return t.skip("server non attivo");
  const { ev, slots } = await eventoConPosti(tok.luca, "mammografia");
  const slot = slots[0];
  assert.equal((await call(`/me/prevention-events/${ev.id}/book`, { token: tok.luca, body: { slotId: slot.slotId } })).status, 400);
  const r = await call(`/me/prevention-events/${ev.id}/book`, { token: tok.luca, body: { slotId: slot.slotId, confirm: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.appointment.startsAt, slot.startsAt);
  const mine = await attivi(tok.luca, "mammografia");
  assert.equal(mine.length, 1);
  assert.equal(mine[0].startsAt, slot.startsAt);
});

test("prenotazione: posto conteso, una sola riesce", async (t) => {
  if (!up) return t.skip("server non attivo");
  const { ev, slots } = await eventoConPosti(tok.luca, "mammografia");
  const slot = slots[slots.length - 1];
  const res = await Promise.all(
    [tok.luca, tok.giulia].map((token) => call(`/me/prevention-events/${ev.id}/book`, { token, body: { slotId: slot.slotId, confirm: true } })),
  );
  assert.deepEqual(res.map((r) => r.status).sort(), [200, 409]);
});

test("prenotazione: chi è invitata sposta l'appuntamento dell'invito", async (t) => {
  if (!up) return t.skip("server non attivo");
  const prima = await attivi(tok.giulia, "screening cervicale");
  assert.equal(prima.length, 1);
  const { ev, slots } = await eventoConPosti(tok.giulia, "cervicale");
  const slot = slots[0];
  const r = await call(`/me/prevention-events/${ev.id}/book`, { token: tok.giulia, body: { slotId: slot.slotId, confirm: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const dopo = await attivi(tok.giulia, "screening cervicale");
  assert.equal(dopo.length, 1);
  assert.equal(dopo[0].startsAt, slot.startsAt);
});

test("prenotazione: per conto di chi non ha delegato → rifiutata", async (t) => {
  if (!up) return t.skip("server non attivo");
  const { ev, slots } = await eventoConPosti(tok.luca, "mammografia");
  const r = await call(`/me/prevention-events/${ev.id}/book`, {
    token: tok.luca,
    headers: { "x-aida-subject": "a1da0000-0000-4000-8000-0000000000a2" },
    body: { slotId: slots[0].slotId, confirm: true },
  });
  assert.ok([403, 404].includes(r.status), `status ${r.status}`);
});

test("iscrizione: si iscrive e annulla, il conteggio torna", async (t) => {
  if (!up) return t.skip("server non attivo");
  const list = PreventionEventList.parse((await call("/prevention-events?topic=cuore", { token: tok.luca })).data);
  const ev = list.items.find((e) => e.participation === "iscrizione")!;
  if (ev.me.registered) await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, method: "DELETE" });
  const base = PreventionEventDetail.parse((await call(`/prevention-events/${ev.id}`, { token: tok.luca })).data).availability.registered!;
  const r = await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const dopo = PreventionEventDetail.parse((await call(`/prevention-events/${ev.id}`, { token: tok.luca })).data);
  assert.equal(dopo.availability.registered, base + 1);
  assert.equal(dopo.me.registered, true);
  assert.equal((await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, method: "DELETE" })).status, 200);
  const fine = PreventionEventDetail.parse((await call(`/prevention-events/${ev.id}`, { token: tok.luca })).data);
  assert.equal(fine.availability.registered, base);
  assert.equal(fine.me.registered, false);
});

test("associazione: iscritti senza consenso solo contati", async (t) => {
  if (!up) return t.skip("server non attivo");
  const titolo = "Come funziona lo screening: incontro informativo";
  const list = PreventionEventList.parse((await call("/prevention-events", { token: tok.luca })).data);
  const ev = list.items.find((e) => e.title === titolo)!;
  if (ev.me.registered) await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, method: "DELETE" });
  type DashEvent = { id: string; registered: number; contacts: { name: string; phone: string | null }[] };
  const prima = ((await call("/associations/dashboard", { token: tok.associazione })).data.events as DashEvent[]).find((e) => e.id === ev.id)!;
  assert.equal((await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, body: { shareContact: false } })).status, 200);
  const dopo = ((await call("/associations/dashboard", { token: tok.associazione })).data.events as DashEvent[]).find((e) => e.id === ev.id)!;
  assert.equal(dopo.registered, prima.registered + 1);
  assert.ok(!dopo.contacts.some((c) => c.name.startsWith("Luca")), "il nome di Luca non deve arrivare all'associazione");
  assert.ok(dopo.contacts.some((c) => c.name.startsWith("Giulia")), "Giulia ha condiviso il contatto");
  await call(`/me/prevention-events/${ev.id}/register`, { token: tok.luca, method: "DELETE" });
});

test("assistente: mostra gli eventi del tema richiesto", async (t) => {
  if (!up) return t.skip("server non attivo");
  const r = (await call("/assistant/messages", { token: tok.luca, body: { message: "Ci sono eventi di mammografia in programma?" } })).data;
  AssistantReply.parse(r);
  const b = r.message.blocks.find((x: { type: string }) => x.type === "events");
  assert.ok(b, `nessun blocco eventi (motore ${r.engine})`);
  assert.ok(b.items.length > 0 && b.items.every((e: { topic: string }) => e.topic === "mammografia"));
  for (const e of b.items) PreventionEventList.shape.items.element.parse(e);
});

// ───────────── Control Center: gestione eventi ─────────────
const tra = (giorni: number, ore = 10) => {
  const d = new Date(Date.now() + giorni * 86400e3);
  d.setUTCHours(ore - 1, 0, 0, 0);
  return d.toISOString();
};
const incontro = (extra: Record<string, unknown> = {}) => ({
  title: `Incontro di prova ${Date.now()}`, description: "Incontro creato dai test.", topic: "stili_di_vita", kind: "incontro", participation: "iscrizione",
  startsAt: tra(5, 17), endsAt: tra(5, 19), placeName: "Centro civico di prova", address: "Via di Prova 1", lat: 41.9, lng: 12.5, capacity: 15, ...extra,
});

test("eventi CC: associazione crea e pubblica un incontro", async (t) => {
  if (!up) return t.skip("server non attivo");
  const body = incontro();
  const c = await call("/prevention-events", { token: tok.associazione, body });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } })).status, 200);
  const list = PreventionEventList.parse((await call("/prevention-events?topic=stili_di_vita", { token: tok.luca })).data);
  const ev = list.items.find((e) => e.id === c.data.id);
  assert.ok(ev, "l'evento pubblicato compare per i cittadini");
  assert.equal(ev!.organizer.kind, "association");
});

test("eventi CC: pubblicare senza coordinate → 400", async (t) => {
  if (!up) return t.skip("server non attivo");
  const c = await call("/prevention-events", { token: tok.associazione, body: incontro({ lat: null, lng: null }) });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const p = await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } });
  assert.equal(p.status, 400);
});

test("eventi CC: associazione non può legare una campagna ASL → 403", async (t) => {
  if (!up) return t.skip("server non attivo");
  const op = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.operatore })).data);
  const campaignId = op.items.find((e) => e.campaignId)!.campaignId;
  const c = await call("/prevention-events", { token: tok.associazione, body: incontro({ campaignId }) });
  assert.equal(c.status, 403);
});

test("eventi CC: l'ente genera i posti di un open day", async (t) => {
  if (!up) return t.skip("server non attivo");
  const op = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.operatore })).data);
  const siteId = op.items.find((e) => e.place.siteId && e.topic === "mammografia")!.place.siteId;
  const c = await call("/prevention-events", {
    token: tok.operatore,
    body: { title: `Open day mammografia ${Date.now()}`, description: "Open day dei test.", topic: "mammografia", kind: "esame", participation: "posto", startsAt: tra(7, 8), endsAt: tra(7, 13), siteId },
  });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(tra(7, 9)));
  const g = await call(`/prevention-events/${c.data.id}/slots/generate`, { token: tok.operatore, body: { days: [day], from: "09:00", to: "10:00", durationMin: 20 } });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.equal(g.data.created, 3);
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.operatore, method: "PATCH", body: { status: "published" } })).status, 200);
  const d = PreventionEventDetail.parse((await call(`/prevention-events/${c.data.id}`, { token: tok.luca })).data);
  assert.equal(d.availability.freeSlots, 3);
  assert.equal((await call(`/prevention-events/${c.data.id}/slots/generate`, { token: tok.associazione, body: { days: [day], from: "11:00", to: "12:00", durationMin: 20 } })).status, 403);
});

// ───────────── Correzioni dalla revisione finale ─────────────
test("revisione: pubblicare un evento conserva la descrizione", async (t) => {
  if (!up) return t.skip("server non attivo");
  const c = await call("/prevention-events", { token: tok.associazione, body: incontro({ description: "Testo da conservare." }) });
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } })).status, 200);
  const d = PreventionEventDetail.parse((await call(`/prevention-events/${c.data.id}`, { token: tok.luca })).data);
  assert.equal(d.description, "Testo da conservare.");
});

test("revisione: una bozza senza posizione si colloca e si pubblica", async (t) => {
  if (!up) return t.skip("server non attivo");
  const c = await call("/prevention-events", { token: tok.associazione, body: incontro({ lat: null, lng: null, description: "Da collocare." }) });
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { lat: 41.88, lng: 12.49 } })).status, 200);
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } })).status, 200);
  const d = PreventionEventDetail.parse((await call(`/prevention-events/${c.data.id}`, { token: tok.luca })).data);
  assert.equal(d.place.lat, 41.88);
  assert.equal(d.description, "Da collocare.");
});

test("revisione: chi è iscritto vede ancora l'evento quando è pieno", async (t) => {
  if (!up) return t.skip("server non attivo");
  const c = await call("/prevention-events", { token: tok.associazione, body: incontro({ capacity: 1 }) });
  await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } });
  assert.equal((await call(`/me/prevention-events/${c.data.id}/register`, { token: tok.luca, body: {} })).status, 200);
  const luca = PreventionEventList.parse((await call("/prevention-events", { token: tok.luca })).data);
  assert.ok(luca.items.some((e) => e.id === c.data.id && e.me.registered), "Luca deve ritrovare l'evento a cui è iscritto");
  const giulia = PreventionEventList.parse((await call("/prevention-events", { token: tok.giulia })).data);
  assert.ok(!giulia.items.some((e) => e.id === c.data.id), "per gli altri l'evento pieno non è disponibile");
});

test("revisione: annullare un evento con posti annulla gli appuntamenti e chiude i posti", async (t) => {
  if (!up) return t.skip("server non attivo");
  const op = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.operatore })).data);
  const siteId = op.items.find((e) => e.place.siteId && e.topic === "mammografia")!.place.siteId;
  const c = await call("/prevention-events", {
    token: tok.operatore,
    body: { title: `Open day da annullare ${Date.now()}`, description: "x", topic: "mammografia", kind: "esame", participation: "posto", startsAt: tra(9, 8), endsAt: tra(9, 13), siteId },
  });
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(tra(9, 9)));
  await call(`/prevention-events/${c.data.id}/slots/generate`, { token: tok.operatore, body: { days: [day], from: "09:00", to: "10:00", durationMin: 20 } });
  await call(`/prevention-events/${c.data.id}`, { token: tok.operatore, method: "PATCH", body: { status: "published" } });
  const slots = (await call(`/prevention-events/${c.data.id}/slots?day=${day}`, { token: tok.luca })).data.items as { slotId: string; startsAt: string }[];
  const b = await call(`/me/prevention-events/${c.data.id}/book`, { token: tok.luca, body: { slotId: slots[0].slotId, confirm: true } });
  assert.equal(b.status, 200, JSON.stringify(b.data));
  assert.equal((await call(`/prevention-events/${c.data.id}`, { token: tok.operatore, method: "PATCH", body: { status: "cancelled" } })).status, 200);
  const mine = (await call("/me/appointments", { token: tok.luca })).data.items as { id: string; status: string }[];
  assert.equal(mine.find((a) => a.id === b.data.appointment.id)?.status, "cancelled");
  const rest = (await call(`/prevention-events/${c.data.id}/slots?day=${day}`, { token: tok.operatore })).data.items;
  assert.equal(rest.length, 0, "nessun posto libero resta su un evento annullato");
});

// ───────────── Eventi più generici ─────────────
test("generico: un evento online si pubblica senza posizione e mostra il collegamento", async (t) => {
  if (!up) return t.skip("server non attivo");
  const c = await call("/prevention-events", {
    token: tok.associazione,
    body: incontro({ topic: "salute_mentale", kind: "online", lat: null, lng: null, placeName: null, address: null, onlineUrl: "https://incontri.example.org/benessere" }),
  });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const p = await call(`/prevention-events/${c.data.id}`, { token: tok.associazione, method: "PATCH", body: { status: "published" } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  const list = PreventionEventList.parse((await call("/prevention-events?topic=salute_mentale", { token: tok.luca })).data);
  const ev = list.items.find((e) => e.id === c.data.id);
  assert.ok(ev, "l'evento online compare");
  assert.equal(ev!.place.onlineUrl, "https://incontri.example.org/benessere");
  assert.equal(ev!.place.lat, null);
});

test("generico: i posti si prenotano anche per temi diversi dallo screening", async (t) => {
  if (!up) return t.skip("server non attivo");
  const op = PreventionEventList.parse((await call("/prevention-events?all=1", { token: tok.operatore })).data);
  const siteId = op.items.find((e) => e.place.siteId)!.place.siteId;
  const c = await call("/prevention-events", {
    token: tok.operatore,
    body: { title: `Vaccinazione antinfluenzale ${Date.now()}`, description: "Open day vaccinale.", topic: "vaccinazioni", kind: "vaccinazione", participation: "posto", startsAt: tra(11, 8), endsAt: tra(11, 13), siteId },
  });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(tra(11, 9)));
  assert.equal((await call(`/prevention-events/${c.data.id}/slots/generate`, { token: tok.operatore, body: { days: [day], from: "09:00", to: "10:00", durationMin: 15 } })).data.created, 4);
  await call(`/prevention-events/${c.data.id}`, { token: tok.operatore, method: "PATCH", body: { status: "published" } });
  const slots = (await call(`/prevention-events/${c.data.id}/slots?day=${day}`, { token: tok.luca })).data.items as { slotId: string; startsAt: string }[];
  const b = await call(`/me/prevention-events/${c.data.id}/book`, { token: tok.luca, body: { slotId: slots[0].slotId, confirm: true } });
  assert.equal(b.status, 200, JSON.stringify(b.data));
  assert.equal(b.data.appointment.startsAt, slots[0].startsAt);
  assert.match(b.data.appointment.title, /Vaccinazioni/);
});

test("database: le transazioni lasciate a metà si chiudono da sole", async (t) => {
  if (!up) return t.skip("server non attivo");
  const admin = (await call("/auth/demo", { body: { account: "admin" } })).data.accessToken;
  const r = (await call("/admin/security-check", { token: admin })).data;
  const c = r.checks.find((x: { name: string }) => x.name === "Le transazioni rimaste aperte vengono chiuse");
  assert.ok(c, "controllo mancante");
  assert.ok(c.ok, c.detail);
});
