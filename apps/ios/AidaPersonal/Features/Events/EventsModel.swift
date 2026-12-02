import SwiftUI

/// Eventi di prevenzione: elenco filtrato per tema, prenotazione di un orario e iscrizione.
@MainActor
@Observable
final class EventsModel {
    enum Mode: String { case map, list }

    var list: PreventionEventList?
    var error: String?
    var toast: String?
    /// Tema scelto, ricordato tra un'apertura e l'altra.
    var topic: String? { didSet { UserDefaults.standard.set(topic, forKey: "eventsTopic") } }
    var mode: Mode { didSet { UserDefaults.standard.set(mode.rawValue, forKey: "eventsMode") } }

    init() {
        topic = UserDefaults.standard.string(forKey: "eventsTopic")
        mode = Mode(rawValue: UserDefaults.standard.string(forKey: "eventsMode") ?? "") ?? .map
    }

    var items: [PreventionEvent] {
        guard let all = list?.items else { return [] }
        guard let topic else { return all }
        return all.filter { $0.topic == topic }
    }

    func reload(subject: String?) async {
        do {
            let r: PreventionEventList = try await APIClient.shared.get("/prevention-events", subject: subject)
            withAnimation(AidaMotion.morbida) { list = r }
            if let t = topic, !r.topics.contains(where: { $0.key == t }) { topic = nil }
            error = nil
        } catch {
            if list == nil { self.error = (error as? LocalizedError)?.errorDescription ?? "Non riesco a caricare gli eventi." }
        }
    }

    static func detail(_ id: String, subject: String?) async throws -> PreventionEventDetail {
        try await APIClient.shared.get("/prevention-events/\(id)", subject: subject)
    }

    static func slots(_ id: String, day: String, subject: String?) async throws -> [EventSlot] {
        let r: EventSlotList = try await APIClient.shared.get("/prevention-events/\(id)/slots", query: ["day": day], subject: subject)
        return r.items
    }

    static func book(_ id: String, slotId: String, subject: String?) async throws -> BookingResponse {
        struct B: Encodable { let slotId: String; let confirm = true }
        return try await APIClient.shared.post("/me/prevention-events/\(id)/book", body: B(slotId: slotId), subject: subject)
    }

    static func register(_ id: String, shareContact: Bool, subject: String?) async throws {
        struct B: Encodable { let shareContact: Bool }
        let _: RegistrationResponse = try await APIClient.shared.post("/me/prevention-events/\(id)/register", body: B(shareContact: shareContact), subject: subject)
    }

    static func unregister(_ id: String, subject: String?) async throws {
        let _: RegistrationResponse = try await APIClient.shared.delete("/me/prevention-events/\(id)/register", subject: subject)
    }
}

extension PreventionEvent {
    /// Simbolo per tema: riconoscibile a colpo d'occhio sulla mappa e nell'elenco.
    var symbol: String {
        switch topic {
        case "mammografia", "cervicale": return "stethoscope"
        case "colon": return "cross.case"
        case "vaccinazioni": return "syringe"
        case "cuore": return "heart"
        case "stili_di_vita": return "figure.walk"
        case "diabete": return "drop"
        case "pelle": return "sun.max"
        case "vista_udito": return "eye"
        case "bocca": return "mouth"
        case "salute_mentale": return "brain.head.profile"
        default: return kind == "accompagnamento" ? "figure.2" : kind == "sportello" ? "person.crop.circle.badge.questionmark" : "person.3"
        }
    }

    var coordinate: (lat: Double, lng: Double)? {
        guard let lat = place.lat, let lng = place.lng else { return nil }
        return (lat, lng)
    }

    /// "Sab 12 dic · 9:00" per gli eventi di un giorno; per i periodi lunghi l'etichetta del server ("Fino a …").
    var whenShort: String {
        guard let s = AidaDate.parse(startsAt), let e = AidaDate.parse(endsAt), e.timeIntervalSince(s) < 86_400 else { return dateLabel.capFirst }
        let giorno = "\(AidaDate.weekdayShort(s)) \(AidaDate.dayNumber(s)) \(AidaDate.monthShort(s).lowercased())".replacingOccurrences(of: ".", with: "")
        return "\(giorno) · \(AidaDate.time(startsAt))"
    }

    var isMine: Bool { me.registered || me.appointmentId != nil }

    /// Evento online: niente mappa, si partecipa dal collegamento.
    var onlineURL: URL? { place.onlineUrl.flatMap(URL.init(string:)) }
}
