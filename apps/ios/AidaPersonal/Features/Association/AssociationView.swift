import SwiftUI

// Associazione: una schermata sola, costruita attorno a una persona (il referente).
// Il corallo è la persona; lo stato delle richieste usa il filo: inviata, presa in carico, completata.

@MainActor
@Observable
final class AssociationModel {
    var data: AssociationViewResponse?
    var error: String?
    var toast: String?

    func load(subject: String?) async {
        do {
            let r: AssociationViewResponse = try await APIClient.shared.get("/me/association", subject: subject)
            withAnimation(AidaMotion.morbida) { data = r }
            error = nil
        } catch { if data == nil { self.error = (error as? LocalizedError)?.errorDescription } }
    }

    func join(_ activity: AssociationActivity, subject: String?) async {
        do {
            let _: OkResponse = try await APIClient.shared.post("/me/activities/\(activity.id)/join", subject: subject)
            toast = "Ci sei"
            await load(subject: subject)
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }

    func link(_ id: String, scopes: [String]) async {
        struct B: Encodable { let associationId: String; let scopes: [String] }
        do {
            let _: OkResponse = try await APIClient.shared.post("/me/association/link", body: B(associationId: id, scopes: scopes))
            toast = "Fatto"
            await load(subject: nil)
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }

    func unlink(_ id: String) async {
        struct B: Encodable { let associationId: String }
        do {
            let _: OkResponse = try await APIClient.shared.post("/me/association/unlink", body: B(associationId: id))
            toast = "Associazione scollegata"
            await load(subject: nil)
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }
}

extension SupportRequest {
    static let tappe = ["Inviata", "Presa in carico", "Completata"]
    static func raggiunte(_ stato: String) -> Int {
        switch stato {
        case "presa_in_carico": return 2
        case "completata": return 3
        default: return 1
        }
    }
}

struct AssociationView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @State private var model = AssociationModel()
    @State private var chiediAiuto = false
    @State private var condivisione = false
    @State private var daCollegare: DirectoryEntry?
    @State private var sceltaAssociazione = false
    @State private var attivitaScelta: AssociationActivity?

    private var isSelf: Bool { session.currentSubject?.isSelf ?? true }
    private var titolo: String {
        if let d = model.data, d.isLinked, let n = d.association?.name { return n }
        return "Associazione"
    }

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    HStack(alignment: .center, spacing: 10) {
                        BlurInText(text: titolo, font: AidaFont.titolo).foregroundStyle(AidaColor.text).id(titolo)
                        Spacer(minLength: 8)
                        SubjectPicker()
                    }
                    .padding(.top, 4)
                    DelegateBanner()
                    if let d = model.data {
                        if d.isLinked, let a = d.association { collegata(d, a) } else { nonCollegata(d) }
                        if let e = model.error { RigaErrore(messaggio: e) }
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
        .sheet(isPresented: $chiediAiuto) {
            SupportRequestSheet(associazione: model.data?.association?.name) {
                model.toast = "Richiesta inviata"
                Task { await reload() }
            }
        }
        .sheet(isPresented: $condivisione) {
            if let d = model.data, let m = d.membership {
                SharingSheet(title: "Cosa condividi", scopes: d.availableScopes, selected: Set(m.sharedScopes), confirmLabel: "Salva",
                             onConfirm: { s in Task { await model.link(m.associationId, scopes: Array(s)) } },
                             onRevoke: { Task { await model.unlink(m.associationId) } })
            }
        }
        .sheet(item: $daCollegare) { entry in
            SharingSheet(title: entry.name, scopes: model.data?.availableScopes ?? [], selected: ["contatti", "richieste_supporto"], confirmLabel: "Collega",
                         onConfirm: { s in Task { await model.link(entry.id, scopes: Array(s)) } }, onRevoke: nil)
        }
        .confirmationDialog("Quale associazione?", isPresented: $sceltaAssociazione, titleVisibility: .visible) {
            ForEach(model.data?.directory ?? []) { e in Button(e.name) { daCollegare = e } }
            Button("Non ora", role: .cancel) {}
        }
        .confirmationDialog(attivitaScelta.map { "Partecipi a \($0.title)?" } ?? "", isPresented: Binding(get: { attivitaScelta != nil }, set: { if !$0 { attivitaScelta = nil } }), titleVisibility: .visible, presenting: attivitaScelta) { act in
            Button("Sì, partecipo") { Task { await model.join(act, subject: session.subjectHeader) } }
            Button("Non ora", role: .cancel) {}
        } message: { act in
            Text("\(act.dateLabel.capFirst), \(act.location)")
        }
    }

    private func reload() async { await model.load(subject: session.subjectHeader) }

    // MARK: Collegata

    @ViewBuilder private func collegata(_ d: AssociationViewResponse, _ a: AssociationProfile) -> some View {
        referente(a).passo(0)

        if d.canRequestSupport {
            Button("Chiedi aiuto") { chiediAiuto = true }
                .buttonStyle(AidaPrimaryButtonStyle())
                .passo(1)
        }

        if !d.requests.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                TitoloGruppo(isSelf ? "Le tue richieste" : "Le richieste")
                ForEach(Array(d.requests.prefix(3).enumerated()), id: \.element.id) { i, r in
                    if i > 0 { Linea() }
                    richiesta(r)
                }
            }
            .passo(2)
        }

        if let campagne = d.campaigns, !campagne.isEmpty {
            GruppoCampagne(campagne: campagne).passo(3)
        }

        if let acts = a.activities, !acts.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                TitoloGruppo("Prossime attività")
                ForEach(Array(acts.prefix(3).enumerated()), id: \.element.id) { i, act in
                    if i > 0 { Linea() }
                    attivita(act, puoPartecipare: d.canRequestSupport)
                }
            }
            .passo(3)
        }

        if let posts = a.posts, !posts.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                TitoloGruppo("Novità")
                ForEach(Array(posts.prefix(2).enumerated()), id: \.element.id) { i, p in
                    if i > 0 { Linea() }
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(p.title).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        Text(AidaDate.relative(p.publishedAt)).font(.footnote).foregroundStyle(AidaColor.textTertiary)
                    }
                    .padding(.vertical, 10)
                    .accessibilityElement(children: .combine)
                    .accessibilityHint(p.body)
                }
            }
            .passo(4)
        }

        VStack(alignment: .leading, spacing: 0) {
            Linea()
            rigaVicino
            if isSelf {
                Linea()
                RigaPersona(titolo: "Cosa condividi", sottotitolo: "Mai i documenti sanitari") {
                    SimboloTondo(simbolo: "hand.raised")
                } onTap: {
                    condivisione = true
                }
            } else {
                NotaContesto("Solo \(session.currentSubject?.firstName ?? "la persona") può cambiare cosa condivide con l'associazione.")
                    .padding(.top, 6)
            }
        }
    }

    /// Il referente in una riga: la persona a cui ci si rivolge, con chiamata e messaggio a un tocco.
    private func referente(_ a: AssociationProfile) -> some View {
        let nome = a.referent?.name ?? a.name
        return HStack(spacing: 14) {
            Avatar(name: nome, size: 64)
            VStack(alignment: .leading, spacing: 2) {
                Text(nome).font(AidaFont.gruppo).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                if let ruolo = a.referent?.role {
                    Text(ruolo).font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityHint(a.hours ?? "")
            Spacer(minLength: 4)
            if a.phone != nil { BottoneTondo(simbolo: "phone", etichetta: "Chiama \(nome)") { Directions.call(a.phone) } }
            if a.email != nil { BottoneTondo(simbolo: "envelope", etichetta: "Scrivi a \(nome)") { Directions.mail(a.email) } }
        }
    }

    /// ASL e associazioni reali vicine (Mappe di Apple).
    private var rigaVicino: some View {
        NavigationLink { NearbyView() } label: {
            RigaEtichetta(titolo: "Vicino a te", sottotitolo: "ASL e associazioni") {
                SimboloTondo(simbolo: "map")
            }
        }
        .buttonStyle(.plain)
    }

    private func richiesta(_ r: SupportRequest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(r.kindLabel).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                Spacer(minLength: 8)
                Text(AidaDate.relative(r.createdAt)).font(.footnote).foregroundStyle(AidaColor.textTertiary)
            }
            if r.status == "annullata" {
                ParolaStato(testo: "Annullata", colore: AidaStatus.cancelled)
            } else {
                FiloStato(tappe: SupportRequest.tappe, raggiunte: SupportRequest.raggiunte(r.status), colore: AidaColor.human)
            }
            if let risposta = r.response {
                Text("\(r.assignedTo.map { "\($0): " } ?? "")\(risposta)")
                    .font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
            } else if let chi = r.assignedTo {
                Text("La segue \(chi).").font(.subheadline).foregroundStyle(AidaColor.textSecondary)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func attivita(_ act: AssociationActivity, puoPartecipare: Bool) -> some View {
        Button {
            guard !act.joined, puoPartecipare else { return }
            Haptics.tap()
            attivitaScelta = act
        } label: {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(Self.quandoBreve(act)).font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.accent).lineLimit(1)
                    Text(act.title).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text).multilineTextAlignment(.leading).lineLimit(2)
                }
                Spacer(minLength: 8)
                if act.joined {
                    ParolaStato(testo: "Ci sei", colore: AidaStatus.confirmed)
                } else if puoPartecipare {
                    Text("Partecipa").font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent)
                }
            }
            .padding(.vertical, 10)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityHint(act.joined ? "Partecipi già" : puoPartecipare ? "Tocca per partecipare" : "")
    }

    /// "Ven 4 dic · 10:00"
    private static func quandoBreve(_ act: AssociationActivity) -> String {
        guard let d = AidaDate.parse(act.startsAt) else { return act.dateLabel.capFirst }
        let giorno = "\(AidaDate.weekdayShort(d)) \(AidaDate.dayNumber(d)) \(AidaDate.monthShort(d).lowercased())".replacingOccurrences(of: ".", with: "")
        return "\(giorno) · \(AidaDate.time(act.startsAt))"
    }

    // MARK: Non collegata

    @ViewBuilder private func nonCollegata(_ d: AssociationViewResponse) -> some View {
        if isSelf {
            StatoVuoto(
                frase: "Nessuna associazione collegata.",
                dettaglio: "I volontari ti accompagnano agli appuntamenti.",
                azione: d.directory.isEmpty ? nil : "Collega un'associazione",
                onAzione: d.directory.isEmpty ? nil : {
                    if d.directory.count == 1 { daCollegare = d.directory.first } else { sceltaAssociazione = true }
                }
            )
            if let campagne = d.campaigns, !campagne.isEmpty { GruppoCampagne(campagne: campagne) }
            VStack(spacing: 0) { Linea(); rigaVicino }
            NotaContesto("Scegli tu cosa condividere. Puoi scollegarla quando vuoi.")
        } else {
            StatoVuoto(frase: "\(session.currentSubject?.firstName ?? "Questa persona") non ha un'associazione collegata.")
            if let campagne = d.campaigns, !campagne.isEmpty { GruppoCampagne(campagne: campagne) }
        }
    }
}

