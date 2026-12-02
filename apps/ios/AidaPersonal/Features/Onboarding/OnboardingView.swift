import SwiftUI

// Benvenuto: tre schermate legate da un filo che continua da una all'altra mentre si scorre.
// Il filo parte dal logo, incontra un appuntamento (tratteggiato: non ancora raggiunto),
// arriva a una persona (pieno: raggiunto).

struct OnboardingView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var pagina: Int? = 0
    @State private var disegnato = false

    private struct Pagina {
        let titolo: String
        let testo: String
    }

    private let pagine: [Pagina] = [
        Pagina(titolo: "Ciao, sono Aida.", testo: "Ti aiuto a non perdere gli appuntamenti di prevenzione."),
        Pagina(titolo: "Ti ricordo ogni appuntamento.", testo: "Confermi o cambi data con un tocco. Anche a voce."),
        Pagina(titolo: "C'è sempre una persona.", testo: "Volontari e operatori veri, quando vuoi parlare con qualcuno."),
    ]

    private var corrente: Int { pagina ?? 0 }
    private let altezzaScena: CGFloat = 250
    private let margineAlto: CGFloat = 44

    var body: some View {
        ZStack {
            AidaBackground()
            if settings.onboardingCompleted {
                DemoLoginView().transition(.opacity)
            } else {
                VStack(spacing: 0) {
                    HStack {
                        Spacer()
                        Button("Salta") { fine() }
                            .buttonStyle(AidaTextButtonStyle())
                            .opacity(corrente < 2 ? 1 : 0)
                            .disabled(corrente >= 2)
                    }
                    .padding(.horizontal, 24)

                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 0) {
                            ForEach(0..<3, id: \.self) { i in
                                scena(i)
                                    .containerRelativeFrame(.horizontal)
                                    .id(i)
                            }
                        }
                        .padding(.top, margineAlto)
                        .background(alignment: .top) { filo.padding(.top, margineAlto) }
                        .scrollTargetLayout()
                    }
                    .scrollTargetBehavior(.paging)
                    .scrollPosition(id: $pagina)

                    FiloStato(tappe: ["", "", ""], raggiunte: corrente + 1, mostraEtichette: false)
                        .frame(width: 84)
                        .padding(.bottom, 22)
                        .accessibilityLabel("Pagina \(corrente + 1) di 3")

                    Button(corrente < 2 ? "Continua" : "Inizia") {
                        Haptics.tap()
                        if corrente < 2 {
                            withAnimation(reduce ? nil : AidaMotion.morbida) { pagina = corrente + 1 }
                        } else {
                            fine()
                        }
                    }
                    .buttonStyle(AidaPrimaryButtonStyle())
                    .padding(.horizontal, 24)
                    .padding(.bottom, 20)
                }
            }
        }
        .animation(reduce ? nil : AidaMotion.morbida, value: settings.onboardingCompleted)
        .onAppear { withAnimation(reduce ? nil : .easeOut(duration: 1.1).delay(0.35)) { disegnato = true } }
    }

    private func fine() {
        withAnimation(reduce ? nil : AidaMotion.morbida) { settings.onboardingCompleted = true }
    }

    // MARK: Il filo che attraversa le tre schermate

    private var filo: some View {
        GeometryReader { g in
            let w = g.size.width / 3
            let y = altezzaScena / 2
            let margine: CGFloat = 78
            ZStack {
                // Dal logo all'appuntamento: tratteggiato (non ancora raggiunto).
                Path { p in
                    p.move(to: CGPoint(x: w * 0.5 + margine, y: y))
                    p.addCurve(to: CGPoint(x: w * 1.5 - margine, y: y),
                               control1: CGPoint(x: w * 0.5 + margine + w * 0.3, y: y - 54),
                               control2: CGPoint(x: w * 1.5 - margine - w * 0.3, y: y + 54))
                }
                .trim(from: 0, to: disegnato || reduce ? 1 : 0)
                .stroke(AidaColor.thread.opacity(0.75), style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round, dash: FiloMetrica.tratteggio))
                // Dall'appuntamento alla persona: pieno (raggiunto).
                Path { p in
                    p.move(to: CGPoint(x: w * 1.5 + margine, y: y))
                    p.addCurve(to: CGPoint(x: w * 2.5 - margine, y: y),
                               control1: CGPoint(x: w * 1.5 + margine + w * 0.3, y: y + 54),
                               control2: CGPoint(x: w * 2.5 - margine - w * 0.3, y: y - 54))
                }
                .stroke(AidaColor.thread, style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round))
            }
        }
        .frame(height: altezzaScena)
        .accessibilityHidden(true)
    }

    // MARK: Una schermata

    private static let dataEsempio: Date = Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 9, hour: 17, minute: 30)) ?? .now

    private func scena(_ i: Int) -> some View {
        VStack(spacing: 0) {
            ZStack {
                switch i {
                case 0:
                    VStack(spacing: 2) {
                        PresenzaAida(stato: .riposo, lato: 96).frame(width: 130, height: 130)
                        Image("AidaWordmark").resizable().interpolation(.high).scaledToFit().frame(height: 30).accessibilityHidden(true)
                    }
                    .offset(y: 18)
                case 1:
                    Tessera(data: Self.dataEsempio, lato: 104, spunta: corrente >= 1)
                default:
                    Avatar(name: "Paola Ferri", size: 104)
                }
            }
            .frame(height: altezzaScena)
            .accessibilityHidden(true)

            VStack(spacing: 12) {
                Text(pagine[i].titolo)
                    .font(AidaFont.titolo)
                    .foregroundStyle(AidaColor.text)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(pagine[i].testo)
                    .font(AidaFont.testoGrande)
                    .foregroundStyle(AidaColor.textSecondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 32)
            .padding(.top, 20)
            Spacer(minLength: 12)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Accesso dimostrativo: due scelte grandi

struct DemoLoginView: View {
    @Environment(SessionStore.self) private var session
    @State private var busy: String?
    @State private var showPrivacy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                BrandLockup(height: 36).padding(.top, 28)
                Text("Chi vuoi provare?")
                    .font(AidaFont.titolo)
                    .foregroundStyle(AidaColor.text)
                    .accessibilityAddTraits(.isHeader)

                VStack(spacing: 14) {
                    scelta(key: "giulia", nome: "Giulia", dettaglio: "Segue il suo screening").passo(0)
                    scelta(key: "luca", nome: "Luca", dettaglio: "Aiuta sua madre Maria").passo(1)
                }

                if let e = session.lastError { RigaErrore(messaggio: e) }

                NotaContesto("Accesso dimostrativo con dati sintetici. Non è una verifica dell'identità.")

                Button("Privacy") { showPrivacy = true }
                    .buttonStyle(AidaTextButtonStyle())
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .scrollBounceBehavior(.basedOnSize)
        .sheet(isPresented: $showPrivacy) { PrivacyNoticeView() }
    }

    private func scelta(key: String, nome: String, dettaglio: String) -> some View {
        Button {
            Haptics.tap()
            busy = key
            Task {
                await session.loginDemo(key)
                busy = nil
            }
        } label: {
            HStack(spacing: 16) {
                Avatar(name: nome, size: 60)
                VStack(alignment: .leading, spacing: 3) {
                    Text(nome).font(AidaFont.frase).foregroundStyle(AidaColor.text)
                    Text(dettaglio).font(.body).foregroundStyle(AidaColor.textSecondary).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                if busy == key {
                    ProgressView()
                } else {
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary).accessibilityHidden(true)
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, minHeight: 96, alignment: .leading)
            .foglio(raggio: AidaRadius.xl)
        }
        .buttonStyle(PressioneStyle())
        .disabled(busy != nil)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Entra come \(nome). \(dettaglio).")
        .accessibilityHint("Account dimostrativo")
    }
}

struct PrivacyNoticeView: View {
    @Environment(\.dismiss) private var dismiss

    private let voci: [(String, String)] = [
        ("Cosa vede l'app", "Solo ciò che sei autorizzato a vedere: i tuoi appuntamenti, i percorsi, i documenti condivisi con te e, con una delega attiva, quelli della persona che assisti."),
        ("Cosa non fa", "Aida non fa diagnosi, non interpreta referti o sintomi e non dà indicazioni su farmaci o vaccini. Per le domande sulla salute chiedi al tuo medico. In emergenza chiama il 112."),
        ("Condivisioni", "Associazioni e deleghe le scegli tu e puoi toglierle quando vuoi dal Profilo. L'associazione non vede mai i tuoi documenti sanitari."),
        ("Notifiche", "Sulla schermata di blocco compare solo un avviso generico. Nel prototipo le notifiche sono locali."),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text("È un prototipo: tutti i dati sono sintetici.")
                        .font(AidaFont.frase)
                        .foregroundStyle(AidaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(voci, id: \.0) { v in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(v.0).font(.headline).foregroundStyle(AidaColor.text).accessibilityAddTraits(.isHeader)
                            Text(v.1).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    NotaContesto("Il prototipo non è dichiarato conforme al GDPR né pronto all'uso clinico.")
                }
                .padding(24)
            }
            .background(AidaColor.bg)
            .navigationTitle("Privacy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Chiudi") { dismiss() } } }
        }
    }
}

