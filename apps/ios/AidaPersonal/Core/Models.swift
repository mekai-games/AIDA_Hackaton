import Foundation

// Modelli condivisi con le API di Aida (contratti JSON camelCase di /api/v1).
// Le date arrivano come stringhe ISO 8601 (con millisecondi): restano String e si convertono con `AidaDate`.

// MARK: - Autenticazione

struct Tokens: Codable, Sendable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
    let user: SessionUser
}

struct SessionUser: Codable, Sendable, Hashable {
    let id: String
    let email: String
    let role: String
    let displayName: String
    let citizenId: String?
}

struct DemoAccount: Codable, Identifiable, Hashable {
    let key: String
    let name: String
    let label: String
    let role: String
    var id: String { key }
}

struct DemoAccountsResponse: Codable {
    let enabled: Bool
    let notice: String
    let accounts: [DemoAccount]
}

// MARK: - Me

struct MeResponse: Codable {
    struct User: Codable { let id: String; let email: String; let role: String; let displayName: String }
    let user: User
    let citizenId: String?
    let subjects: [SubjectRef]
    let notices: [String]?
}

struct SubjectRef: Codable, Identifiable, Hashable {
    let citizenId: String
    let name: String
    let relation: String
    let isSelf: Bool
    let scopes: [String]
    var id: String { citizenId }
    var firstName: String { name.components(separatedBy: " ").first ?? name }
    func can(_ scope: String) -> Bool { isSelf || scopes.contains(scope) }
}

// MARK: - Appuntamenti

struct Site: Codable, Hashable {
    let id: String
    let name: String
    let address: String
    let phone: String?
    let hours: String?
    let lat: Double?
    let lng: Double?
}

struct Appointment: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let kind: String
    let status: String
    let statusLabel: String
    let startsAt: String
    let endsAt: String
    let durationMin: Int
    let dateLabel: String
    let timeLabel: String
    let programLabel: String?
    let site: Site
    let organization: String
    let adminNotes: String?
    let reminderEnabled: Bool
    let rescheduledFrom: String?
    let confirmedVia: String?
    let canConfirm: Bool
    let canReschedule: Bool
    let canCancel: Bool

    var start: Date { AidaDate.parse(startsAt) ?? .now }
    var end: Date { AidaDate.parse(endsAt) ?? start.addingTimeInterval(TimeInterval(durationMin * 60)) }
    var isConfirmed: Bool { status == "confirmed" || status == "rescheduled" }
}

struct AppointmentEnvelope: Codable { let appointment: Appointment }
struct ItemsEnvelope<T: Codable>: Codable { let items: [T] }

struct ReminderResponse: Codable {
    let appointment: Appointment
    let label: String?
    let remindAt: String?
}

struct SlotOption: Codable, Identifiable, Hashable {
    let slotId: String
    let siteId: String
    let siteName: String
    let siteAddress: String
    let startsAt: String
    let travelMinutes: Int
    let label: String
    let saturday: Bool
    var id: String { slotId }
    var start: Date { AidaDate.parse(startsAt) ?? .now }
}

// MARK: - Oggi

struct TodayResponse: Codable {
    struct Subject: Codable { let citizenId: String; let name: String; let isSelf: Bool }
    struct TaskItem: Codable, Identifiable, Hashable {
        let id: String
        let kind: String
        let title: String
        let detail: String
        let appointmentId: String?
        let actionLabel: String
    }
    struct PathwaySummary: Codable, Identifiable, Hashable {
        let id: String
        let title: String
        let program: String
        let completedSteps: Int
        let totalSteps: Int
        let currentStepTitle: String?
        let status: String
    }
    struct Update: Codable, Identifiable, Hashable {
        let id: String
        let kind: String
        let title: String
        let body: String
        let createdAt: String
        let read: Bool
    }
    struct AssociationSummary: Codable, Hashable {
        struct Post: Codable, Hashable { let title: String; let body: String; let publishedAt: String }
        struct Activity: Codable, Hashable { let id: String; let title: String; let startsAt: String; let dateLabel: String; let location: String; let kind: String }
        let id: String
        let name: String
        let latestPost: Post?
        let nextActivity: Activity?
    }

    let greeting: String
    let dateLabel: String
    let subject: Subject
    let nextAppointment: Appointment?
    let tasks: [TaskItem]
    let pathways: [PathwaySummary]
    let updates: [Update]
    let association: AssociationSummary?
    let newDocuments: [DocumentMeta]
    let suggestions: [String]
}

// MARK: - Percorso

struct StepAction: Codable, Hashable { let kind: String; let label: String }