// MARK: - Cosa condividi (consenso esplicito, lista di sistema)

struct SharingSheet: View {
    let title: String
    let scopes: [ScopeOption]
    @State var selected: Set<String>
    let confirmLabel: String
    var onConfirm: (Set<String>) -> Void
    var onRevoke: (() -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var confirmRevoke = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ForEach(scopes) { s in
                        Toggle(isOn: Binding(get: { selected.contains(s.key) }, set: { on in if on { selected.insert(s.key) } else { selected.remove(s.key) } })) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(s.label).font(.body)
                                if let d = s.description { Text(d).font(.footnote).foregroundStyle(AidaColor.textSecondary) }
                            }
                        }
                        .tint(AidaColor.accent)
                        .disabled(s.key == "contatti")
                    }
                } header: {
                    Text("L'associazione può vedere")
                } footer: {
                    Text("Nome e recapito servono al referente per richiamarti. I documenti sanitari non si condividono mai.")
                }
                Section {
                    Button(confirmLabel) { onConfirm(selected.union(["contatti"])); dismiss() }
                        .font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                if let onRevoke {
                    Section {
                        Button("Scollega l'associazione", role: .destructive) { confirmRevoke = true }
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .confirmationDialog("Scollego l'associazione?", isPresented: $confirmRevoke, titleVisibility: .visible) {
                                Button("Sì, scollega", role: .destructive) { onRevoke(); dismiss() }
                                Button("Non ora", role: .cancel) {}
                            } message: { Text("Non riceverà più nuove informazioni su di te.") }
                    }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Chiudi") { dismiss() } } }
        }
        .presentationDragIndicator(.visible)
    }
}

