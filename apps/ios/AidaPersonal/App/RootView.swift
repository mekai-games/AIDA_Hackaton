import Combine
import SwiftUI
import UIKit

struct RootView: View {
    @Environment(SessionStore.self) private var session
    @Environment(AppSettings.self) private var settings
    @Environment(BiometricLock.self) private var lock

    var body: some View {
        ZStack {
            switch session.phase {
            case .loading:
                SplashView()
            case .signedOut:
                OnboardingView()
                    .transition(.opacity)
            case .signedIn:
                if settings.setupCompleted {
                    MainTabView()
                        .transition(.opacity)
                } else {
                    SetupView()
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                }
            }
            if lock.isLocked && session.phase == .signedIn {
                LockView().transition(.opacity).zIndex(10)
            }
        }
        .animation(AidaMotion.morbida, value: session.phase)
        .animation(AidaMotion.morbida, value: lock.isLocked)
        .animation(AidaMotion.morbida, value: settings.setupCompleted)
    }
}

struct SplashView: View {
    var body: some View {
        ZStack {
            AidaBackground()
            VStack(spacing: 8) {
                PresenzaAida(stato: .elaborazione, lato: 88)
                Image("AidaWordmark").resizable().interpolation(.high).scaledToFit().frame(height: 32).accessibilityLabel("Aida")
            }
        }
    }
}

struct LockView: View {
    @Environment(BiometricLock.self) private var lock
    @Environment(SessionStore.self) private var session
    var body: some View {
        ZStack {
            AidaBackground()
            VStack(spacing: 16) {
                Spacer()
                PresenzaAida(stato: .riposo, lato: 88)
                Text("Aida è protetta").font(AidaFont.frase).foregroundStyle(AidaColor.text)
                Text("Sblocca con \(lock.biometryName) o con il codice del telefono.")
                    .font(.body).foregroundStyle(AidaColor.textSecondary).multilineTextAlignment(.center).padding(.horizontal, 32)
                Spacer()
                Button {
                    Task { await lock.unlock() }
                } label: {
                    Label("Sblocca", systemImage: "faceid")
                }
                .buttonStyle(AidaPrimaryButtonStyle())
                .padding(.horizontal, 20)
                Button("Esci dall'account") { Task { lock.isLocked = false; await session.logout() } }
                    .buttonStyle(AidaTextButtonStyle())
                    .padding(.bottom, 16)
            }
        }
        .task { await lock.unlock() }
    }
}

// MARK: - Schede

struct MainTabView: View {
    @Environment(AppRouter.self) private var router
    @Environment(SyncService.self) private var sync
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var tastieraVisibile = false
    /// Le schede si creano alla prima visita e poi restano vive (stato, posizione, navigazione).
    @State private var visitate: Set<AppRouter.TabKey> = [.today]

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                pila(.today) { TodayView() }
                pila(.pathway) { PathwayView() }
                pila(.aida) { AssistantView() }
                pila(.association) { AssociationView() }
                pila(.profile) { ProfileView() }
            }
            .animation(reduce ? nil : .easeOut(duration: AidaMotion.breve), value: router.tab)
            if !tastieraVisibile { BarraSchede() }
        }
        .background(AidaColor.bg.ignoresSafeArea())
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in
            withAnimation(.easeOut(duration: AidaMotion.breve)) { tastieraVisibile = true }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
            withAnimation(.easeOut(duration: AidaMotion.breve)) { tastieraVisibile = false }
        }
        .onAppear { router.tab = .today } // dopo ogni accesso si riparte da Oggi
        .onChange(of: router.tab) { _, t in
            Haptics.selection()
            visitate.insert(t)
            if t == .aida { router.aidaHaNovita = false }
        }
        .onChange(of: sync.newsCounter) { _, _ in
            if router.tab != .aida { router.aidaHaNovita = true }
        }
    }

    /// Una scheda con la sua pila di navigazione. La barra personalizzata sta sotto, nello stesso `VStack`:
    /// così i contenuti finiscono esattamente sopra la barra, senza margini da calcolare.
    @ViewBuilder private func pila<V: View>(_ key: AppRouter.TabKey, @ViewBuilder _ contenuto: () -> V) -> some View {
        let attiva = router.tab == key
        if attiva || visitate.contains(key) {
            NavigationStack { contenuto() }
                .opacity(attiva ? 1 : 0)
                .allowsHitTesting(attiva)
                .accessibilityHidden(!attiva)
                .zIndex(attiva ? 1 : 0)
        }
    }
}

/// Barra a cinque schede. Aida è al centro e non è un'icona: è il logo, più grande, vivo.
struct BarraSchede: View {
    @Environment(AppRouter.self) private var router

