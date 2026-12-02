import CoreLocation
import MapKit
import SwiftUI

// Vicino a te: ASL, consultori e associazioni reali intorno alla persona, dalle Mappe di Apple.
// Non sono collegati ad Aida: lo dice una nota, una volta sola. Nessun dato lascia il telefono verso il server di Aida.

// MARK: - Posizione (solo mentre l'app è in uso)

@MainActor
@Observable
final class Posizione: NSObject, CLLocationManagerDelegate {
    var coordinata: CLLocationCoordinate2D?
    var negata = false
    var pronta = false
    private let manager = CLLocationManager()

    func chiedi() {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        valuta(manager.authorizationStatus)
    }

    private func valuta(_ stato: CLAuthorizationStatus) {
        switch stato {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: negata = true; pronta = true
        default: negata = false; manager.requestLocation()
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        let s = m.authorizationStatus
        Task { @MainActor in self.valuta(s) }
    }

    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let c = locations.last?.coordinate else { return }
        Task { @MainActor in self.coordinata = c; self.pronta = true }
    }

    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.pronta = true }
    }
}

// MARK: - Luoghi

enum CategoriaLuogo: String, CaseIterable, Identifiable {
    case tutti, asl, consultori, associazioni
    var id: String { rawValue }

    var nome: String {
        switch self {
        case .tutti: return "Tutti"
        case .asl: return "ASL"
        case .consultori: return "Consultori"
        case .associazioni: return "Associazioni"
        }
    }

    var simbolo: String {
        switch self {
        case .tutti, .asl: return "cross.case"
        case .consultori: return "stethoscope"
        case .associazioni: return "person.2"
        }
    }

    /// Ricerche fatte alle Mappe per ogni categoria.
    var ricerche: [String] {
        switch self {
        case .tutti: return []
        case .asl: return ["ASL", "Casa della Comunità", "CUP prenotazioni sanitarie"]
        case .consultori: return ["Consultorio familiare"]
        case .associazioni: return ["Associazione di volontariato sanitario", "LILT", "Croce Rossa"]
        }
    }

    /// Le associazioni sono persone (volontari): corallo. Il resto è un servizio: verde.
    var colore: Color {
        switch self {
        case .associazioni: return AidaColor.human
        case .consultori: return AidaColor.thread
        default: return AidaBrand.teal
        }
    }
}

struct Luogo: Identifiable, Equatable {
    let id: String
    let nome: String
    let indirizzo: String
    let telefono: String?
    let coordinata: CLLocationCoordinate2D
    let metri: Double
    let categoria: CategoriaLuogo

    static func == (a: Luogo, b: Luogo) -> Bool { a.id == b.id }

    var distanza: String {
        if metri < 1000 { return "\(Int((metri / 50).rounded() * 50)) m" }
        return (metri / 1000).formatted(.number.precision(.fractionLength(1)).locale(Locale(identifier: "it_IT"))) + " km"
    }
}

@MainActor
@Observable
final class NearbyModel {
    var luoghi: [Luogo] = []
    var cercando = false
    var errore: String?
    private(set) var centro: CLLocationCoordinate2D?
    private static let esclusi = ["scuola", "corso", "istituto di formazione", "studio", "hotel", "negozio", "shop", "ristorante", "bar "]

    func cerca(intorno c: CLLocationCoordinate2D) async {
        centro = c
        cercando = true
        defer { cercando = false }
        let regione = MKCoordinateRegion(center: c, latitudinalMeters: 12_000, longitudinalMeters: 12_000)
        let origine = CLLocation(latitude: c.latitude, longitude: c.longitude)
        var trovati: [String: Luogo] = [:]
        var fallite = 0
        let tutte = CategoriaLuogo.allCases.flatMap { cat in cat.ricerche.map { (cat, $0) } }
        for (cat, testo) in tutte {
            let req = MKLocalSearch.Request()
            req.naturalLanguageQuery = testo
            req.region = regione
            req.resultTypes = .pointOfInterest
            do {
                let r = try await MKLocalSearch(request: req).start()
                for item in r.mapItems {
                    let coord = item.placemark.coordinate
                    let metri = origine.distance(from: CLLocation(latitude: coord.latitude, longitude: coord.longitude))
                    guard metri < 15_000, let nome = item.name else { continue }
                    let chiave = nome.lowercased().trimmingCharacters(in: .whitespaces)
                    // Le Mappe restituiscono anche scuole, studi privati e negozi con parole simili.
                    if Self.esclusi.contains(where: chiave.contains) { continue }
                    if trovati[chiave] != nil { continue }
                    trovati[chiave] = Luogo(
                        id: chiave,
                        nome: nome,
                        indirizzo: [item.placemark.thoroughfare, item.placemark.subThoroughfare].compactMap { $0 }.joined(separator: " "),
                        telefono: item.phoneNumber,
                        coordinata: coord,
                        metri: metri,
                        categoria: cat
                    )
                }
            } catch { fallite += 1 }
        }
        luoghi = trovati.values.sorted { $0.metri < $1.metri }.prefix(30).map { $0 }
        errore = luoghi.isEmpty && fallite == tutte.count ? "Le Mappe non rispondono. Controlla la connessione." : nil
    }
}

