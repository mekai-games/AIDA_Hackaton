import MapKit
import SwiftUI

// Dettaglio dell'appuntamento e cambio data.
// In alto data, ora e luogo molto grandi; poi quattro azioni; poi cosa portare; in fondo "Cambia data".

// MARK: - Modello

@MainActor
@Observable
final class AppointmentModel {
    var appointment: Appointment?
    var error: String?
    var busy = false
    var toast: String?
    var appenaConfermato = false

    func load(_ id: String, subject: String?) async {
        do {
            let r: AppointmentEnvelope = try await APIClient.shared.get("/me/appointments/\(id)", subject: subject)
            appointment = r.appointment
            error = nil
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }

    func confirm(subject: String?) async {
        guard let a = appointment else { return }
        busy = true; defer { busy = false }
        do {
            let r: AppointmentEnvelope = try await APIClient.shared.post("/me/appointments/\(a.id)/confirm", subject: subject)
            withAnimation(AidaMotion.viva) { appointment = r.appointment; appenaConfermato = true }
            toast = "Confermato"
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }

    func setReminder(_ on: Bool, subject: String?) async {
        guard let a = appointment else { return }
        struct B: Encodable { let enabled: Bool }
        do {
            let r: ReminderResponse = try await APIClient.shared.post("/me/appointments/\(a.id)/reminder", body: B(enabled: on), subject: subject)
            appointment = r.appointment
            if on { LocalNotifications.scheduleReminder(for: r.appointment) } else { LocalNotifications.cancelReminder(for: a.id) }
            toast = on ? "Ti avviso il giorno prima" : "Promemoria tolto"
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }

    func addToCalendar() async {
        guard let a = appointment else { return }
        switch await CalendarService.add(a) {
        case .added: toast = "Aggiunto al calendario"
        case .denied: error = "Per aggiungere l'appuntamento consenti l'accesso al calendario nelle Impostazioni."
        case .failed(let m): error = "Non sono riuscita ad aggiungere l'evento: \(m)"
        }
    }
}

// MARK: - Dettaglio

struct AppointmentDetailView: View {
    let appointmentId: String
    var initial: Appointment?
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @Environment(AppRouter.self) private var router
    @State private var model = AppointmentModel()
    @State private var cambioData = false
    @State private var accompagnatore = false
    @ScaledMetric(relativeTo: .largeTitle) private var cifra: CGFloat = 50
    @Environment(\.dynamicTypeSize) private var dynamicType

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    if let a = model.appointment ?? initial {
                        DelegateBanner()
                        testa(a)
                        if a.canConfirm { conferma }
                        luogo(a).passo(1)
                        azioni(a).passo(2)
                        cosaPortare(a).passo(3)
                        fondo(a).passo(4)
                    } else if let e = model.error {
                        RigaErrore(messaggio: e) { Task { await model.load(appointmentId, subject: session.subjectHeader) } }
                    } else {
                        FiloCaricamento(righe: 4)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 4)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle("Appuntamento")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(AidaColor.bg, for: .navigationBar)
        .confirmationToast($model.toast)
        .task(id: sync.reloadToken) {
            if model.appointment == nil, let initial { model.appointment = initial }
            await model.load(appointmentId, subject: session.subjectHeader)
        }
        .sheet(isPresented: $cambioData) {
            if let a = model.appointment {
                CambioDataSheet(appointment: a) { nuovo in
                    withAnimation(AidaMotion.viva) { model.appointment = nuovo }
                    model.toast = "Data cambiata"
                    sync.bump()
                }
            }
        }
        .sheet(isPresented: $accompagnatore) {
            SupportRequestSheet(initialKind: "accompagnamento", preselectedAppointment: model.appointment) {
                model.toast = "Richiesta inviata"
            }
        }
    }

    // MARK: Data, ora e stato

    private func testa(_ a: Appointment) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(a.title)
                .font(AidaFont.frase)
                .foregroundStyle(AidaColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            HStack(alignment: .center, spacing: 22) {
                Tessera(data: a.start, lato: 96, spunta: a.isConfirmed || model.appenaConfermato, attenuata: a.status == "cancelled")
                    .padding(.leading, 6)
                    .id(a.startsAt)
                    .transition(.asymmetric(insertion: .scale(scale: 0.7).combined(with: .opacity), removal: .opacity))
                VStack(alignment: .leading, spacing: 2) {
                    Text(a.timeLabel)
                        .font(.system(size: min(cifra, 72), weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(AidaColor.text)
                        .contentTransition(.numericText())
                    Text(a.dateLabel.capFirst)
                        .font(AidaFont.gruppo)
                        .foregroundStyle(AidaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                    ParolaStato(testo: a.parolaStato.testo, colore: a.parolaStato.colore)
                        .padding(.top, 4)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(a.fraseCompleta). \(a.parolaStato.testo).")
        }
    }

    private var conferma: some View {
        Button {
            Task { await model.confirm(subject: session.subjectHeader); sync.bump() }
        } label: {
            HStack(spacing: 10) {
                if model.busy { ProgressView().tint(AidaColor.accentContrast) }
                Text("Confermo")
            }
        }
        .buttonStyle(AidaPrimaryButtonStyle())
        .disabled(model.busy)
    }

    // MARK: Luogo con mappa piccola

    private func luogo(_ a: Appointment) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(a.site.name).font(AidaFont.gruppo).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                Text(a.site.address).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
            if let lat = a.site.lat, let lng = a.site.lng {
                let c = CLLocationCoordinate2D(latitude: lat, longitude: lng)
                Map(initialPosition: .region(MKCoordinateRegion(center: c, span: MKCoordinateSpan(latitudeDelta: 0.012, longitudeDelta: 0.012)))) {
                    Marker(a.site.name, coordinate: c).tint(AidaBrand.teal)
                }
                .frame(height: 132)
                .clipShape(RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        }
    }

    // MARK: Quattro azioni grandi

    /// Quattro azioni in fila; con i testi più grandi d'accessibilità tornano su due righe.
    @ViewBuilder private func azioni(_ a: Appointment) -> some View {
        let indicazioni = { Directions.open(name: a.site.name, address: a.site.address, lat: a.site.lat, lng: a.site.lng) }
        if dynamicType.isAccessibilitySize {
            Grid(horizontalSpacing: 12, verticalSpacing: 12) {
                GridRow {
                    AzioneGrande(titolo: "Indicazioni", simbolo: "arrow.triangle.turn.up.right.diamond", azione: indicazioni)
                    AzioneGrande(titolo: "Calendario", simbolo: "calendar.badge.plus") { Task { await model.addToCalendar() } }
                }
                GridRow {
                    AzioneGrande(titolo: "Chiama", simbolo: "phone") { Directions.call(a.site.phone) }
                    AzioneGrande(titolo: "Accompagnami", simbolo: "figure.2", persona: true) { accompagnatore = true }
                }
            }
        } else {
            HStack(alignment: .top, spacing: 4) {
                AzioneCompatta(titolo: "Indicazioni", simbolo: "arrow.triangle.turn.up.right.diamond", azione: indicazioni)
                AzioneCompatta(titolo: "Calendario", simbolo: "calendar.badge.plus", etichettaVoce: "Aggiungi al calendario") { Task { await model.addToCalendar() } }
                AzioneCompatta(titolo: "Chiama", simbolo: "phone", etichettaVoce: "Chiama la struttura") { Directions.call(a.site.phone) }
                AzioneCompatta(titolo: "Accompagnami", simbolo: "figure.2", etichettaVoce: "Chiedi un accompagnatore", persona: true) { accompagnatore = true }
            }
        }
    }

    // MARK: Cosa portare (tre righe)

    /// Le note dell'ente diventano al massimo tre righe brevi ("Porta A, B e C." → A / B / C).
    private func righeDaPortare(_ a: Appointment) -> [String] {
        let note = (a.adminNotes ?? "").replacingOccurrences(of: "\n", with: ". ")
        var frasi = note
            .components(separatedBy: ". ")
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: " .;")) }
            .filter { !$0.isEmpty }
        if frasi.count == 1, var unica = frasi.first {
            for inizio in ["Porta con te ", "Porta ", "Portare ", "Ricorda di portare "] where unica.hasPrefix(inizio) {
                unica = String(unica.dropFirst(inizio.count))
                break
            }
            var voci = unica.components(separatedBy: ", ")
            if let ultima = voci.last {
                for articolo in [" e il ", " e la ", " e lo ", " e gli ", " e le ", " e l'", " e un ", " e una "] {
                    if let r = ultima.range(of: articolo, options: .backwards) {
                        voci.removeLast()
                        voci.append(String(ultima[..<r.lowerBound]))
                        voci.append(String(ultima[r.lowerBound...].dropFirst(3)))
                        break
                    }
                }
            }
            if voci.count > 1 { frasi = voci.map { $0.trimmingCharacters(in: .whitespaces) } }
        }
        return Array(frasi.prefix(3)).map { $0.capFirst }
    }

    @ViewBuilder private func cosaPortare(_ a: Appointment) -> some View {
        let righe = righeDaPortare(a)
        if !righe.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                TitoloGruppo("Cosa portare")
                ForEach(righe, id: \.self) { r in
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Circle().fill(AidaColor.thread).frame(width: 7, height: 7).offset(y: -2).accessibilityHidden(true)
                        Text(r).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    // MARK: Promemoria, cambio data

    @ViewBuilder private func fondo(_ a: Appointment) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if a.canConfirm || a.canReschedule {
                Toggle(isOn: Binding(get: { a.reminderEnabled }, set: { v in Task { await model.setReminder(v, subject: session.subjectHeader) } })) {
                    Text("Avvisami il giorno prima").font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                }
                .tint(AidaColor.accent)
                .frame(minHeight: 48)
                Linea()
            }
            if let da = a.rescheduledFrom {
                Text("Prima era \(AidaDate.long(da)) alle \(AidaDate.time(da)).")
                    .font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
            }
            if let e = model.error { RigaErrore(messaggio: e) }
            if a.canReschedule {
                Button("Cambia data") { cambioData = true }.buttonStyle(AidaSecondaryButtonStyle())
            }
            NotaContesto("\(a.organization) · sede dimostrativa.")
        }
    }
}

// MARK: - Cambio data: tre proposte, riepilogo "Da… a…", conferma esplicita

struct CambioDataSheet: View {
    let appointment: Appointment
    var onDone: (Appointment) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(SessionStore.self) private var session
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var fascia = "tutte"
    @State private var proposte: [SlotOption] = []
    @State private var caricamento = true
    @State private var errore: String?
    @State private var scelta: SlotOption?
    @State private var salvataggio = false
    @State private var fatto = false
    @State private var mostraTutte = false

    private let fasce: [(chiave: String, nome: String)] = [
        ("tutte", "Qualsiasi"), ("mattina", "Mattina"), ("pomeriggio", "Pomeriggio"), ("sera", "Dopo le 17"), ("sabato", "Sabato"),
    ]

    var body: some View {
        NavigationStack {
            ZStack {
                AidaBackground()
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if let s = scelta { riepilogo(s) } else { elenco }
                    }
                    .padding(20)
                }
            }
            .navigationTitle("Cambia data")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Chiudi") { dismiss() }.disabled(salvataggio) }
            }
            .task(id: fascia) { await carica() }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(salvataggio)
    }

    // MARK: Elenco delle proposte

    @ViewBuilder private var elenco: some View {
        Text("Quando preferisci?")
            .font(AidaFont.frase)
            .foregroundStyle(AidaColor.text)
            .accessibilityAddTraits(.isHeader)
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(fasce, id: \.chiave) { f in
                    PillolaScelta(testo: f.nome, selezionata: fascia == f.chiave) { fascia = f.chiave; mostraTutte = false }
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -20)
        if caricamento {
            FiloCaricamento(righe: 3)
        } else if let errore {
            RigaErrore(messaggio: errore) { Task { await carica() } }
        } else if proposte.isEmpty {
            StatoVuoto(frase: "Nessuna data libera qui.", dettaglio: "Prova un'altra fascia.")
        } else {
            VStack(spacing: 12) {
                ForEach(Array(proposte.prefix(mostraTutte ? 9 : 3).enumerated()), id: \.element.id) { i, s in
                    Button {
                        Haptics.tap()
                        withAnimation(AidaMotion.morbida) { scelta = s }
                    } label: {
                        BigliettoProposta(proposta: s)
                    }
                    .buttonStyle(PressioneStyle())
                    .accessibilityHint("Mostra il riepilogo prima di spostare")
                    .passo(i)
                }
            }
            if proposte.count > 3, !mostraTutte {
                Button("Altre date") { withAnimation(AidaMotion.morbida) { mostraTutte = true } }
                    .buttonStyle(AidaTextButtonStyle())
                    .frame(maxWidth: .infinity)
            }
        }
        NotaContesto("L'appuntamento si sposta solo dopo la tua conferma.")
    }

    // MARK: Riepilogo "Da… a…"

    @ViewBuilder private func riepilogo(_ s: SlotOption) -> some View {
        Text(fatto ? "Fatto. Ti aspettiamo." : "Sposto l'appuntamento?")
            .font(AidaFont.frase)
            .foregroundStyle(AidaColor.text)
            .contentTransition(.opacity)
            .accessibilityAddTraits(.isHeader)

        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 18) {
                Tessera(data: appointment.start, lato: 64, attenuata: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Da").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary)
                    Text("\(appointment.dateLabel.capFirst), \(appointment.timeLabel)").font(.body).foregroundStyle(AidaColor.textSecondary).strikethrough(fatto)
                    Text(appointment.site.name).font(.subheadline).foregroundStyle(AidaColor.textTertiary)
                }
            }
            FiloVerticale(stile: fatto ? .pieno : .tratteggiato)
                .frame(width: 64, height: 34)
                .padding(.vertical, 6)
            HStack(spacing: 18) {
                Tessera(data: s.start, lato: 64, spunta: fatto)
                    .rotation3DEffect(.degrees(fatto && !reduce ? 360 : 0), axis: (x: 0, y: 1, z: 0))
                VStack(alignment: .leading, spacing: 2) {
                    Text("A").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary)
                    Text("\(AidaDate.long(s.startsAt).capFirst), \(AidaDate.time(s.startsAt))").font(.headline).foregroundStyle(AidaColor.text)
                    Text(s.siteName).font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                }
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foglio(raggio: AidaRadius.xl)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Da \(appointment.fraseCompleta) a \(AidaDate.long(s.startsAt)) alle \(AidaDate.time(s.startsAt)), \(s.siteName)")

        if let errore { RigaErrore(messaggio: errore) }

        if !fatto {
            VStack(spacing: 4) {
                Button {
                    Task { await salva(s) }
                } label: {
                    HStack(spacing: 10) {
                        if salvataggio { ProgressView().tint(AidaColor.accentContrast) }
                        Text("Sì, sposta")
                    }
                }
                .buttonStyle(AidaPrimaryButtonStyle())
                .disabled(salvataggio)
                Button("Non ora") { withAnimation(AidaMotion.morbida) { scelta = nil; errore = nil } }
                    .buttonStyle(AidaTextButtonStyle())
                    .disabled(salvataggio)
            }
            NotaContesto("Il posto di prima torna libero per un'altra persona.")
        }
    }

