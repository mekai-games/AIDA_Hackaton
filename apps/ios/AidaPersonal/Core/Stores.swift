import Foundation
import LocalAuthentication
import SwiftUI
import UIKit
import UserNotifications

// MARK: - Impostazioni locali (nessun dato sanitario qui)

@MainActor
@Observable
final class AppSettings {
    static let shared = AppSettings()
    private let d = UserDefaults.standard

    var apiBaseURL: String { didSet { d.set(apiBaseURL, forKey: "apiBaseURL") } }
    var onboardingCompleted: Bool { didSet { d.set(onboardingCompleted, forKey: "onboardingCompleted") } }
    var setupCompleted: Bool { didSet { d.set(setupCompleted, forKey: "setupCompleted") } }
    var faceIDEnabled: Bool { didSet { d.set(faceIDEnabled, forKey: "faceIDEnabled") } }
    var largeText: Bool { didSet { d.set(largeText, forKey: "largeText") } }
    var reduceMotion: Bool { didSet { d.set(reduceMotion, forKey: "reduceMotion") } }
    var readAloud: Bool { didSet { d.set(readAloud, forKey: "readAloud") } }
    var lastSubjectId: String? { didSet { d.set(lastSubjectId, forKey: "lastSubjectId") } }

    /// Indirizzo predefinito del server: quello della build se impostato (AIDA_API_BASE_URL, per esempio il Mac
    /// nella rete locale), altrimenti il server pubblicato su Vercel (database condiviso su Supabase).
    /// Per lo sviluppo locale: Profilo → Server → http://localhost:3000.
    static var defaultAPIBaseURL: String {
        let fromBuild = (Bundle.main.object(forInfoDictionaryKey: "AidaAPIBaseURL") as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return fromBuild.hasPrefix("http") ? fromBuild : "https://aida-ruby.vercel.app"
    }

    private init() {
        apiBaseURL = d.string(forKey: "apiBaseURL") ?? AppSettings.defaultAPIBaseURL
        onboardingCompleted = d.bool(forKey: "onboardingCompleted")
        setupCompleted = d.bool(forKey: "setupCompleted")
        faceIDEnabled = d.bool(forKey: "faceIDEnabled")
        largeText = d.bool(forKey: "largeText")
        reduceMotion = d.bool(forKey: "reduceMotion")
        readAloud = d.object(forKey: "readAloud") as? Bool ?? false
        lastSubjectId = d.string(forKey: "lastSubjectId")
    }
}

// MARK: - Sessione

@MainActor
@Observable
final class SessionStore {
    enum Phase: Equatable { case loading, signedOut, signedIn }

    var phase: Phase = .loading
    var me: MeResponse?
    var selectedSubjectId: String? {
        didSet { AppSettings.shared.lastSubjectId = selectedSubjectId }
    }
    var lastError: String?

    private let api = APIClient.shared

    init() {
        api.onUnauthorized = { [weak self] in
            self?.me = nil
            self?.phase = .signedOut
        }
    }

    var subjects: [SubjectRef] { me?.subjects ?? [] }
    var currentSubject: SubjectRef? { subjects.first { $0.citizenId == selectedSubjectId } ?? subjects.first }
    /// Header X-Aida-Subject: inviato solo quando si agisce per una persona assistita.
    var subjectHeader: String? {
        guard let s = currentSubject, !s.isSelf else { return nil }
        return s.citizenId
    }
    var displayName: String { me?.user.displayName ?? "" }
    var firstName: String { displayName.components(separatedBy: " ").first ?? displayName }

    func bootstrap() async {
        guard api.tokens != nil else { phase = .signedOut; return }
        do {
            try await reloadMe()
            // Sessione orfana (es. dati demo ripristinati): il token è valido ma il profilo non esiste più.
            if let m = me, m.citizenId != nil, m.subjects.isEmpty {
                await logout()
                lastError = "La sessione dimostrativa non è più valida: accedi di nuovo."
                return
            }
            phase = .signedIn
        } catch APIError.network {
            // Offline: resta nella sessione, i dati si ricaricano appena il servizio torna raggiungibile.
            phase = api.tokens != nil ? .signedIn : .signedOut
        } catch {
            phase = .signedOut
        }
    }

    func reloadMe() async throws {
        let m: MeResponse = try await api.get("/me")
        me = m
        if selectedSubjectId == nil || !(m.subjects.contains { $0.citizenId == selectedSubjectId }) {
            let last = AppSettings.shared.lastSubjectId
            selectedSubjectId = m.subjects.first { $0.citizenId == last }?.citizenId ?? m.subjects.first?.citizenId
        }
    }

    func loginDemo(_ account: String) async {
        lastError = nil
        do {
            struct B: Encodable { let account: String }
            let t: Tokens = try await api.post("/auth/demo", body: B(account: account))
            api.store(t)
            selectedSubjectId = nil
            AppSettings.shared.lastSubjectId = nil
            try await reloadMe()
            withAnimation(AidaMotion.spring) { phase = .signedIn }
            Haptics.success()
        } catch {
            lastError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            Haptics.error()
        }
    }

