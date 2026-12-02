import SwiftUI

// Percorso: il filo è il protagonista. Una linea verticale continua a sinistra che si disegna dall'alto.
// Fatto = tratto pieno. Adesso = l'unico passo espanso, il punto pulsa. Da fare = tratteggiato e attenuato.

@MainActor
@Observable
final class PathwayModel {
    var pathways: [Pathway] = []
    var loaded = false
    var error: String?

    func load(subject: String?) async {
        do {
            let r: ItemsEnvelope<Pathway> = try await APIClient.shared.get("/me/pathways", subject: subject)
            withAnimation(AidaMotion.morbida) { pathways = r.items; loaded = true }
            error = nil
        } catch {
            if !loaded { self.error = (error as? LocalizedError)?.errorDescription }
        }
    }
}

struct PathwayView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @State private var model = PathwayModel()
    @State private var selected: String?
    @State private var passoAperto: PathwayStep?
    @State private var appuntamentoAperto: Appointment?
    @State private var scorrimentoLaterale = false
    @Namespace private var ns

    private var current: Pathway? { model.pathways.first { $0.id == selected } ?? model.pathways.first }

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    HStack(alignment: .center, spacing: 10) {
                        BlurInText(text: "Percorso", font: AidaFont.titolo).foregroundStyle(AidaColor.text)
                        Spacer(minLength: 8)
                        SubjectPicker()
                    }
                    .padding(.top, 4)
                    DelegateBanner()

                    if !model.loaded && model.error == nil {
                        FiloCaricamento(righe: 5)
                    } else if let e = model.error {
                        RigaErrore(messaggio: e) { Task { await reload() } }
                    } else if model.pathways.isEmpty {
                        StatoVuoto(frase: "Nessun percorso, per ora.", dettaglio: "Quando un ente te ne assegna uno, lo trovi qui passo per passo.")
                    } else if let p = current {
                        if model.pathways.count > 1 { segmenti }
                        riepilogo(p)
                        filo(p).id(p.id)
                    }

                    if model.loaded {
                        VStack(spacing: 0) {
                            Linea()
                            NavigationLink { HealthSpaceView() } label: {
                                RigaEtichetta(titolo: "Documenti condivisi", sottotitolo: "Chi li ha condivisi e quando") {
                                    SimboloTondo(simbolo: "doc.text")
                                }
                            }
                            .buttonStyle(.plain)
                        }
                        NotaContesto("Aida mostra le attività del percorso. Non dà valutazioni cliniche.")
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 28)
            }
            .refreshable { await reload() }
            .simultaneousGesture(
                DragGesture(minimumDistance: 24)
                    .onChanged { v in
                        // Uno scorrimento laterale non deve aprire il passo su cui è iniziato.
                        if abs(v.translation.width) > 24, abs(v.translation.width) > abs(v.translation.height) { scorrimentoLaterale = true }
                    }
                    .onEnded { v in
                        if abs(v.translation.width) > 90, abs(v.translation.width) > abs(v.translation.height) * 2 {
                            passa(v.translation.width < 0 ? 1 : -1)
                        }
                        Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(250))
                            scorrimentoLaterale = false
                        }
                    }
            )
        }
        .velaBarraDiStato()
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(item: $appuntamentoAperto) { a in
            AppointmentDetailView(appointmentId: a.id, initial: a)
        }
        .sheet(item: $passoAperto) { step in
            StepDetailSheet(step: step) { a in appuntamentoAperto = a }
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .task(id: "\(session.currentSubject?.citizenId ?? "")-\(sync.reloadToken)") { await reload() }
    }

    private func reload() async { await model.load(subject: session.subjectHeader) }

    /// Passa al percorso accanto (scorrimento laterale).
    private func passa(_ verso: Int) {
        guard model.pathways.count > 1, let c = current, let i = model.pathways.firstIndex(of: c) else { return }
        let j = i + verso
        guard model.pathways.indices.contains(j) else { return }
        Haptics.selection()
        withAnimation(AidaMotion.morbida) { selected = model.pathways[j].id }
    }

    // MARK: Percorsi paralleli (titoli come segmenti: quello attivo ha il filo pieno sotto)

    private var segmenti: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .top, spacing: 26) {
                ForEach(model.pathways) { p in
                    let attivo = p.id == current?.id
                    Button {
                        Haptics.selection()
                        withAnimation(AidaMotion.morbida) { selected = p.id }
                    } label: {
                        Text(p.title)
                            .font(AidaFont.gruppo)
                            .foregroundStyle(attivo ? AidaColor.text : AidaColor.textTertiary)
                            .lineLimit(1)
                            .padding(.bottom, 12)
                            .frame(minHeight: 44, alignment: .bottom)
                            .overlay(alignment: .bottom) {
                                if attivo { FiloOrizzontale().matchedGeometryEffect(id: "segmento", in: ns) }
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(attivo ? [.isSelected] : [])
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -20)
        .accessibilityLabel("Percorsi in corso")
    }

    // MARK: Frase di riepilogo (niente anello, niente percentuali)

    private func conteggio(_ p: Pathway) -> String {
        let fatti = p.progress.completed
        let daFare = max(p.progress.total - fatti, 0)
        if daFare == 0 { return "Tutti i passi fatti." }
        let a = fatti == 1 ? "1 passo fatto" : "\(fatti) passi fatti"
        return "\(a) · \(daFare) da fare"
    }

    private func riepilogo(_ p: Pathway) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if model.pathways.count == 1 {
                Text(p.title).font(AidaFont.frase).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
            }
            Text(conteggio(p))
                .font(.body.weight(.semibold))
                .foregroundStyle(AidaColor.textSecondary)
                .contentTransition(.numericText())
            Text(p.assignedBy).font(.footnote).foregroundStyle(AidaColor.textTertiary)
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: Il filo

    private func filo(_ p: Pathway) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(p.steps.enumerated()), id: \.element.id) { i, step in
                RigaPasso(passo: step, ultimo: i == p.steps.count - 1, indice: i,
                          raggiuntoIlSeguente: i + 1 < p.steps.count && ["done", "current"].contains(p.steps[i + 1].status),
                          prossimo: p.steps.compactMap(\.appointment).first { $0.status != "cancelled" }) {
                    if !scorrimentoLaterale { passoAperto = step }
                } onAppuntamento: { a in
                    if !scorrimentoLaterale { appuntamentoAperto = a }
                }
            }
        }
        .transition(.opacity)
    }
}

