/**
 * Aida · contratti API condivisi (v1).
 * Fonte di verità delle forme JSON usate da Control Center (web), Aida Personal (iOS, modelli Codable
 * in apps/ios/AidaPersonal/Core/Models) e test di contratto. Tutte le chiavi sono camelCase.
 * Base URL: /api/v1 · Autenticazione: Authorization: Bearer <accessToken> (app) o cookie httpOnly (web).
 * Errori: { error: { code, message, details } } con status HTTP coerente (400/401/403/404/409/500).
 */
import { z } from "zod";

export const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().nullable() }) });

// ───────────── Autenticazione ─────────────
export const Role = z.enum(["citizen", "institutional_operator", "association_operator", "authorized_delegate", "administrator", "ai_service"]);
export const SessionUser = z.object({
  id: z.string().uuid(),
  email: z.string(),
  role: Role,
  displayName: z.string(),
  organizationId: z.string().uuid().nullable(),
  citizenId: z.string().uuid().nullable(),
  associationId: z.string().uuid().nullable(),
});
export const Tokens = z.object({ accessToken: z.string(), refreshToken: z.string(), expiresIn: z.number(), user: SessionUser });

// ───────────── Spazio personale ─────────────
export const Site = z.object({ id: z.string(), name: z.string(), address: z.string(), phone: z.string().nullable(), hours: z.string().nullable(), lat: z.number().nullable(), lng: z.number().nullable() });
export const AppointmentStatus = z.enum(["pending", "confirmed", "rescheduled", "cancelled", "completed"]);
export const Appointment = z.object({
  id: z.string().uuid(),
  title: z.string(),
  kind: z.string(),
  status: AppointmentStatus,
  statusLabel: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  durationMin: z.number(),
  dateLabel: z.string(),
  timeLabel: z.string(),
  programLabel: z.string(),
  site: Site,
  organization: z.string(),
  adminNotes: z.string().nullable(),
  reminderEnabled: z.boolean(),
  rescheduledFrom: z.string().nullable(),
  confirmedVia: z.string().nullable(),
  canConfirm: z.boolean(),
  canReschedule: z.boolean(),
  canCancel: z.boolean(),
});
export const SlotOption = z.object({ slotId: z.string().uuid(), siteId: z.string(), siteName: z.string(), siteAddress: z.string(), startsAt: z.string(), travelMinutes: z.number(), label: z.string(), saturday: z.boolean() });
export const DocumentMeta = z.object({ id: z.string(), title: z.string(), kind: z.string(), kindLabel: z.string(), isClinical: z.boolean(), issuer: z.string(), sharedBy: z.string(), sharedAt: z.string(), sharedAtLabel: z.string(), pathwayTitle: z.string().nullable(), synthetic: z.boolean(), notice: z.string() });
export const PathwayStep = z.object({
  id: z.string(),
  position: z.number(),
  kind: z.enum(["invito", "contatto", "appuntamento", "visita", "documento", "controllo", "supporto"]),
  title: z.string(),
  description: z.string().nullable(),
  occursAt: z.string().nullable(),
  dateLabel: z.string().nullable(),
  status: z.enum(["done", "current", "upcoming", "cancelled"]),
  responsible: z.string().nullable(),
  adminInfo: z.string().nullable(),
  appointment: Appointment.nullable(),
  document: DocumentMeta.nullable(),
  actions: z.array(z.object({ kind: z.string(), label: z.string() })),
});
export const Pathway = z.object({
  id: z.string(),
  title: z.string(),
  program: z.string(),
  description: z.string().nullable(),
  assignedBy: z.string(),
  status: z.string(),
  progress: z.object({ completed: z.number(), total: z.number(), note: z.string() }),
  currentStepTitle: z.string().nullable(),
  steps: z.array(PathwayStep),
});
export const Today = z.object({
  greeting: z.string(),
  dateLabel: z.string(),
  subject: z.object({ citizenId: z.string(), name: z.string(), isSelf: z.boolean() }),
  nextAppointment: Appointment.nullable(),
  tasks: z.array(z.object({ id: z.string(), kind: z.string(), title: z.string(), detail: z.string(), appointmentId: z.string().optional(), actionLabel: z.string() })),
  pathways: z.array(z.object({ id: z.string(), title: z.string(), program: z.string(), completedSteps: z.number(), totalSteps: z.number(), currentStepTitle: z.string().nullable(), status: z.string() })),
  updates: z.array(z.object({ id: z.string(), kind: z.string(), title: z.string(), body: z.string(), createdAt: z.string(), read: z.boolean() })),
  association: z.object({ id: z.string(), name: z.string(), latestPost: z.unknown().nullable(), nextActivity: z.unknown().nullable() }).nullable(),
  newDocuments: z.array(DocumentMeta),
  suggestions: z.array(z.string()),
});
export const Subject = z.object({ citizenId: z.string(), name: z.string(), relation: z.string(), isSelf: z.boolean(), scopes: z.array(z.string()) });
export const Me = z.object({ user: z.object({ id: z.string(), email: z.string(), role: Role, displayName: z.string() }), citizenId: z.string().nullable(), subjects: z.array(Subject), demo: z.boolean(), notices: z.array(z.string()) });
export const SyncResponse = z.object({ serverTime: z.string(), dataVersion: z.string(), notifications: z.array(z.object({ id: z.string(), kind: z.string(), title: z.string(), body: z.string(), lockScreenText: z.string(), createdAt: z.string(), citizenId: z.string().nullable() })) });