// MARK: - Dopo l'accesso: due cose e si parte

struct SetupView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(BiometricLock.self) private var lock
    @Environment(SessionStore.self) private var session
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var notifiche: Bool?
    @State private var showPrivacy = false

    var body: some View {
        @Bindable var settings = settings
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    PresenzaAida(stato: .riposo, lato: 72)
                        .frame(width: 96, height: 96)
                        .padding(.top, 20)
                    Text("Ciao \(session.firstName). Due cose e si parte.")
                        .font(AidaFont.titolo)
                        .foregroundStyle(AidaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)

                    VStack(spacing: 0) {
                        HStack(spacing: 14) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Promemoria").font(.body.weight(.semibold)).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                                Text("Ti avviso prima di ogni appuntamento").font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                            }
                            Spacer(minLength: 8)
                            if notifiche == true {
                                SpuntaDisegnata(lato: 30)
                            } else {
                                Button(notifiche == false ? "Negate" : "Consenti") {
                                    Task { notifiche = await LocalNotifications.requestAuthorization() }
                                }
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(AidaColor.accent)
                                .padding(.horizontal, 16)
                                .frame(minHeight: 44)
                                .background(AidaColor.calm, in: Capsule())
                                .disabled(notifiche != nil)
                            }
                        }
                        .padding(.vertical, 12)
                        .frame(minHeight: 72)
                        Linea()
                        Toggle(isOn: $settings.faceIDEnabled) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Proteggi con \(lock.biometryName)").font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                                Text("Lo chiede quando riapri l'app").font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                            }
                        }
                        .tint(AidaColor.accent)
                        .disabled(!lock.isAvailable)
                        .frame(minHeight: 72)
                    }

                    VStack(spacing: 4) {
                        Button("Inizia") {
                            Haptics.success()
                            withAnimation(reduce ? nil : AidaMotion.morbida) { settings.setupCompleted = true }
                        }
                        .buttonStyle(AidaPrimaryButtonStyle())
                        Button("Privacy") { showPrivacy = true }
                            .buttonStyle(AidaTextButtonStyle())
                    }
                    NotaContesto("Puoi cambiare tutto dal Profilo.")
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
        }
        .sheet(isPresented: $showPrivacy) { PrivacyNoticeView() }
        .task {
            let s = await LocalNotifications.status()
            if s == .authorized { notifiche = true } else if s == .denied { notifiche = false }
        }
    }
}