// MARK: - Punto del filo

struct NodoPasso: View {
    let stato: String
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var pulsa = false

    var body: some View {
        ZStack {
            switch stato {
            case "done":
                Circle().fill(AidaColor.thread).frame(width: 14, height: 14)
            case "current":
                if !reduce {
                    Circle().stroke(AidaColor.thread, lineWidth: 2)
                        .frame(width: 16, height: 16)
                        .scaleEffect(pulsa ? 2.1 : 1)
                        .opacity(pulsa ? 0 : 0.8)
                }
                Circle().fill(AidaColor.accent).frame(width: 18, height: 18)
                Circle().fill(AidaColor.bg).frame(width: 6, height: 6)
            case "cancelled":
                Circle().fill(AidaColor.bg).frame(width: 14, height: 14)
                Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(AidaColor.textTertiary)
            default:
                Circle().fill(AidaColor.bg).frame(width: 14, height: 14)
                Circle().strokeBorder(AidaColor.thread.opacity(0.6), lineWidth: 2).frame(width: 14, height: 14)
            }
        }
        .frame(width: 24, height: 28)
        .onAppear {
            guard stato == "current", !reduce else { return }
            withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { pulsa = true }
        }
        .accessibilityHidden(true)
    }
}

// MARK: - Un passo lungo il filo

private struct RigaPasso: View {
    let passo: PathwayStep
    let ultimo: Bool
    let indice: Int
    /// Il tratto verso il passo seguente è pieno solo se quel passo è già stato raggiunto.
    var raggiuntoIlSeguente = false
    /// Il prossimo appuntamento del percorso: serve al passo di adesso quando non ne ha uno suo.
    var prossimo: Appointment? = nil
    var onApri: () -> Void
    var onAppuntamento: (Appointment) -> Void
    @State private var disegnato = false
    @Environment(\.aidaReduceMotion) private var reduce

    private var adesso: Bool { passo.status == "current" }

    var body: some View {
        contenuto
            .padding(.leading, 40)
            .padding(.bottom, ultimo ? 0 : (adesso ? 22 : 16))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(alignment: .topLeading) {
                VStack(spacing: 0) {
                    NodoPasso(stato: passo.status)
                    if !ultimo {
                        FiloVerticale(stile: raggiuntoIlSeguente ? .pieno : .tratteggiato, progresso: disegnato || reduce ? 1 : 0)
                    }
                }
                .frame(width: 24)
            }
            .passo(indice)
            .onAppear {
                withAnimation(reduce ? nil : AidaMotion.morbida.delay(0.15 + Double(min(indice, 8)) * 0.09)) { disegnato = true }
            }
    }

    private var dataBreve: String? {
        let d = AidaDate.parse(passo.occursAt) ?? passo.appointment.map(\.start)
        return d?.formatted(.dateTime.day().month(.abbreviated).locale(Locale(identifier: "it_IT")))
    }