// MARK: - Chiedi aiuto: tre scelte grandi, un riepilogo, "Invia"

struct SupportRequestSheet: View {
    /// Se indicato, salta la scelta e apre direttamente il riepilogo (es. "Chiedi un accompagnatore").
    var initialKind: String? = nil
    var preselectedAppointment: Appointment? = nil
    var associazione: String? = nil
    var onSent: () -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @State private var tipo: String?
    @State private var nota = ""
    @State private var appuntamenti: [Appointment] = []
    @State private var appuntamento: Appointment?
    @State private var invio = false
    @State private var errore: String?
    @State private var destinatario: String?

    private struct Scelta: Identifiable {
        let id: String
        let titolo: String
        let simbolo: String
        let frase: String
    }

    private let scelte: [Scelta] = [
        Scelta(id: "accompagnamento", titolo: "Qualcuno che mi accompagni", simbolo: "figure.2", frase: "Chiedo un accompagnamento"),
        Scelta(id: "organizzativo", titolo: "Aiuto con una prenotazione", simbolo: "calendar", frase: "Chiedo aiuto con una prenotazione"),
        Scelta(id: "contatto_referente", titolo: "Vorrei una telefonata", simbolo: "phone", frase: "Chiedo una telefonata dal referente"),
    ]

    private var scelta: Scelta? { scelte.first { $0.id == tipo } }