struct PathwayStep: Codable, Identifiable, Hashable {
    let id: String
    let position: Int
    let kind: String
    let title: String
    let description: String?
    let occursAt: String?
    let dateLabel: String?
    let status: String
    let responsible: String?
    let adminInfo: String?
    let appointment: Appointment?
    let document: DocumentMeta?
    let actions: [StepAction]
}

struct Pathway: Codable, Identifiable, Hashable {
    struct Progress: Codable, Hashable { let completed: Int; let total: Int; let note: String? }
    let id: String
    let title: String
    let program: String
    let description: String?
    let assignedBy: String
    let status: String
    let progress: Progress
    let currentStepTitle: String?
    let steps: [PathwayStep]
}

// MARK: - Documenti

struct DocumentMeta: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let kind: String
    let kindLabel: String
    let isClinical: Bool
    let issuer: String
    let sharedBy: String
    let sharedAt: String
    let sharedAtLabel: String?
    let pathwayTitle: String?
    let synthetic: Bool
    let notice: String?
}

struct DocumentDetail: Codable, Hashable {
    let id: String
    let title: String
    let kind: String
    let kindLabel: String
    let isClinical: Bool
    let issuer: String
    let sharedBy: String
    let sharedAt: String
    let sharedAtLabel: String?
    let pathwayTitle: String?
    let synthetic: Bool
    let notice: String?
    let body: String
}

struct DocumentEnvelope: Codable { let document: DocumentDetail }

// MARK: - Associazione

struct ScopeOption: Codable, Identifiable, Hashable {
    let key: String
    let label: String
    let description: String?
    var id: String { key }
}

struct AssociationService: Codable, Identifiable, Hashable {
    let key: String
    let title: String
    let description: String
    var id: String { key }
}

struct AssociationPost: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let body: String
    let publishedAt: String
}

struct OfficialResource: Codable, Hashable { let title: String; let url: String }

struct AssociationProfile: Codable, Hashable {
    struct Referent: Codable, Hashable { let name: String?; let role: String? }
    let id: String
    let name: String
    let description: String?
    let referent: Referent?
    let phone: String?
    let email: String?
    let address: String?
    let hours: String?
    let services: [AssociationService]?
    let events: [PreventionEvent]?
    let posts: [AssociationPost]?
    let officialResources: [OfficialResource]?
}

struct SupportRequest: Codable, Identifiable, Hashable {
    let id: String
    let kind: String
    let kindLabel: String
    let message: String
    let status: String
    let statusLabel: String
    let createdAt: String
    let response: String?
    let assignedTo: String?
    let appointmentId: String?
}

struct Membership: Codable, Hashable {
    let associationId: String
    let status: String
    let sharedScopes: [String]
    let linkedAt: String
}

struct DirectoryEntry: Codable, Identifiable, Hashable { let id: String; let name: String; let description: String }

struct AssociationViewResponse: Codable {
    let membership: Membership?
    let association: AssociationProfile?
    let requests: [SupportRequest]
    let availableScopes: [ScopeOption]
    let directory: [DirectoryEntry]
    let canRequestSupport: Bool
    /// Campagne attive di tutte le associazioni del territorio, anche senza collegamento.
    let campaigns: [AssociationCampaign]?

    var isLinked: Bool { membership?.status == "active" }
}

struct AssociationCampaign: Codable, Identifiable, Hashable {
    struct Ente: Codable, Hashable {
        let id: String
        let name: String
        let phone: String?
        let address: String?
        let referent: String?
    }
    let id: String
    let title: String
    let summary: String
    let body: String
    let howToJoin: String
    let area: String
    let startsOn: String
    let endsOn: String
    let periodLabel: String
    let association: Ente
    let isLinked: Bool
}

struct SupportCreated: Codable {
    struct Request: Codable { let id: String; let associationName: String? }
    let request: Request
}

// MARK: - Profilo

struct ProfileResponse: Codable {
    struct Personal: Codable {
        let firstName: String?
        let lastName: String?
        let birthYear: Int?
        let district: String?
        let mobile: String?
        let landline: String?
        let gp: String?
        let pharmacy: String?
        let email: String?
    }
    struct Preferences: Codable, Hashable {
        var preferredChannel: String?
        var preferredTimeBand: String?
        var contactPreference: String
        var communicationNeeds: [String]
        var simplifiedCommunication: Bool
        var language: String
        var doNotContact: Bool
    }
    struct Delegate: Codable, Identifiable, Hashable {
        let id: String
        let name: String
        let phone: String?
        let relation: String?
        let scopes: [String]
        let status: String
        let createdVia: String
        let createdAt: String
    }
    struct Assisting: Codable, Identifiable, Hashable {
        let delegationId: String
        let citizenId: String
        let name: String
        let relation: String?
        let scopes: [String]
        var id: String { delegationId }
    }
    struct Consent: Codable, Identifiable, Hashable {
        let id: String
        let kind: String
        let label: String?
        let scopes: [String]
        let method: String
        let grantedAt: String
        let revokedAt: String?
        let evidence: String?
    }
    struct MembershipItem: Codable, Identifiable, Hashable {
        let associationId: String
        let name: String
        let status: String
        let sharedScopes: [String]
        var id: String { associationId }
    }
    struct Assistance: Codable { let phone: String; let hours: String; let emergency: String; let note: String }

