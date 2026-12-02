import MapKit
import SwiftUI

// Eventi: si parte da cosa interessa (il tema), si vede dove e quando, si apre l'evento.
// Chi lo organizza è un dettaglio della scheda evento. Mappa ed elenco mostrano gli stessi eventi:
// l'elenco è l'alternativa completa per VoiceOver.

struct EventsView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @Environment(AppRouter.self) private var router
    @State private var model = EventsModel()
    @State private var luogo: Luogo?
    @State private var aperto: PreventionEvent?
    @State private var camera: MapCameraPosition = .automatic

    /// Un segnaposto per luogo (coordinate arrotondate): un punto con il numero, non decine di puntini.
    struct Luogo: Identifiable, Hashable {
        let id: String
        let lat: Double
        let lng: Double
        let name: String
        let events: [PreventionEvent]
    }

    private var luoghi: [Luogo] {
        var groups: [String: [PreventionEvent]] = [:]
        var order: [String] = []
        for e in model.items {
            guard let c = e.coordinate else { continue }
            let k = String(format: "%.4f,%.4f", c.lat, c.lng)
            if groups[k] == nil { order.append(k) }
            groups[k, default: []].append(e)
        }
        return order.compactMap { k in
            guard let evs = groups[k], let c = evs.first?.coordinate else { return nil }
            return Luogo(id: k, lat: c.lat, lng: c.lng, name: evs.first?.place.name ?? "", events: evs)
        }
    }

    var body: some View {
        ZStack {
            AidaBackground()
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .center, spacing: 10) {
                    BlurInText(text: "Eventi", font: AidaFont.titolo).foregroundStyle(AidaColor.text)
                    Spacer(minLength: 8)
                    SubjectPicker()
                }
                .padding(.horizontal, 20)
                .padding(.top, 4)
                DelegateBanner().padding(.horizontal, 20)
                temi
                if let e = model.error, model.list == nil {
                    RigaErrore(messaggio: e) { Task { await reload() } }.padding(.horizontal, 20)
                    Spacer()
                } else if model.list == nil {
                    FiloCaricamento(righe: 4).padding(.horizontal, 20)
                    Spacer()
                } else if model.items.isEmpty {
                    StatoVuoto(frase: "Nessun evento disponibile.", dettaglio: model.topic == nil ? "Quando enti e associazioni pubblicano nuovi eventi li trovi qui." : "Prova con un altro tema.")
                        .padding(.horizontal, 20)
                    Spacer()
                } else {
                    Picker("Vista", selection: Binding(get: { model.mode }, set: { m in withAnimation(AidaMotion.morbida) { model.mode = m } })) {
                        Text("Mappa").tag(EventsModel.Mode.map)
                        Text("Elenco").tag(EventsModel.Mode.list)
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 20)
                    if model.mode == .map { mappa } else { elenco(model.items) }
                }
            }
        }
        .velaBarraDiStato()
        .toolbar(.hidden, for: .navigationBar)
        .confirmationToast($model.toast)
        .task(id: "\(session.currentSubject?.citizenId ?? "")-\(sync.reloadToken)") { await reload() }
        .navigationDestination(item: $aperto) { e in
            EventDetailView(event: e) { msg in
                model.toast = msg
                Task { await reload() }
            }
        }
        .onChange(of: router.eventoDaAprire) { _, e in
            guard let e else { return }
            router.eventoDaAprire = nil
            aperto = e
        }
        .onAppear {
            if let e = router.eventoDaAprire { router.eventoDaAprire = nil; aperto = e }
        }
    }

    private func reload() async { await model.reload(subject: session.subjectHeader) }

    // MARK: Temi

    private var temi: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip(nil, "Tutti")
                ForEach(model.list?.topics ?? []) { t in chip(t.key, t.label) }
            }
            .padding(.horizontal, 20)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Temi")
    }

    private func chip(_ key: String?, _ label: String) -> some View {
        let on = model.topic == key
        return Button {
            Haptics.selection()
            withAnimation(AidaMotion.morbida) {
                model.topic = key
                luogo = nil
                camera = .automatic
            }
        } label: {
            Text(label)
                .font(.subheadline.weight(on ? .semibold : .medium))
                .foregroundStyle(on ? AidaColor.accentContrast : AidaColor.text)
                .padding(.horizontal, 14)
                .frame(minHeight: 40)
                .background(on ? AidaColor.accent : AidaColor.surface, in: Capsule())
                .overlay(Capsule().strokeBorder(on ? Color.clear : AidaColor.line))
        }
        .buttonStyle(PressioneStyle())
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }

    // MARK: Mappa

    private var mappa: some View {
        VStack(spacing: 0) {
            Map(position: $camera) {
                ForEach(luoghi) { l in
                    Annotation(l.name, coordinate: CLLocationCoordinate2D(latitude: l.lat, longitude: l.lng)) {
                        Button {
                            Haptics.tap()
                            withAnimation(AidaMotion.morbida) { luogo = luogo?.id == l.id ? nil : l }
                        } label: {
                            segnaposto(l, attivo: luogo?.id == l.id)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(l.name), \(l.events.count) \(l.events.count == 1 ? "evento" : "eventi")")
                    }
                }
            }
            .mapStyle(.standard(pointsOfInterest: .excludingAll))
            .clipShape(RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
            .padding(.horizontal, 20)
            .frame(maxHeight: .infinity)

            let mostrati = luogo?.events ?? model.items
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(luogo?.name ?? "Prossimi eventi").font(AidaFont.gruppo).foregroundStyle(AidaColor.text).lineLimit(1)
                    Spacer()
                    if luogo != nil {
                        Button("Tutti") { withAnimation(AidaMotion.morbida) { luogo = nil } }.font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent)
                    }
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(mostrati.prefix(12)) { e in tessera(e) }
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 12)
                }
                .padding(.horizontal, -20)
            }
            .padding(.horizontal, 20)
            .padding(.top, 14)
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func segnaposto(_ l: Luogo, attivo: Bool) -> some View {
        let simbolo = l.events.count == 1 ? l.events[0].symbol : nil
        return ZStack {
            Circle().fill(attivo ? AidaColor.accent : AidaColor.thread)
            if let simbolo {
                Image(systemName: simbolo).font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
            } else {
                Text("\(l.events.count)").font(.system(size: 14, weight: .bold, design: .rounded)).foregroundStyle(.white)
            }
        }
        .frame(width: attivo ? 40 : 34, height: attivo ? 40 : 34)
        .overlay(Circle().strokeBorder(.white, lineWidth: 3))
        .shadow(color: .black.opacity(0.18), radius: 4, y: 2)
        .frame(minWidth: 44, minHeight: 44)
        .contentShape(Rectangle())
    }

    @ScaledMetric(relativeTo: .headline) private var larghezza: CGFloat = 232

    private func tessera(_ e: PreventionEvent) -> some View {
        Button { Haptics.tap(); aperto = e } label: {
            VStack(alignment: .leading, spacing: 6) {
                Text(e.whenShort).font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.accent).lineLimit(1)
                Text(e.title).font(.headline).foregroundStyle(AidaColor.text).multilineTextAlignment(.leading).lineLimit(2)
                Text(e.place.name).font(.footnote).foregroundStyle(AidaColor.textSecondary).lineLimit(1)
                if e.isMine {
                    ParolaStato(testo: e.me.appointmentId != nil ? "Prenotato" : "Ci sei", colore: AidaStatus.confirmed)
                } else {
                    Text(e.availability.label).font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.text)
                }
            }
            .padding(16)
            .frame(width: larghezza, alignment: .topLeading)
            .campoQuiete()
        }
        .buttonStyle(PressioneStyle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Apre l'evento")
    }

    // MARK: Elenco

    private func elenco(_ items: [PreventionEvent]) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.id) { i, e in
                    if i > 0 { Linea() }
                    riga(e)
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 28)
        }
        .refreshable { await reload() }
    }

    private func riga(_ e: PreventionEvent) -> some View {
        Button { Haptics.tap(); aperto = e } label: {
            HStack(alignment: .top, spacing: 14) {
                SimboloTondo(simbolo: e.symbol, size: 44)
                VStack(alignment: .leading, spacing: 3) {
                    Text("\(e.topicLabel) · \(e.whenShort)").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.accent)
                    Text(e.title).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Text(e.onlineURL != nil ? "Online" : e.place.name).font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                    if e.isMine {
                        ParolaStato(testo: e.me.appointmentId != nil ? "Prenotato" : "Ci sei", colore: AidaStatus.confirmed).padding(.top, 2)
                    } else {
                        Text(e.availability.label).font(.subheadline).foregroundStyle(AidaColor.text).padding(.top, 2)
                    }
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary).padding(.top, 4)
            }
            .padding(.vertical, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }
}