    var body: some View {
        NavigationStack {
            ZStack {
                AidaBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if let s = scelta { riepilogo(s) } else { domanda }
                    }
                    .padding(20)
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Chiudi") { dismiss() }.disabled(invio) }
            }
            .task {
                if tipo == nil { tipo = initialKind }
                appuntamento = preselectedAppointment
                if let r: ItemsEnvelope<Appointment> = try? await APIClient.shared.get("/me/appointments", subject: session.subjectHeader) {
                    appuntamenti = r.items.filter { $0.start > .now && $0.status != "cancelled" }.sorted { $0.start < $1.start }
                    if appuntamento == nil { appuntamento = appuntamenti.first }
                }
                if associazione == nil, let v: AssociationViewResponse = try? await APIClient.shared.get("/me/association", subject: session.subjectHeader) {
                    destinatario = v.association?.name
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(invio)
    }

    // MARK: Primo tocco: di cosa hai bisogno

    @ViewBuilder private var domanda: some View {
        Text("Di cosa hai bisogno?")
            .font(AidaFont.frase)
            .foregroundStyle(AidaColor.text)
            .accessibilityAddTraits(.isHeader)
        VStack(spacing: 12) {
            ForEach(Array(scelte.enumerated()), id: \.element.id) { i, s in
                Button {
                    Haptics.tap()
                    withAnimation(AidaMotion.morbida) { tipo = s.id }
                } label: {
                    HStack(spacing: 16) {
                        Image(systemName: s.simbolo)
                            .font(.title2.weight(.medium))
                            .foregroundStyle(AidaColor.humanText)
                            .frame(width: 56, height: 56)
                            .background(AidaColor.humanSoft, in: Circle())
                            .accessibilityHidden(true)
                        Text(s.titolo).font(.title3.weight(.semibold)).foregroundStyle(AidaColor.text).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary).accessibilityHidden(true)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, minHeight: 88, alignment: .leading)
                    .foglio(raggio: AidaRadius.xl)
                }
                .buttonStyle(PressioneStyle())
                .passo(i)
            }
        }
        NotaContesto("La richiesta arriva al referente dell'associazione, non a un medico.")
    }

    // MARK: Secondo tocco: riepilogo e invio

    private func messaggio(_ s: Scelta) -> String {
        var base = s.frase
        if s.id != "contatto_referente", let a = appuntamento {
            base += " per l'appuntamento di \(a.dateLabel) alle \(a.timeLabel)"
        }
        base += "."
        let extra = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        return extra.isEmpty ? base : "\(base) \(extra)"
    }

    @ViewBuilder private func riepilogo(_ s: Scelta) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let nome = associazione ?? destinatario {
                Text("A \(nome)").font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.humanText)
            }
            Text("\(s.frase).")
                .font(AidaFont.frase)
                .foregroundStyle(AidaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        }