    let personal: Personal
    let preferences: Preferences
    let delegates: [Delegate]
    let assisting: [Assisting]
    let consents: [Consent]
    let memberships: [MembershipItem]
    let delegateScopes: [ScopeOption]
    let assistance: Assistance
    let demoNotice: String?
}

// MARK: - Notifiche e sincronizzazione

struct NotificationItem: Codable, Identifiable, Hashable {
    let id: String
    let kind: String
    let title: String
    let body: String
    let lockScreenText: String?
    let createdAt: String
    let read: Bool?
    let citizenId: String?
}

struct NotificationsResponse: Codable {
    let unread: Int
    let items: [NotificationItem]
}

struct SyncResponse: Codable {
    let serverTime: String
    let dataVersion: String
    let notifications: [NotificationItem]
}

struct OkResponse: Codable { let ok: Bool? }

// MARK: - Assistente

struct AssistantReply: Codable {
    let conversationId: String?
    let engine: String?
    let message: AssistantMessage
}

struct AssistantActionReply: Codable { let message: AssistantMessage }

struct AssistantMessage: Codable, Identifiable, Hashable {
    let id: String
    let role: String
    let createdAt: String?
    let blocks: [AssistantBlock]
}

struct AssistantAssociation: Codable, Hashable {
    struct Referent: Codable, Hashable { let name: String?; let role: String? }
    let id: String?
    let name: String
    let phone: String?
    let email: String?
    let hours: String?
    let address: String?
    let referent: Referent?
}

struct DirectionsSite: Codable, Hashable { let name: String; let address: String; let lat: Double?; let lng: Double? }

struct SupportSummary: Codable, Hashable {
    let id: String
    let kind: String?
    let kindLabel: String?
    let status: String?
    let statusLabel: String?
    let associationName: String?
}

/// Blocchi strutturati delle risposte di Aida. I tipi sconosciuti vengono ignorati (decodifica tollerante).
enum AssistantBlock: Codable, Hashable {
    case text(String)
    case appointment(Appointment)
    case slots(appointmentId: String, slots: [SlotOption])
    case confirm(actionId: String, title: String, summary: String, confirmLabel: String, cancelLabel: String)
    case association(AssistantAssociation)
    case documents([DocumentMeta])
    case directions(DirectionsSite)
    case safety(level: String, text: String, callNumber: String?)
    case done(String)
    case support(SupportSummary)
    case suggestions([String])
    case events([PreventionEvent])
    case unknown(String)

    private enum K: String, CodingKey {
        case type, text, appointment, appointmentId, slots, actionId, title, summary, confirmLabel, cancelLabel
        case association, items, site, level, callNumber, request
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        let type = (try? c.decode(String.self, forKey: .type)) ?? "unknown"
        func s(_ k: K) -> String? { try? c.decodeIfPresent(String.self, forKey: k) }
        switch type {
        case "text":
            self = .text(s(.text) ?? "")
        case "appointment":
            if let a = try? c.decode(Appointment.self, forKey: .appointment) { self = .appointment(a) } else { self = .unknown(type) }
        case "slots":
            let slots = (try? c.decode([SlotOption].self, forKey: .slots)) ?? []
            self = .slots(appointmentId: s(.appointmentId) ?? "", slots: slots)
        case "confirm":
            self = .confirm(actionId: s(.actionId) ?? "", title: s(.title) ?? "Confermi?", summary: s(.summary) ?? "", confirmLabel: s(.confirmLabel) ?? "Conferma", cancelLabel: s(.cancelLabel) ?? "Annulla")
        case "association":
            if let a = try? c.decode(AssistantAssociation.self, forKey: .association) { self = .association(a) } else { self = .unknown(type) }
        case "documents":
            self = .documents((try? c.decode([DocumentMeta].self, forKey: .items)) ?? [])
        case "directions":
            if let site = try? c.decode(DirectionsSite.self, forKey: .site) { self = .directions(site) } else { self = .unknown(type) }
        case "safety":
            self = .safety(level: s(.level) ?? "clinical", text: s(.text) ?? "", callNumber: s(.callNumber))
        case "done":
            self = .done(s(.text) ?? "Fatto.")
        case "support":
            if let r = try? c.decode(SupportSummary.self, forKey: .request) { self = .support(r) } else { self = .unknown(type) }
        case "suggestions":
            self = .suggestions((try? c.decode([String].self, forKey: .items)) ?? [])
        case "events":
            self = .events((try? c.decode([PreventionEvent].self, forKey: .items)) ?? [])
        default:
            self = .unknown(type)
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: K.self)
        switch self {
        case .text(let t): try c.encode("text", forKey: .type); try c.encode(t, forKey: .text)
        case .done(let t): try c.encode("done", forKey: .type); try c.encode(t, forKey: .text)
        default: try c.encode("unknown", forKey: .type)
        }
    }
}