    private var fraseVoce: String {
        switch passo.status {
        case "done": return "\(passo.title), fatto\(dataBreve.map { " il \($0)" } ?? "")."
        case "current":
            if let a = passo.appointment { return "\(passo.title), è il passo di adesso. \(a.fraseCompleta)." }
            return "\(passo.title), è il passo di adesso."
        case "cancelled": return "\(passo.title), annullato."
        default: return "\(passo.title), da fare\(dataBreve.map { ", previsto il \($0)" } ?? "")."
        }
    }

    @ViewBuilder private var contenuto: some View {
        if adesso {
            VStack(alignment: .leading, spacing: 10) {
                Text(passo.title)
                    .font(AidaFont.gruppo)
                    .foregroundStyle(AidaColor.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(minHeight: 28)
                    .accessibilityLabel(fraseVoce)
                    .accessibilityAddTraits(.isHeader)
                foglioAdesso
            }
        } else {
            Button { Haptics.tap(); onApri() } label: {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(passo.title)
                        .font(.body)
                        .strikethrough(passo.status == "cancelled")
                        .foregroundStyle(passo.status == "done" ? AidaColor.text : AidaColor.textSecondary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 8)
                    if let d = dataBreve {
                        Text(d).font(.footnote).monospacedDigit().foregroundStyle(AidaColor.textTertiary)
                    }
                }
                .frame(minHeight: 28)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(fraseVoce)
            .accessibilityHint("Apre i dettagli del passo")
        }
    }

    /// Il passo di adesso: l'unico espanso, con le sue azioni.
    private var foglioAdesso: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let a = passo.appointment {
                VStack(alignment: .leading, spacing: 3) {
                    Text("\(a.dateLabel.capFirst) · \(a.timeLabel)").font(.headline).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                    Text(a.site.name).font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                    ParolaStato(testo: a.parolaStato.testo, colore: a.parolaStato.colore).padding(.top, 4)
                }
                .accessibilityElement(children: .combine)
                FlowLayout(spacing: 8, lineSpacing: 8) {
                    PillolaAzione(testo: "Indicazioni") { Directions.open(name: a.site.name, address: a.site.address, lat: a.site.lat, lng: a.site.lng) }
                    PillolaAzione(testo: a.canConfirm ? "Conferma" : "Cosa portare") { onAppuntamento(a) }
                }
            } else {
                if let d = passo.description {
                    Text(d).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                }
                if let quando = passo.dateLabel {
                    Text(quando.capFirst).font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                }
                FlowLayout(spacing: 8, lineSpacing: 8) {
                    if let a = prossimo {
                        PillolaAzione(testo: a.canConfirm ? "Conferma" : "Vedi l'appuntamento") { onAppuntamento(a) }
                    }
                    PillolaAzione(testo: "Dettagli") { onApri() }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foglio()
    }
}

// MARK: - Dettaglio di un passo (foglio medio)

struct StepDetailSheet: View {
    let step: PathwayStep
    var onAppuntamento: (Appointment) -> Void
    @Environment(\.dismiss) private var dismiss

    private var stato: (String, Color) {
        switch step.status {
        case "done": return ("Fatto", AidaStatus.completed)
        case "current": return ("Adesso", AidaColor.accent)
        case "cancelled": return ("Annullato", AidaStatus.cancelled)
        default: return ("Da fare", AidaColor.textSecondary)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 8) {
                        ParolaStato(testo: stato.0, colore: stato.1)
                        Text(step.title).font(AidaFont.frase).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                        if let d = step.description {
                            Text(d).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    if let quando = step.appointment.map({ "\($0.dateLabel.capFirst) alle \($0.timeLabel)" }) ?? step.dateLabel?.capFirst {
                        InfoRow(title: "Quando", value: quando)
                    }
                    if let r = step.responsible { InfoRow(title: "Chi lo gestisce", value: r) }
                    if let info = step.adminInfo { InfoRow(title: "Informazioni pratiche", value: info) }
                    if step.actions.contains(where: { $0.kind == "contact" }) {
                        InfoRow(title: "La data", value: "La comunica la struttura, nei giorni feriali.")
                    }
                    if let doc = step.document {
                        VStack(spacing: 0) {
                            Linea()
                            NavigationLink { DocumentDetailView(documentId: doc.id) } label: { DocumentRow(doc: doc) }.buttonStyle(.plain)
                            Linea()
                        }
                    }
                    if let a = step.appointment, a.status != "cancelled" {
                        Button("Apri l'appuntamento") { dismiss(); onAppuntamento(a) }.buttonStyle(AidaSecondaryButtonStyle())
                    }
                    NotaContesto("Il percorso lo definiscono i professionisti: Aida non lo modifica.")
                }
                .padding(20)
            }
            .background(AidaColor.bg)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Chiudi") { dismiss() } } }
        }
    }
}