    // MARK: Rete

    private func carica() async {
        caricamento = true
        defer { caricamento = false }
        var q: [String: String] = [:]
        if fascia == "sabato" { q["saturday"] = "true" } else if fascia != "tutte" { q["period"] = fascia }
        // Un secondo tentativo silenzioso: un errore passeggero del servizio non deve arrivare alla persona.
        for tentativo in 0..<2 {
            do {
                let r: ItemsEnvelope<SlotOption> = try await APIClient.shared.get("/me/appointments/\(appointment.id)/alternatives", query: q, subject: session.subjectHeader)
                proposte = fascia == "sabato" ? r.items.filter(\.saturday) : r.items
                errore = nil
                return
            } catch {
                if tentativo == 0 { try? await Task.sleep(for: .milliseconds(700)); continue }
                errore = (error as? LocalizedError)?.errorDescription
            }
        }
    }

    private func salva(_ s: SlotOption) async {
        salvataggio = true
        defer { salvataggio = false }
        struct B: Encodable { let slotId: String; let confirm: Bool }
        do {
            let r: AppointmentEnvelope = try await APIClient.shared.post("/me/appointments/\(appointment.id)/reschedule", body: B(slotId: s.slotId, confirm: true), subject: session.subjectHeader)
            errore = nil
            Haptics.success()
            withAnimation(reduce ? .easeInOut(duration: AidaMotion.breve) : AidaMotion.viva) { fatto = true }
            try? await Task.sleep(for: .seconds(1.3))
            onDone(r.appointment)
            dismiss()
        } catch {
            errore = (error as? LocalizedError)?.errorDescription ?? "Il posto non è più libero. Scegli un'altra data."
            Haptics.error()
        }
    }
}