// MARK: - Schermata

struct NearbyView: View {
    @Environment(\.dynamicTypeSize) private var dynamicType
    @State private var posizione = Posizione()
    @State private var model = NearbyModel()
    @State private var categoria: CategoriaLuogo = .tutti
    @State private var scelto: String?
    /// Si parte già vicino: la posizione dell'utente se c'è, altrimenti Roma. Mai l'Italia intera.
    @State private var camera: MapCameraPosition = .userLocation(fallback: .region(MKCoordinateRegion(center: NearbyView.roma, latitudinalMeters: 8_000, longitudinalMeters: 8_000)))
    @Environment(\.aidaReduceMotion) private var reduce

    /// Senza posizione si cerca intorno a Roma, dove stanno le sedi dimostrative.
    static let roma = CLLocationCoordinate2D(latitude: 41.9028, longitude: 12.4964)

    private var visibili: [Luogo] {
        categoria == .tutti ? model.luoghi : model.luoghi.filter { $0.categoria == categoria }
    }

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        mappa
                        if !visibili.isEmpty {
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                CifraCheSale(valore: visibili.count, font: AidaFont.frase)
                                Text(visibili.count == 1 ? "posto vicino a te" : "posti vicino a te")
                                    .font(AidaFont.gruppo)
                            }
                            .foregroundStyle(AidaColor.text)
                            .accessibilityElement(children: .combine)
                        }
                        categorie
                        elenco(proxy)
                        NotaContesto(posizione.negata
                            ? "Senza posizione cerco intorno a Roma. Posti reali dalle Mappe, non collegati ad Aida."
                            : "Posti reali dalle Mappe, non collegati ad Aida.")
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 28)
                }
                .onChange(of: scelto) { _, id in
                    guard let id else { return }
                    withAnimation(reduce ? nil : AidaMotion.morbida) { proxy.scrollTo(id, anchor: .center) }
                }
            }
        }
        .navigationTitle("Vicino a te")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(AidaColor.bg, for: .navigationBar)
        .task { posizione.chiedi() }
        .task(id: posizione.pronta) {
            guard posizione.pronta, model.centro == nil else { return }
            let c = posizione.coordinata ?? Self.roma
            camera = .region(MKCoordinateRegion(center: c, latitudinalMeters: 8_000, longitudinalMeters: 8_000))
            await model.cerca(intorno: c)
        }
        .onChange(of: categoria) { _, _ in scelto = nil; inquadra() }
        .onChange(of: model.luoghi) { _, _ in inquadra() }
    }

    // MARK: Mappa

    private var mappa: some View {
        Map(position: $camera, selection: $scelto) {
            UserAnnotation()
            ForEach(visibili) { l in
                Marker(l.nome, systemImage: l.categoria.simbolo, coordinate: l.coordinata)
                    .tint(l.categoria.colore)
                    .tag(l.id)
            }
        }
        .mapControls { MapUserLocationButton() }
        .frame(height: 260)
        .clipShape(RoundedRectangle(cornerRadius: AidaRadius.xl, style: .continuous))
        .overlay(alignment: .bottom) {
            // Mentre cerca: una pillola piccola in basso, la mappa resta visibile.
            if model.cercando || !posizione.pronta {
                HStack(spacing: 8) {
                    ProgressView().controlSize(.small)
                    Text("Cerco i posti vicini").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.text)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(.regularMaterial, in: Capsule())
                .padding(.bottom, 12)
                .transition(.opacity)
                .accessibilityElement(children: .combine)
            }
        }
        .animation(reduce ? nil : .easeOut(duration: AidaMotion.breve), value: model.cercando)
        .accessibilityLabel("Mappa dei posti vicini")
    }

    private func inquadra() {
        let punti = visibili.prefix(8).map(\.coordinata) + [model.centro].compactMap { $0 }
        guard !punti.isEmpty else { return }
        let lat = punti.map(\.latitude), lng = punti.map(\.longitude)
        let centro = CLLocationCoordinate2D(latitude: (lat.min()! + lat.max()!) / 2, longitude: (lng.min()! + lng.max()!) / 2)
        let span = MKCoordinateSpan(latitudeDelta: max((lat.max()! - lat.min()!) * 1.5, 0.01), longitudeDelta: max((lng.max()! - lng.min()!) * 1.5, 0.01))
        withAnimation(reduce ? nil : AidaMotion.morbida) { camera = .region(MKCoordinateRegion(center: centro, span: span)) }
    }

    // MARK: Categorie

    private var categorie: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(CategoriaLuogo.allCases) { c in
                    PillolaScelta(testo: c.nome, selezionata: categoria == c) {
                        withAnimation(reduce ? nil : AidaMotion.morbida) { categoria = c }
                    }
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -20)
    }

    // MARK: Elenco

    @ViewBuilder private func elenco(_ proxy: ScrollViewProxy) -> some View {
        if let e = model.errore {
            RigaErrore(messaggio: e) {
                Task { await model.cerca(intorno: posizione.coordinata ?? Self.roma) }
            }
        } else if !model.cercando, posizione.pronta, visibili.isEmpty, model.centro != nil {
            Text("Niente qui vicino.").font(.body).foregroundStyle(AidaColor.textSecondary)
        } else {
            VStack(spacing: 0) {
                ForEach(Array(visibili.enumerated()), id: \.element.id) { i, l in
                    if i > 0 { Linea() }
                    riga(l).id(l.id).passo(i)
                }
            }
            .id(categoria)
        }
    }

    private func riga(_ l: Luogo) -> some View {
        let attivo = scelto == l.id
        let grande = dynamicType.isAccessibilitySize
        // A testo molto grande i pulsanti vanno sotto il nome, così il nome resta intero.
        let layout = grande ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        return layout {
            Button {
                Haptics.selection()
                scelto = l.id
                withAnimation(reduce ? nil : AidaMotion.morbida) {
                    camera = .region(MKCoordinateRegion(center: l.coordinata, latitudinalMeters: 900, longitudinalMeters: 900))
                }
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: l.categoria.simbolo)
                        .font(.system(size: 17, weight: .medium))
                        .foregroundStyle(l.categoria == .associazioni ? AidaColor.humanText : AidaColor.accent)
                        .frame(width: 40, height: 40)
                        .background(l.categoria == .associazioni ? AidaColor.humanSoft : AidaColor.calm, in: Circle())
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(l.nome).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text)
                            .lineLimit(grande ? nil : 2).multilineTextAlignment(.leading)
                        Text([l.distanza, l.indirizzo].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.subheadline).foregroundStyle(AidaColor.textSecondary).lineLimit(grande ? 2 : 1)
                    }
                    Spacer(minLength: 4)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(l.nome), a \(l.distanza)")
            .accessibilityHint("Mostra sulla mappa")

            HStack(spacing: 12) {
                if l.telefono != nil {
                    BottoneTondo(simbolo: "phone", etichetta: "Chiama \(l.nome)") { Directions.call(l.telefono) }
                }
                BottoneTondo(simbolo: "arrow.triangle.turn.up.right.diamond", etichetta: "Indicazioni per \(l.nome)") {
                    Directions.open(name: l.nome, address: l.indirizzo, lat: l.coordinata.latitude, lng: l.coordinata.longitude)
                }
            }
            .padding(.leading, grande ? 52 : 0)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 8)
        .background(attivo ? AidaColor.calm : .clear, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
        .padding(.horizontal, -8)
        .animation(reduce ? nil : AidaMotion.morbida, value: attivo)
    }
}

/// Azione rotonda da 44 pt con solo il simbolo (l'etichetta è per VoiceOver).
struct BottoneTondo: View {
    let simbolo: String
    let etichetta: String
    let azione: () -> Void
    var body: some View {
        Button { Haptics.tap(); azione() } label: {
            Image(systemName: simbolo)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(AidaColor.accent)
                .frame(width: 44, height: 44)
                .background(AidaColor.calm, in: Circle())
        }
        .buttonStyle(PressioneStyle())
        .accessibilityLabel(etichetta)
    }
}