// ───────────── Eventi di prevenzione ─────────────
// Un evento è ciò che si offre (data, luogo, posti); la campagna è come lo si comunica.
export const Topic = z.enum(["mammografia", "cervicale", "colon", "vaccinazioni", "cuore", "diabete", "pelle", "vista_udito", "bocca", "salute_mentale", "stili_di_vita", "generale", "altro"]);
export const EventKind = z.enum(["esame", "vaccinazione", "informativa", "incontro", "laboratorio", "attivita_fisica", "online", "accompagnamento", "sportello", "altro"]);
export const Participation = z.enum(["posto", "iscrizione", "libero"]);
export const EventStatus = z.enum(["draft", "published", "cancelled"]);
export const PreventionEvent = z.object({
  id: z.string().uuid(),
  title: z.string(),
  description: z.string(),
  audience: z.string().nullable(),
  topic: Topic,
  topicLabel: z.string(),
  kind: EventKind,
  kindLabel: z.string(),
  participation: Participation,
  status: EventStatus,
  startsAt: z.string(),
  endsAt: z.string(),
  dateLabel: z.string(),
  organizer: z.object({ id: z.string().uuid(), name: z.string(), kind: z.enum(["asl", "association", "platform"]), associationId: z.string().uuid().nullable() }),
  campaignId: z.string().uuid().nullable(),
  place: z.object({ name: z.string(), address: z.string().nullable(), lat: z.number().nullable(), lng: z.number().nullable(), siteId: z.string().uuid().nullable(), onlineUrl: z.string().nullable() }),
  availability: z.object({ available: z.boolean(), freeSlots: z.number().int().nullable(), registered: z.number().int().nullable(), capacity: z.number().int().nullable(), label: z.string() }),
  me: z.object({ registered: z.boolean(), appointmentId: z.string().uuid().nullable() }),
});
export const PreventionEventList = z.object({
  items: z.array(PreventionEvent),
  topics: z.array(z.object({ key: Topic, label: z.string(), count: z.number().int() })),
  // Solo per il Control Center (?all=1): sedi dell'ente, per creare eventi con posti.
  sites: z.array(z.object({ id: z.string().uuid(), name: z.string(), address: z.string(), lat: z.number().nullable(), lng: z.number().nullable() })).optional(),
  // Solo per il Control Center: l'ente per cui agisce chi chiama (i suoi eventi sono modificabili).
  myOrganizationId: z.string().uuid().nullable().optional(),
});
export const EventSlotDay = z.object({ day: z.string(), label: z.string(), free: z.number().int() });
export const PreventionEventDetail = PreventionEvent.extend({ days: z.array(EventSlotDay) });
export const EventSlot = z.object({ slotId: z.string().uuid(), startsAt: z.string(), label: z.string() });
export const EventInput = z.object({
  title: z.string().min(3).max(140),
  description: z.string().max(2000).default(""),
  audience: z.string().max(300).nullable().optional(),
  topic: Topic,
  kind: EventKind,
  participation: Participation,
  startsAt: z.string(),
  endsAt: z.string(),
  siteId: z.string().uuid().nullable().optional(),
  placeName: z.string().max(200).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
  campaignId: z.string().uuid().nullable().optional(),
  onlineUrl: z.string().url().regex(/^https?:\/\//).max(500).nullable().optional(),
});
/** Modifica parziale: nessun valore predefinito, così un cambio di stato non tocca gli altri campi. */
export const EventPatch = EventInput.extend({ description: z.string().max(2000).optional() }).partial().extend({ status: EventStatus.optional() });

// ───────────── Assistente (Care Navigator) ─────────────
export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("appointment"), appointment: Appointment }),
  z.object({ type: z.literal("slots"), appointmentId: z.string(), slots: z.array(SlotOption) }),
  z.object({ type: z.literal("confirm"), actionId: z.string(), title: z.string(), summary: z.string(), confirmLabel: z.string(), cancelLabel: z.string() }),
  z.object({ type: z.literal("association"), association: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal("documents"), items: z.array(DocumentMeta) }),
  z.object({ type: z.literal("directions"), site: z.object({ name: z.string(), address: z.string(), lat: z.number().nullable(), lng: z.number().nullable() }) }),
  z.object({ type: z.literal("safety"), level: z.enum(["clinical", "emergency", "medication"]), text: z.string(), callNumber: z.string().optional() }),
  z.object({ type: z.literal("done"), text: z.string() }),
  z.object({ type: z.literal("support"), request: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal("suggestions"), items: z.array(z.string()) }),
  z.object({ type: z.literal("events"), items: z.array(PreventionEvent) }),
]);
export const AssistantReply = z.object({
  conversationId: z.string(),
  engine: z.enum(["claude", "regole", "guardian"]),
  message: z.object({ id: z.string(), role: z.literal("assistant"), createdAt: z.string(), blocks: z.array(Block) }),
});

