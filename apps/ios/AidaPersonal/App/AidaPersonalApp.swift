import SwiftUI
import UserNotifications

@main
struct AidaPersonalApp: App {
    @State private var settings = AppSettings.shared
    @State private var session = SessionStore()
    @State private var sync = SyncService()
    @State private var lock = BiometricLock()
    @State private var voice = VoiceAssistant()
    @State private var router = AppRouter()
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    private let notificationDelegate = NotificationDelegate()

    init() {
        UNUserNotificationCenter.current().delegate = notificationDelegate
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(settings)
                .environment(session)
                .environment(sync)
                .environment(lock)
                .environment(voice)
                .environment(router)
                .environment(\.aidaReduceMotion, systemReduceMotion || settings.reduceMotion)
                .dynamicTypeSize(settings.largeText ? .xLarge ... .accessibility3 : .xSmall ... .accessibility3)
                .tint(AidaColor.accent)
                .task {
                    sync.session = session
                    lock.lockIfNeeded()
                    await session.bootstrap()
                }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active:
                if session.phase == .signedIn { sync.start() }
            case .background:
                sync.stop()
                lock.lockIfNeeded()
                voice.stopSpeaking()
            default:
                break
            }
        }
        .onChange(of: session.phase) { _, p in
            if p == .signedIn { sync.start() } else { sync.stop() }
        }
    }
}

/// Navigazione tra le tab e richieste incrociate (es. "chiedi ad Aida" dalla Home).
@MainActor
@Observable
final class AppRouter {
    enum TabKey: Hashable { case today, pathway, aida, events, profile }
    var tab: TabKey = .today
    /// Apre la pagina dell'associazione dentro il Profilo (da Oggi o dall'assistente).
    var apriAssociazione = false
    /// Apre un evento nella scheda Eventi (da Oggi o dall'assistente).
    var eventoDaAprire: PreventionEvent?

    func mostraAssociazione() {
        tab = .profile
        apriAssociazione = true
    }

    func mostraEvento(_ e: PreventionEvent) {
        eventoDaAprire = e
        tab = .events
    }
    var pendingQuestion: String?
    /// Aida ha qualcosa da dire (nuovo aggiornamento): punto menta sulla scheda centrale.
    var aidaHaNovita = false

    func ask(_ q: String) {
        pendingQuestion = q
        withAnimation(AidaMotion.morbida) { tab = .aida }
    }
}