    var body: some View {
        HStack(alignment: .bottom, spacing: 0) {
            voce(.today, "Oggi", "sun.horizon")
            voce(.pathway, "Percorso", "point.topleft.down.to.point.bottomright.curvepath")
            aida
            voce(.association, "Associazione", "person.2")
            voce(.profile, "Profilo", "person.crop.circle")
        }
        .padding(.horizontal, 6)
        .padding(.top, 8)
        .padding(.bottom, 2)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .background(.bar)
        .overlay(alignment: .top) { Linea() }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Schede")
    }

    private func voce(_ key: AppRouter.TabKey, _ titolo: String, _ simbolo: String) -> some View {
        let attiva = router.tab == key
        return Button {
            router.tab = key
        } label: {
            VStack(spacing: 3) {
                Image(systemName: simbolo)
                    .symbolVariant(attiva ? .fill : .none)
                    .font(.system(size: 22, weight: .medium))
                    .frame(height: 28)
                Text(titolo).font(.caption2.weight(attiva ? .semibold : .medium)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .foregroundStyle(attiva ? AidaColor.accent : AidaColor.textTertiary)
            .frame(maxWidth: .infinity, minHeight: 50)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(titolo)
        .accessibilityAddTraits(attiva ? [.isSelected] : [])
    }

    private var aida: some View {
        let attiva = router.tab == .aida
        return Button {
            router.tab = .aida
        } label: {
            // Stessa struttura delle altre voci (zona icona alta 28, poi l'etichetta): le scritte stanno
            // tutte sulla stessa linea. Il logo, più grande, si appoggia sul fondo della zona e sporge in alto.
            VStack(spacing: 3) {
                Color.clear
                    .frame(height: 28)
                    .overlay(alignment: .bottom) {
                        // Solo il blocco con il cuore, senza la piastrella chiara: sulla barra scura
                        // la piastrella faceva da contorno bianco. Stesso file originale, sfondo tolto.
                        Image("AidaGlyph")
                            .resizable()
                            .interpolation(.high)
                            .scaledToFit()
                            .frame(width: 33, height: 29)
                            .accessibilityHidden(true)
                            .scaleEffect(attiva ? 1.08 : 1, anchor: .bottom)
                            .animation(AidaMotion.viva, value: attiva)
                            .overlay(alignment: .topTrailing) {
                                if router.aidaHaNovita {
                                    Circle().fill(AidaColor.aida)
                                        .frame(width: 11, height: 11)
                                        .overlay(Circle().strokeBorder(AidaColor.surface, lineWidth: 2))
                                        .offset(x: 2, y: -2)
                                        .transition(.scale.combined(with: .opacity))
                                }
                            }
                    }
                Text("Aida").font(.caption2.weight(attiva ? .bold : .semibold)).lineLimit(1)
                    .foregroundStyle(attiva ? AidaColor.accent : AidaColor.textSecondary)
            }
            .frame(maxWidth: .infinity, minHeight: 50)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(router.aidaHaNovita ? "Aida, ha qualcosa da dirti" : "Aida")
        .accessibilityAddTraits(attiva ? [.isSelected] : [])
    }
}

// MARK: - Persona selezionata (deleghe)

/// Selettore della persona: "Tu" oppure una persona assistita con delega attiva.
struct SubjectPicker: View {
    @Environment(SessionStore.self) private var session

    var body: some View {
        if session.subjects.count > 1 {
            Menu {
                ForEach(session.subjects) { s in
                    Button {
                        Haptics.selection()
                        withAnimation(AidaMotion.morbida) { session.selectedSubjectId = s.citizenId }
                    } label: {
                        if s.citizenId == session.currentSubject?.citizenId {
                            Label(s.isSelf ? "Tu" : s.name, systemImage: "checkmark")
                        } else {
                            Text(s.isSelf ? "Tu" : s.name)
                        }
                    }
                }
            } label: {
                HStack(spacing: 6) {
                    Text(session.currentSubject?.isSelf == false ? session.currentSubject?.firstName ?? "" : "Tu")
                        .font(.subheadline.weight(.semibold))
                    Image(systemName: "chevron.down").font(.caption.weight(.bold))
                }
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .foregroundStyle(session.currentSubject?.isSelf == false ? AidaColor.humanText : AidaColor.accent)
                .background(session.currentSubject?.isSelf == false ? AidaColor.humanSoft : AidaColor.calm, in: Capsule())
            }
            .accessibilityLabel("Persona selezionata: \(session.currentSubject?.name ?? "")")
            .accessibilityHint("Scegli se vedere i tuoi dati o quelli di una persona che assisti")
        }
    }
}

/// Riga corallo tenue quando si agisce per conto di un'altra persona.
struct DelegateBanner: View {
    @Environment(SessionStore.self) private var session
    var body: some View {
        if let s = session.currentSubject, !s.isSelf {
            HStack(spacing: 10) {
                Avatar(name: s.name, size: 28)
                Text("Stai aiutando \(s.firstName).").font(.subheadline.weight(.medium)).foregroundStyle(AidaColor.text)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(AidaColor.humanSoft, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Stai aiutando \(s.name). Puoi fare solo ciò che la delega consente.")
        }
    }
}