// ───────────── Control Center ─────────────
export const TranscriptTurn = z.object({ speaker: z.enum(["aida", "persona", "sistema"]), text: z.string(), at: z.string(), functions: z.array(z.string()).optional(), guardian: z.string().optional(), engine: z.string().optional() });
export const CallState = z.object({
  callId: z.string(),
  invitationId: z.string(),
  citizenId: z.string(),
  citizenName: z.string(),
  phoneMasked: z.string(),
  phoneType: z.enum(["fisso", "cellulare"]),
  state: z.string(),
  mode: z.string(),
  engine: z.string(),
  engineNote: z.string().nullable(),
  simulated: z.literal(true),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  durationS: z.number(),
  transcript: z.array(TranscriptTurn),
  functions: z.array(z.object({ name: z.string(), ok: z.boolean(), message: z.string(), agents: z.array(z.string()), at: z.string() }).passthrough()),
  appointment: z.object({ id: z.string(), label: z.string(), status: z.string(), startsAt: z.string(), siteName: z.string() }).nullable(),
  outcome: z.string().nullable(),
});
export const SystemEvent = z.object({
  id: z.number(),
  type: z.string(),
  summary: z.string(),
  agents: z.array(z.string()),
  origin: z.enum(["real", "synthetic", "simulated"]),
  actorKind: z.string(),
  citizenId: z.string().nullable(),
  invitationId: z.string().nullable(),
  correlationId: z.string().nullable(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

export type TAppointment = z.infer<typeof Appointment>;
export type TToday = z.infer<typeof Today>;
export type TBlock = z.infer<typeof Block>;
export type TCallState = z.infer<typeof CallState>;
export type TSystemEvent = z.infer<typeof SystemEvent>;

/** Elenco delle route v1 (documentazione completa in docs/API.md). */
export const ROUTES = {
  auth: ["POST /auth/login", "POST /auth/demo", "POST /auth/refresh", "POST /auth/logout", "GET /auth/demo-accounts", "POST|DELETE /auth/session"],
  personal: [
    "GET /me", "GET /me/today", "GET /me/pathways", "GET /me/appointments", "GET /me/appointments/{id}", "POST /me/appointments/{id}/confirm",
    "GET /me/appointments/{id}/alternatives", "POST /me/appointments/{id}/reschedule", "POST /me/appointments/{id}/reminder", "GET /me/appointments/{id}/calendar",
    "GET /me/documents", "GET /me/documents/{id}", "GET /me/association", "POST /me/association/link", "POST /me/association/unlink",
    "GET|POST /me/support-requests", "POST /me/prevention-events/{id}/book", "POST|DELETE /me/prevention-events/{id}/register", "GET /me/profile", "PATCH /me/preferences", "GET|POST /me/delegates", "DELETE /me/delegates/{id}",
    "POST /me/consents/{id}/revoke", "GET /me/notifications", "POST /me/notifications/{id}/read", "POST /me/notifications/read-all", "GET /me/sync",
    "POST /assistant/messages", "POST /assistant/actions/{id}",
    "GET /prevention-events?topic=", "GET /prevention-events/{id}", "GET /prevention-events/{id}/slots?day=",
  ],
  control: [
    "GET /control/overview", "GET|POST /campaigns", "GET|PATCH /campaigns/{id}", "POST /campaigns/{id}/import", "GET /invitations", "POST /invitations/{id}/call", "POST /invitations/{id}/sms",
    "GET /citizens/{id}", "POST /facts/{id}", "GET /calls/script", "GET /calls/{id}", "POST /calls/{id}/turn", "POST /calls/{id}/end", "GET /appointments", "PATCH /appointments/{id}",
    "GET /associations/dashboard", "PATCH /support-requests/{id}", "GET /agents", "GET /events", "GET /events/stream (SSE)", "GET /interventions", "POST /interventions/{id}",
    "GET /intelligence", "POST /intelligence/analyze", "POST /intelligence/proposals/{id}", "POST /simulation", "GET /outbox", "POST /admin/reset",
  ],
  public: ["GET|POST /public/links/{code}", "GET /integration/alerts", "GET /health"],
} as const;
