import MapKit
import SwiftUI

// Scheda evento: cosa, quando, dove, a chi è rivolto, quanti posti; poi l'azione giusta per l'iter
// (scegli un orario · partecipo · aggiungi al calendario). Chi organizza sta in fondo: è un dettaglio.

struct EventDetailView: View {
    let event: PreventionEvent
    var onChange: (String) -> Void = { _ in }
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @Environment(AppRouter.self) private var router
    @State private var detail: PreventionEventDetail?
    @State private var error: String?
    @State private var toast: String?
    @State private var scegliOrario = false
    @State private var confermaIscrizione = false
    @State private var condividi = false
    @State private var busy = false

    private var e: PreventionEvent { detail?.event ?? event }
    private var isSelf: Bool { session.currentSubject?.isSelf ?? true }
    private var nome: String { session.currentSubject?.firstName ?? "la persona" }

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    intestazione.passo(0)
                    luogo.passo(1)
                    if let a = e.audience { blocco("A chi è rivolto", a).passo(2) }
                    if !e.description.isEmpty { blocco("Di cosa si tratta", e.description).passo(3) }
                    azione.passo(4)
                    if let error { RigaErrore(messaggio: error) }
                    organizzatore.passo(5)
                    NotaContesto("Aida non valuta se un esame è adatto a te: per dubbi personali chiedi al medico di famiglia.")
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 32)
            }
            .refreshable { await carica() }
        }
        .navigationTitle(e.topicLabel)
        .navigationBarTitleDisplayMode(.inline)
        .confirmationToast($toast)
        .task(id: "\(event.id)-\(session.currentSubject?.citizenId ?? "")") { await carica() }
        .sheet(isPresented: $scegliOrario) {
            SlotPickerSheet(event: e, days: detail?.days ?? []) { r in
                let msg = r.moved ? "Appuntamento spostato" : "Prenotato"
                toast = msg
                onChange(msg)
                sync.bump()
                Task { await carica() }
            }
        }
        .sheet(isPresented: $confermaIscrizione) { iscrizioneSheet }
    }

    private func carica() async {
        do {
            let d = try await EventsModel.detail(event.id, subject: session.subjectHeader)
            withAnimation(AidaMotion.morbida) { detail = d }
            error = nil
        } catch { if detail == nil { self.error = (error as? LocalizedError)?.errorDescription } }
    }

    // MARK: Intestazione

    private var intestazione: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("\(e.kindLabel) · \(e.topicLabel)").font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent)
            Text(e.title).font(AidaFont.frase).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
            Text(e.dateLabel.capFirst).font(AidaFont.testoGrande).foregroundStyle(AidaColor.text)
            if e.isMine {
                ParolaStato(testo: e.me.appointmentId != nil ? (isSelf ? "Hai un appuntamento" : "\(nome) ha un appuntamento") : (isSelf ? "Sei iscritta" : "\(nome) è iscritta"), colore: AidaStatus.confirmed)
            } else {
                Text(e.availability.label).font(.body.weight(.semibold)).foregroundStyle(e.availability.available ? AidaColor.text : AidaColor.textSecondary)
            }
        }
        .accessibilityElement(children: .combine)
        .padding(.top, 8)
    }

    // MARK: Luogo

    @ViewBuilder private var luogo: some View {
        if let url = e.onlineURL {
            VStack(alignment: .leading, spacing: 12) {
                Label("Evento online", systemImage: "video").font(AidaFont.gruppo).foregroundStyle(AidaColor.text)
                Link(destination: url) { Label("Apri il collegamento", systemImage: "arrow.up.right.square") }
                    .buttonStyle(AidaSecondaryButtonStyle())
            }
        } else {
            luogoFisico
        }
    }

    private var luogoFisico: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(e.place.name).font(AidaFont.gruppo).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                if let a = e.place.address, a != e.place.name { Text(a).font(.body).foregroundStyle(AidaColor.textSecondary) }
            }
            .accessibilityElement(children: .combine)
            if let c = e.coordinate {
                let coord = CLLocationCoordinate2D(latitude: c.lat, longitude: c.lng)
                Map(initialPosition: .region(MKCoordinateRegion(center: coord, span: MKCoordinateSpan(latitudeDelta: 0.012, longitudeDelta: 0.012)))) {
                    Marker(e.place.name, systemImage: e.symbol, coordinate: coord).tint(AidaBrand.teal)
                }
                .frame(height: 132)
                .clipShape(RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                Button {
                    Haptics.tap()
                    Directions.open(name: e.place.name, address: e.place.address ?? e.place.name, lat: c.lat, lng: c.lng)
                } label: { Label("Indicazioni", systemImage: "arrow.triangle.turn.up.right.diamond") }
                    .buttonStyle(AidaSecondaryButtonStyle())
            }
        }
    }

    private func blocco(_ titolo: String, _ testo: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            TitoloGruppo(titolo)
            Text(testo).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Azione dell'iter

    @ViewBuilder private var azione: some View {
        switch e.participation {
        case "posto":
            if e.availability.available || e.me.appointmentId != nil {
                Button {
                    Haptics.tap()
                    scegliOrario = true
                } label: { Text(e.me.appointmentId != nil ? "Scegli un altro orario" : "Scegli giorno e ora") }
                    .buttonStyle(AidaPrimaryButtonStyle())
                    .disabled(detail == nil || !(e.availability.available))
                Text(e.me.appointmentId != nil
                     ? "Hai già un appuntamento qui: puoi spostarlo su un altro orario libero."
                     : "Se hai già un appuntamento per lo stesso esame, lo spostiamo: non ne avrai due.")
                    .font(.footnote).foregroundStyle(AidaColor.textSecondary)
            } else {
                NotaContesto("I posti sono esauriti. Controlla gli altri eventi dello stesso tema.")
            }
        case "iscrizione":
            if e.me.registered {
                Button(role: .destructive) {
                    Task { await annullaIscrizione() }
                } label: { Text(isSelf ? "Non partecipo più" : "Annulla l'iscrizione di \(nome)") }
                    .buttonStyle(AidaSecondaryButtonStyle())
                    .disabled(busy)
                calendario
            } else if e.availability.available {
                Button {
                    Haptics.tap()
                    condividi = false
                    confermaIscrizione = true
                } label: { Text(isSelf ? "Partecipo" : "Iscrivi \(nome)") }
                    .buttonStyle(AidaPrimaryButtonStyle())
            } else {
                NotaContesto("I posti sono esauriti.")
            }
        default:
            Text("Ingresso libero: non serve iscriversi.").font(.body).foregroundStyle(AidaColor.text)
            calendario
        }
    }

    private var calendario: some View {
        Button {
            Task {
                switch await CalendarService.add(e) {
                case .added: toast = "Aggiunto al calendario"
                case .denied: error = "Per aggiungere l'evento consenti l'accesso al calendario nelle Impostazioni."
                case .failed(let m): error = "Non sono riuscita ad aggiungere l'evento: \(m)"
                }
            }
        } label: { Label("Aggiungi al calendario", systemImage: "calendar.badge.plus") }
            .buttonStyle(AidaSecondaryButtonStyle())
    }

    // MARK: Iscrizione con consenso facoltativo

    private var organizzatoreAssociazione: Bool { e.organizer.kind == "association" }

    private var iscrizioneSheet: some View {
        NavigationStack {
            Form {
                Section {
                    Text(e.title).font(.headline)
                    Text("\(e.dateLabel.capFirst) · \(e.place.name)").font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                }
                if organizzatoreAssociazione {
                    Section {
                        Toggle("Lascia nome e telefono a \(e.organizer.name) per un ricontatto", isOn: $condividi)
                    } footer: {
                        Text("Facoltativo. Se non lo attivi, \(e.organizer.name) vede solo quante persone partecipano. Nessun dato sanitario viene condiviso.")
                    }
                }
            }
            .navigationTitle(isSelf ? "Partecipi?" : "Iscrivi \(nome)?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Non ora") { confermaIscrizione = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Conferma") { Task { await iscrivi() } }.disabled(busy)
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func iscrivi() async {
        busy = true
        defer { busy = false }
        do {
            try await EventsModel.register(e.id, shareContact: organizzatoreAssociazione && condividi, subject: session.subjectHeader)
            Haptics.success()
            confermaIscrizione = false
            toast = "Ci sei"
            onChange("Iscrizione confermata")
            await carica()
        } catch {
            Haptics.error()
            confermaIscrizione = false
            self.error = (error as? LocalizedError)?.errorDescription
        }
    }

    private func annullaIscrizione() async {
        busy = true
        defer { busy = false }
        do {
            try await EventsModel.unregister(e.id, subject: session.subjectHeader)
            toast = "Iscrizione annullata"
            onChange("Iscrizione annullata")
            await carica()
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }

    // MARK: Organizzatore (dettaglio)

    private var organizzatore: some View {
        VStack(alignment: .leading, spacing: 8) {
            Linea()
            HStack(spacing: 12) {
                SimboloTondo(simbolo: organizzatoreAssociazione ? "person.2" : "building.2", size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Organizzato da").font(.footnote).foregroundStyle(AidaColor.textTertiary)
                    Text(e.organizer.name).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                }
            }
            .accessibilityElement(children: .combine)
            if organizzatoreAssociazione {
                Button("Associazione e richieste di aiuto") { router.mostraAssociazione() }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AidaColor.accent)
            }
        }
    }
}
