import SwiftUI

// Oggi: tre domande, tre blocchi, niente altro.
// 1. Cosa devo fare oggi?  2. Qual è il mio prossimo appuntamento?  3. A chi posso rivolgermi?

@MainActor
@Observable
final class TodayModel {
    var data: TodayResponse?
    var associazione: AssociationViewResponse?
    var centro: ProfileResponse.Assistance?
    var error: String?
    var toast: String?
    var appenaConfermato = false
    var inCorso = false

    func load(subject: String?) async {
        do {
            let r: TodayResponse = try await APIClient.shared.get("/me/today", subject: subject)
            withAnimation(AidaMotion.morbida) { data = r }
            error = nil
        } catch { if data == nil { self.error = (error as? LocalizedError)?.errorDescription } }
        // Le persone a cui rivolgersi: referente dell'associazione e centro screening.
        if let a: AssociationViewResponse = try? await APIClient.shared.get("/me/association", subject: subject) { associazione = a }
        if centro == nil, let p: ProfileResponse = try? await APIClient.shared.get("/me/profile") { centro = p.assistance }
    }

    func confirm(_ id: String, subject: String?) async {
        inCorso = true
        defer { inCorso = false }
        do {
            let _: AppointmentEnvelope = try await APIClient.shared.post("/me/appointments/\(id)/confirm", subject: subject)
            withAnimation(AidaMotion.viva) { appenaConfermato = true }
            toast = "Confermato"
            await load(subject: subject)
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }
}

struct TodayView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @Environment(AppRouter.self) private var router
    @State private var model = TodayModel()
    @State private var cambioData: Appointment?
    @Namespace private var ns

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    intestazione
                    if let d = model.data {
                        DelegateBanner()
                        cosaFare(d).passo(0)
                        if let a = d.nextAppointment { biglietto(a).passo(1) }
                        seHaiBisogno(d).passo(2)
                        if let e = model.error { RigaErrore(messaggio: e) }
                        NotaContesto("Dati di prova. Aida non sostituisce il medico.")
                    } else if let e = model.error {
                        RigaErrore(messaggio: e) { Task { await reload() } }
                    } else {
                        FiloCaricamento(righe: 4)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 28)
            }
            .refreshable { await reload() }
        }
        .velaBarraDiStato()
        .toolbar(.hidden, for: .navigationBar)
        .confirmationToast($model.toast)
        .task(id: "\(session.currentSubject?.citizenId ?? "")-\(sync.reloadToken)") { await reload() }
        .onChange(of: session.currentSubject?.citizenId) { _, _ in model.appenaConfermato = false }
        .sheet(item: $cambioData) { a in
            CambioDataSheet(appointment: a) { _ in
                model.toast = "Data cambiata"
                sync.bump()
            }
        }
    }

    private func reload() async { await model.load(subject: session.subjectHeader) }

    // MARK: Intestazione

    private var intestazione: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                Text(model.data?.dateLabel.capFirst ?? " ")
                    .font(.subheadline)
                    .foregroundStyle(AidaColor.textSecondary)
                Spacer(minLength: 8)
                SubjectPicker()
                NavigationLink {
                    NotificationsView()
                } label: {
                    Image(systemName: "bell")
                        .font(.title3)
                        .foregroundStyle(AidaColor.text)
                        .frame(width: 44, height: 44)
                        .overlay(alignment: .topTrailing) {
                            if (model.data?.updates.contains { !$0.read }) == true {
                                Circle().fill(AidaColor.accent).frame(width: 9, height: 9).offset(x: -8, y: 9)
                            }
                        }
                }
                .accessibilityLabel((model.data?.updates.contains { !$0.read }) == true ? "Aggiornamenti, ce ne sono di nuovi" : "Aggiornamenti")
            }
            BlurInText(text: saluto, font: AidaFont.titolo)
                .foregroundStyle(AidaColor.text)
                .id(saluto)
        }
        .padding(.top, 4)
    }

    private var saluto: String {
        let g = model.data?.greeting ?? "Ciao, \(session.firstName)"
        return g.hasSuffix(".") ? g : g + "."
    }

    // MARK: 1 · Cosa devo fare oggi

    private struct Compito {
        var frase: String
        var dettaglio: String? = nil
        var conferma: Appointment? = nil
        var cambia: Appointment? = nil
    }

    private func compito(_ d: TodayResponse) -> Compito {
        let io = d.subject.isSelf
        let nome = d.subject.name.components(separatedBy: " ").first ?? d.subject.name
        guard let a = d.nextAppointment else {
            return Compito(frase: "Oggi non devi fare nulla.", dettaglio: io ? "Quando un ente ti invita, l'appuntamento compare qui." : "Non ci sono appuntamenti per \(nome).")
        }
        if a.canConfirm {
            return Compito(frase: io ? "Conferma il tuo appuntamento." : "Conferma l'appuntamento di \(nome).", conferma: a, cambia: a.canReschedule ? a : nil)
        }
        let cal = Calendar.current
        if cal.isDateInToday(a.start) { return Compito(frase: "Oggi hai un appuntamento alle \(a.timeLabel).", dettaglio: "Porta la tessera sanitaria.") }
        if cal.isDateInTomorrow(a.start) { return Compito(frase: "Domani hai un appuntamento alle \(a.timeLabel).", dettaglio: "Ti ricordiamo cosa portare nel dettaglio.") }
        if a.status == "pending" { return Compito(frase: "Oggi non devi fare nulla.", dettaglio: "L'appuntamento di \(nome) aspetta una conferma.") }
        return Compito(frase: "Oggi non devi fare nulla.", dettaglio: io ? "Il tuo appuntamento è confermato." : "L'appuntamento di \(nome) è confermato.")
    }

    @ViewBuilder private func cosaFare(_ d: TodayResponse) -> some View {
        let c = compito(d)
        VStack(alignment: .leading, spacing: 14) {
            if d.nextAppointment == nil {
                PresenzaAida(stato: .riposo, lato: 64)
                    .frame(width: 72, height: 72, alignment: .center)
            }
            Text(c.frase)
                .font(AidaFont.frase)
                .foregroundStyle(AidaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .contentTransition(.opacity)
                .accessibilityAddTraits(.isHeader)
            if let det = c.dettaglio {
                Text(det).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
            }
            if let a = c.conferma {
                Button {
                    Task { await model.confirm(a.id, subject: session.subjectHeader); sync.bump() }
                } label: {
                    HStack(spacing: 10) {
                        if model.inCorso { ProgressView().tint(AidaColor.accentContrast) }
                        Text("Confermo")
                    }
                }
                .buttonStyle(AidaPrimaryButtonStyle())
                .disabled(model.inCorso)
                .padding(.top, 2)
                if let r = c.cambia {
                    Button("Cambia data") { cambioData = r }
                        .buttonStyle(AidaTextButtonStyle())
                        .frame(maxWidth: .infinity)
                        .padding(.top, -8)
                }
            }
        }
        .animation(AidaMotion.morbida, value: c.frase)
    }

    // MARK: 2 · Il prossimo appuntamento

    private func biglietto(_ a: Appointment) -> some View {
        NavigationLink {
            AppointmentDetailView(appointmentId: a.id, initial: a)
                .navigationTransition(.zoom(sourceID: a.id, in: ns))
        } label: {
            BigliettoAppuntamento(appuntamento: a, appenaConfermato: model.appenaConfermato)
                .matchedTransitionSource(id: a.id, in: ns)
        }
        .buttonStyle(PressioneStyle())
        .accessibilityHint("Apre il dettaglio con indicazioni e cosa portare")
    }

    // MARK: 3 · A chi posso rivolgermi

    @ViewBuilder private func seHaiBisogno(_ d: TodayResponse) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            TitoloGruppo("Se hai bisogno")
                .padding(.bottom, 4)
            RigaPersona(titolo: "Parla con Aida") {
                Image("AidaIcon").resizable().interpolation(.high).scaledToFit().frame(width: 48, height: 48).accessibilityHidden(true)
            } onTap: {
                router.tab = .aida
            }
            Linea()
            if let v = model.associazione, v.isLinked, let ass = v.association {
                let referente = ass.referent?.name ?? ass.name
                RigaPersona(
                    titolo: referente,
                    sottotitolo: ass.referent?.name == nil ? ass.referent?.role : ass.name,
                    azione: ass.phone == nil ? nil : "Chiama"
                ) {
                    Avatar(name: referente, size: 48)
                } onTap: {
                    if ass.phone != nil { Directions.call(ass.phone) } else { router.tab = .association }
                }
                Linea()
            } else if d.subject.isSelf, model.associazione != nil {
                RigaPersona(titolo: "Collega un'associazione", sottotitolo: "Volontari che ti accompagnano") {
                    SimboloTondo(simbolo: "person.2", size: 48)
                } onTap: {
                    router.tab = .association
                }
                Linea()
            }
            if let c = model.centro {
                RigaPersona(titolo: "Centro Screening", sottotitolo: c.hours, azione: "Chiama") {
                    SimboloTondo(simbolo: "phone", size: 48)
                } onTap: {
                    Directions.call(c.phone)
                }
                Linea()
            }
            NavigationLink { NearbyView() } label: {
                RigaEtichetta(titolo: "Vicino a te", sottotitolo: "ASL e associazioni") {
                    SimboloTondo(simbolo: "map", size: 48)
                }
            }
            .buttonStyle(.plain)
        }
    }
}

// MARK: - Riga di un aggiornamento (campanella)

struct UpdateRow: View {
    let title: String
    let message: String
    let createdAt: String
    var unread = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Circle().fill(unread ? AidaColor.accent : .clear).frame(width: 8, height: 8).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                Text(message).font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                Text(AidaDate.relative(createdAt)).font(.footnote).foregroundStyle(AidaColor.textTertiary)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(unread ? "Non letto. " : "")\(title). \(message)")
    }
}
