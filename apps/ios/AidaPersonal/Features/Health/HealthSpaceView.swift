import SwiftUI

/// Documenti condivisi da fonti autorizzate: elenco semplice con chi ha condiviso e quando.
/// Aida non li interpreta.
struct HealthSpaceView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @State private var docs: [DocumentMeta] = []
    @State private var loaded = false
    @State private var error: String?
    @State private var negato: String?

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    DelegateBanner()
                    if !loaded {
                        FiloCaricamento(righe: 4)
                    } else if let negato {
                        StatoVuoto(frase: "Questi documenti non sono condivisi con te.", dettaglio: negato)
                    } else if let error {
                        RigaErrore(messaggio: error) { Task { await load() } }
                    } else if docs.isEmpty {
                        StatoVuoto(frase: "Nessun documento, per ora.", dettaglio: "Quando un ente ne condivide uno con te, lo trovi qui.")
                    } else {
                        VStack(spacing: 0) {
                            ForEach(Array(docs.enumerated()), id: \.element.id) { i, d in
                                if i > 0 { Linea() }
                                NavigationLink { DocumentDetailView(documentId: d.id) } label: { DocumentRow(doc: d) }
                                    .buttonStyle(.plain)
                                    .passo(i)
                            }
                        }
                    }
                    if loaded, negato == nil {
                        NotaContesto("Aida non interpreta i documenti: per il contenuto chiedi al tuo medico. Nel prototipo sono sintetici.")
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 28)
            }
            .refreshable { await load() }
        }
        .navigationTitle("Documenti condivisi")
        .navigationBarTitleDisplayMode(.large)
        .task(id: "\(session.currentSubject?.citizenId ?? "")-\(sync.reloadToken)") { await load() }
    }

    private func load() async {
        do {
            let r: ItemsEnvelope<DocumentMeta> = try await APIClient.shared.get("/me/documents", subject: session.subjectHeader)
            withAnimation(AidaMotion.morbida) { docs = r.items; loaded = true }
            error = nil
            negato = nil
        } catch {
            if case .server(403, _, let m) = error as? APIError { negato = m } else { self.error = (error as? LocalizedError)?.errorDescription }
            loaded = true
        }
    }
}

/// Una riga per un documento: titolo, chi lo ha condiviso e quando.
struct DocumentRow: View {
    let doc: DocumentMeta
    var body: some View {
        RigaEtichetta(titolo: doc.title, sottotitolo: "\(doc.sharedBy) · \(doc.sharedAtLabel ?? AidaDate.long(doc.sharedAt))") {
            SimboloTondo(simbolo: doc.isClinical ? "lock.doc" : "doc.text")
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(doc.kindLabel): \(doc.title). Condiviso da \(doc.sharedBy), \(doc.sharedAtLabel ?? AidaDate.long(doc.sharedAt)).")
    }
}

struct DocumentDetailView: View {
    let documentId: String
    @State private var doc: DocumentDetail?
    @State private var error: String?

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if let d = doc {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(d.kindLabel).font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.textSecondary)
                            Text(d.title).font(AidaFont.frase).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                        }
                        VStack(alignment: .leading, spacing: 14) {
                            InfoRow(title: "Da chi arriva", value: d.issuer)
                            InfoRow(title: "Condiviso da", value: "\(d.sharedBy), \(d.sharedAtLabel ?? AidaDate.long(d.sharedAt))")
                            if let p = d.pathwayTitle { InfoRow(title: "Percorso", value: p) }
                        }
                        Text(d.body)
                            .font(.body)
                            .foregroundStyle(AidaColor.text)
                            .lineSpacing(3)
                            .textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(18)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .foglio(raggio: AidaRadius.xl)
                        NotaContesto(d.notice ?? "Aida non interpreta i documenti: per il contenuto chiedi al tuo medico.")
                        if d.isClinical {
                            NotaContesto("Lo vedi solo tu e chi hai autorizzato ai documenti. Le associazioni non lo vedono.")
                        }
                    } else if let error {
                        RigaErrore(messaggio: error)
                    } else {
                        FiloCaricamento(righe: 4)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle("Documento")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do {
                let r: DocumentEnvelope = try await APIClient.shared.get("/me/documents/\(documentId)")
                withAnimation(AidaMotion.morbida) { doc = r.document }
            } catch { self.error = (error as? LocalizedError)?.errorDescription }
        }
    }
}

// MARK: - Aggiornamenti (la campanella)

struct NotificationsView: View {
    @Environment(SyncService.self) private var sync
    @State private var data: NotificationsResponse?
    @State private var error: String?

    var body: some View {
        List {
            if let d = data {
                if d.items.isEmpty {
                    StatoVuoto(frase: "Nessun aggiornamento.", dettaglio: "Qui arrivano promemoria, nuove date e risposte dell'associazione.")
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                } else {
                    ForEach(d.items) { n in
                        UpdateRow(title: n.title, message: n.body, createdAt: n.createdAt, unread: n.read == false)
                            .listRowBackground(Color.clear)
                            .listRowSeparatorTint(AidaColor.line)
                            .swipeActions {
                                if n.read == false { Button("Letto") { Task { await markRead(n.id) } }.tint(AidaColor.accent) }
                            }
                    }
                }
                NotaContesto("Sulla schermata di blocco compare solo un avviso generico, senza dettagli.")
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            } else if let error {
                RigaErrore(messaggio: error) { Task { await load() } }
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            } else {
                FiloCaricamento(righe: 4)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(AidaColor.bg)
        .navigationTitle("Aggiornamenti")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            if (data?.unread ?? 0) > 0 {
                ToolbarItem(placement: .primaryAction) { Button("Tutti letti") { Task { await markAll() } } }
            }
        }
        .task(id: sync.reloadToken) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do { data = try await APIClient.shared.get("/me/notifications"); error = nil } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }
    private func markRead(_ id: String) async {
        let _: OkResponse? = try? await APIClient.shared.post("/me/notifications/\(id)/read")
        await load()
    }
    private func markAll() async {
        let _: OkResponse? = try? await APIClient.shared.post("/me/notifications/read-all")
        await load()
    }
}