    /// Account dimostrativo nuovo e vuoto, con il nome scritto sul momento.
    func loginNuovo(nome: String, cognome: String) async {
        lastError = nil
        do {
            struct B: Encodable { let firstName: String; let lastName: String }
            let t: Tokens = try await api.post("/auth/demo/nuovo", body: B(firstName: nome, lastName: cognome))
            api.store(t)
            selectedSubjectId = nil
            AppSettings.shared.lastSubjectId = nil
            try await reloadMe()
            withAnimation(AidaMotion.spring) { phase = .signedIn }
            Haptics.success()
        } catch {
            lastError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            Haptics.error()
        }
    }

    func logout() async {
        if let rt = api.tokens?.refreshToken {
            struct B: Encodable { let refreshToken: String }
            let _: OkResponse? = try? await api.post("/auth/logout", body: B(refreshToken: rt))
        }
        api.store(nil)
        me = nil
        selectedSubjectId = nil
        AppSettings.shared.setupCompleted = false
        withAnimation(AidaMotion.spring) { phase = .signedOut }
    }
}

// MARK: - Sincronizzazione multicanale (polling) e notifiche locali

/// Nel prototipo APNs non è configurato: l'app interroga /me/sync ogni pochi secondi in primo piano
/// e mostra notifiche LOCALI con un testo generico (nessuna informazione sanitaria sulla schermata di blocco).
@MainActor
@Observable
final class SyncService {
    private(set) var reloadToken = 0
    private(set) var lastSync: Date?
    private(set) var isOnline = true
    private(set) var lastNotificationTitle: String?
    /// Cresce a ogni nuovo aggiornamento ricevuto: accende il punto menta sulla scheda Aida.
    private(set) var newsCounter = 0
    private var dataVersion: String?
    private var since: String = AidaDate.iso(.now)
    private var loop: Task<Void, Never>?
    weak var session: SessionStore?

    func start() {
        guard loop == nil else { return }
        loop = Task { [weak self] in
            while !Task.isCancelled {
                await self?.tick()
                try? await Task.sleep(for: .seconds(5))
            }
        }
    }

    func stop() {
        loop?.cancel()
        loop = nil
    }

    func bump() { reloadToken &+= 1 }

    private func tick() async {
        guard APIClient.shared.tokens != nil else { return }
        do {
            let r: SyncResponse = try await APIClient.shared.get("/me/sync", query: ["since": since])
            isOnline = true
            lastSync = .now
            since = r.serverTime
            var changed = false
            if dataVersion != nil && dataVersion != r.dataVersion { changed = true }
            dataVersion = r.dataVersion
            if !r.notifications.isEmpty {
                changed = true
                for n in r.notifications { LocalNotifications.post(n) }
                lastNotificationTitle = r.notifications.last?.title
                newsCounter &+= r.notifications.count
                Haptics.notify()
            }
            if changed {
                try? await session?.reloadMe()
                withAnimation(AidaMotion.spring) { reloadToken &+= 1 }
            }
        } catch {
            isOnline = false
        }
    }
}

enum LocalNotifications {
    static func requestAuthorization() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func status() async -> UNAuthorizationStatus {
        await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }

    static func post(_ n: NotificationItem) {
        let c = UNMutableNotificationContent()
        c.title = "Aida"
        // Testo generico: i dettagli si leggono solo dentro l'app, dopo lo sblocco.
        c.body = n.lockScreenText ?? "Hai un nuovo aggiornamento in Aida"
        c.sound = .default
        c.threadIdentifier = "aida"
        let req = UNNotificationRequest(identifier: n.id, content: c, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }

    static func scheduleReminder(for a: Appointment) {
        let fire = a.start.addingTimeInterval(-24 * 3600)
        guard fire > .now else { return }
        let c = UNMutableNotificationContent()
        c.title = "Aida"
        c.body = "Domani hai un appuntamento. Apri Aida per i dettagli."
        c.sound = .default
        let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
        let req = UNNotificationRequest(identifier: "reminder-\(a.id)", content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false))
        UNUserNotificationCenter.current().add(req)
    }

    static func cancelReminder(for id: String) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["reminder-\(id)"])
    }
}

final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }
}

// MARK: - Face ID

@MainActor
@Observable
final class BiometricLock {
    var isLocked = false
    var biometryName: String {
        let ctx = LAContext()
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        switch ctx.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "Face ID"
        }
    }
    var isAvailable: Bool { LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) }

    func lockIfNeeded() {
        if AppSettings.shared.faceIDEnabled { isLocked = true }
    }

    @discardableResult
    func unlock(reason: String = "Sblocca Aida") async -> Bool {
        let ctx = LAContext()
        ctx.localizedCancelTitle = "Annulla"
        do {
            let ok = try await ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)
            if ok { withAnimation(AidaMotion.spring) { isLocked = false } }
            return ok
        } catch {
            return false
        }
    }
}

// MARK: - Haptics

@MainActor
enum Haptics {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func soft() { UIImpactFeedbackGenerator(style: .soft).impactOccurred() }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func error() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    static func notify() { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
    static func selection() { UISelectionFeedbackGenerator().selectionChanged() }
}

// MARK: - Riduzione animazioni (sistema + preferenza in app)

private struct AidaReduceMotionKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    var aidaReduceMotion: Bool {
        get { self[AidaReduceMotionKey.self] }
        set { self[AidaReduceMotionKey.self] = newValue }
    }
}