// MARK: - Date

enum AidaDate {
    nonisolated(unsafe) private static let withFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    nonisolated(unsafe) private static let plain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    static func parse(_ s: String?) -> Date? {
        guard let s else { return nil }
        return withFraction.date(from: s) ?? plain.date(from: s)
    }

    static func iso(_ d: Date) -> String { withFraction.string(from: d) }

    static func relative(_ s: String) -> String {
        guard let d = parse(s) else { return "" }
        if abs(d.timeIntervalSinceNow) < 60 { return "adesso" }
        let f = RelativeDateTimeFormatter()
        f.locale = Locale(identifier: "it_IT")
        f.unitsStyle = .full
        return f.localizedString(for: d, relativeTo: .now)
    }

    static func long(_ s: String?) -> String {
        guard let d = parse(s) else { return "" }
        return d.formatted(.dateTime.weekday(.wide).day().month(.wide).locale(Locale(identifier: "it_IT")))
    }

    static func time(_ s: String?) -> String {
        guard let d = parse(s) else { return "" }
        return d.formatted(.dateTime.hour().minute().locale(Locale(identifier: "it_IT")))
    }

    static func dayNumber(_ d: Date) -> String { d.formatted(.dateTime.day().locale(Locale(identifier: "it_IT"))) }
    static func monthShort(_ d: Date) -> String { d.formatted(.dateTime.month(.abbreviated).locale(Locale(identifier: "it_IT"))).uppercased() }
    static func weekdayShort(_ d: Date) -> String { d.formatted(.dateTime.weekday(.abbreviated).locale(Locale(identifier: "it_IT"))).capitalized }
}

extension String {
    /// Maiuscola solo sulla prima lettera ("mercoledì 9 dicembre" → "Mercoledì 9 dicembre").
    var capFirst: String { prefix(1).uppercased() + dropFirst() }
}

// MARK: - Eventi di prevenzione
// Un evento è ciò che si offre (data, luogo, posti), da qualunque organizzatore: ASL, associazioni, altri enti.

struct PreventionEvent: Codable, Identifiable, Hashable {
    struct Organizer: Codable, Hashable { let id: String; let name: String; let kind: String; let associationId: String? }
    struct Place: Codable, Hashable { let name: String; let address: String?; let lat: Double?; let lng: Double?; let siteId: String?; let onlineUrl: String? }
    struct Availability: Codable, Hashable { let available: Bool; let freeSlots: Int?; let registered: Int?; let capacity: Int?; let label: String }
    struct Mine: Codable, Hashable { let registered: Bool; let appointmentId: String? }
    let id: String
    let title: String
    let description: String
    let audience: String?
    let topic: String
    let topicLabel: String
    let kind: String
    let kindLabel: String
    /// "posto" (si prenota un orario), "iscrizione" (si conferma la partecipazione), "libero" (ci si presenta).
    let participation: String
    let status: String
    let startsAt: String
    let endsAt: String
    let dateLabel: String
    let organizer: Organizer
    let campaignId: String?
    let place: Place
    let availability: Availability
    let me: Mine
}

struct PreventionEventTopic: Codable, Hashable, Identifiable { let key: String; let label: String; let count: Int; var id: String { key } }

struct PreventionEventList: Codable { let items: [PreventionEvent]; let topics: [PreventionEventTopic] }

struct EventSlotDay: Codable, Hashable, Identifiable { let day: String; let label: String; let free: Int; var id: String { day } }

struct PreventionEventDetail: Codable {
    let days: [EventSlotDay]
    let event: PreventionEvent
    init(from decoder: Decoder) throws {
        event = try PreventionEvent(from: decoder)
        let c = try decoder.container(keyedBy: K.self)
        days = (try? c.decode([EventSlotDay].self, forKey: .days)) ?? []
    }
    func encode(to encoder: Encoder) throws { try event.encode(to: encoder) }
    private enum K: String, CodingKey { case days }
}

struct EventSlot: Codable, Hashable, Identifiable { let slotId: String; let startsAt: String; let label: String; var id: String { slotId } }
struct EventSlotList: Codable { let items: [EventSlot] }
struct BookingResponse: Codable { let appointment: Appointment; let moved: Bool }
struct RegistrationResponse: Codable { let eventId: String; let registered: Bool }