        if s.id != "contatto_referente", let a = appuntamento {
            VStack(alignment: .leading, spacing: 8) {
                BigliettoAppuntamento(appuntamento: a, compatto: true)
                HStack(spacing: 4) {
                    if appuntamenti.count > 1 {
                        Menu {
                            ForEach(appuntamenti) { altro in
                                Button("\(altro.dateLabel.capFirst), \(altro.timeLabel)") { appuntamento = altro }
                            }
                        } label: {
                            Text("Un altro appuntamento").font(.subheadline.weight(.semibold)).frame(minHeight: 44)
                        }
                    }
                    Spacer(minLength: 0)
                    Button("Senza appuntamento") { withAnimation(AidaMotion.morbida) { appuntamento = nil } }
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: 44)
                }
                .foregroundStyle(AidaColor.accent)
            }
        }

        TextField("Vuoi aggiungere qualcosa? Non serve.", text: $nota, axis: .vertical)
            .lineLimit(2...4)
            .font(.body)
            .padding(16)
            .background(AidaColor.surface, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
            .accessibilityLabel("Nota facoltativa")

        if let errore { RigaErrore(messaggio: errore) }

        VStack(spacing: 4) {
            Button {
                Task { await invia(s) }
            } label: {
                HStack(spacing: 10) {
                    if invio { ProgressView().tint(AidaColor.accentContrast) }
                    Text("Invia")
                }
            }
            .buttonStyle(AidaPrimaryButtonStyle())
            .disabled(invio)
            if initialKind == nil {
                Button("Indietro") { withAnimation(AidaMotion.morbida) { tipo = nil; errore = nil } }
                    .buttonStyle(AidaTextButtonStyle())
                    .disabled(invio)
            }
        }
        NotaContesto("L'associazione vede solo data, ora e sede. Non scrivere informazioni sulla salute.")
    }

    private func invia(_ s: Scelta) async {
        invio = true
        defer { invio = false }
        struct B: Encodable { let kind: String; let message: String; let appointmentId: String?; let preferredTime: String? }
        do {
            let _: SupportCreated = try await APIClient.shared.post(
                "/me/support-requests",
                body: B(kind: s.id, message: messaggio(s), appointmentId: s.id == "contatto_referente" ? nil : appuntamento?.id, preferredTime: nil),
                subject: session.subjectHeader
            )
            sync.bump()
            onSent()
            dismiss()
        } catch {
            errore = (error as? LocalizedError)?.errorDescription ?? "Non sono riuscita a inviare. Riprova."
            Haptics.error()
        }
    }
}
