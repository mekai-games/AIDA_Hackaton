import SwiftUI

// Profilo: lista raggruppata di sistema, sei gruppi. Nessuna card personalizzata.
// Tu · Come contattarti · Accessibilità · Persone di fiducia · Privacy e consensi · Sicurezza e assistenza.

@MainActor
@Observable
final class ProfileModel {
    var data: ProfileResponse?
    var error: String?
    var toast: String?

    func load() async {
        do {
            let r: ProfileResponse = try await APIClient.shared.get("/me/profile")
            data = r
            error = nil
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }

    /// Comunicazione semplificata: preferenza salvata sul servizio (vale anche per telefonate e messaggi).
    func setSemplificata(_ on: Bool) async {
        guard let p = data?.preferences else { return }
        struct B: Encodable { let contactPreference: String; let preferredTimeBand: String?; let language: String; let simplifiedCommunication: Bool; let communicationNeeds: [String]; let doNotContact: Bool }
        do {
            let _: OkResponse = try await APIClient.shared.patch("/me/preferences", body: B(contactPreference: p.contactPreference, preferredTimeBand: p.preferredTimeBand, language: p.language, simplifiedCommunication: on, communicationNeeds: p.communicationNeeds, doNotContact: p.doNotContact))
            Haptics.selection()
            await load()
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }
}

struct ProfileView: View {
    @Environment(SessionStore.self) private var session
    @Environment(SyncService.self) private var sync
    @Environment(AppSettings.self) private var settings
    @Environment(BiometricLock.self) private var lock
    @Environment(AppRouter.self) private var router
    @State private var model = ProfileModel()
    @State private var confirmLogout = false
    @State private var showPrivacy = false

    var body: some View {
        @Bindable var settings = settings
        List {
            // 1 · Tu
            Section {
                HStack(spacing: 14) {
                    Avatar(name: session.displayName, size: 56, persona: false)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(session.displayName).font(AidaFont.gruppo).foregroundStyle(AidaColor.text)
                        // Gli account creati sul momento hanno un indirizzo tecnico: al suo posto, cosa sono.
                        let email = model.data?.personal.email ?? session.me?.user.email ?? ""
                        Text(email.hasPrefix("nuovo-") ? "Account di prova" : email).font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                    }
                }
                .padding(.vertical, 6)
                .accessibilityElement(children: .combine)
                if let p = model.data?.personal {
                    if let m = p.mobile { LabeledContent("Cellulare", value: m) }
                    if let l = p.landline { LabeledContent("Telefono fisso", value: l) }
                    if let gp = p.gp { LabeledContent("Medico di famiglia", value: gp) }
                    if let f = p.pharmacy { LabeledContent("Farmacia", value: f) }
                }
            } header: { Text("Tu") }

            if let p = model.data {
                // 2 · Come contattarti
                Section {
                    NavigationLink {
                        PreferencesView(initial: p.preferences) { model.toast = "Salvato"; Task { await model.load() } }
                    } label: {
                        LabeledContent("Canale e orari", value: riepilogoContatti(p.preferences))
                    }
                } header: { Text("Come contattarti") }

                // 3 · Accessibilità (in evidenza: testo, animazioni, comunicazione semplificata)
                Section {
                    Toggle("Testo più grande", isOn: $settings.largeText)
                    Toggle("Meno animazioni", isOn: $settings.reduceMotion)
                    Toggle("Comunicazione semplificata", isOn: Binding(get: { p.preferences.simplifiedCommunication }, set: { v in Task { await model.setSemplificata(v) } }))
                    Toggle("Leggi le risposte ad alta voce", isOn: $settings.readAloud)
                } header: { Text("Accessibilità") }

                // 4 · Persone di fiducia
                Section {
                    NavigationLink {
                        DelegatesView(profile: p) { Task { await model.load(); try? await session.reloadMe() } }
                    } label: {
                        LabeledContent("Chi può aiutarti", value: p.delegates.isEmpty ? "Nessuno" : p.delegates.map { $0.name.components(separatedBy: " ").first ?? $0.name }.joined(separator: ", "))
                    }
                    ForEach(p.assisting) { a in
                        Button {
                            Haptics.selection()
                            session.selectedSubjectId = a.citizenId
                            router.tab = .today
                        } label: {
                            HStack(spacing: 12) {
                                Avatar(name: a.name, size: 36)
                                VStack(alignment: .leading, spacing: 1) {
                                    Text("Aiuti \(a.name)").foregroundStyle(AidaColor.text)
                                    if let r = a.relation { Text(r.capFirst).font(.footnote).foregroundStyle(AidaColor.textSecondary) }
                                }
                                Spacer(minLength: 8)
                                Text("Apri").font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent)
                            }
                        }
                        .accessibilityHint("Mostra gli appuntamenti di \(a.name)")
                    }
                } header: { Text("Persone di fiducia") }

                // 5 · Privacy e consensi
                Section {
                    NavigationLink { ConsentsView(consents: p.consents) { Task { await model.load() } } } label: {
                        LabeledContent("Consensi", value: "\(p.consents.filter { $0.revokedAt == nil }.count) attivi")
                    }
                    NavigationLink("Documenti condivisi") { HealthSpaceView() }
                    Button("Informativa sulla privacy") { showPrivacy = true }
                } header: { Text("Privacy e consensi") }

                // 6 · Sicurezza e assistenza
                Section {
                    NavigationLink { AssociationView(pushed: true) } label: {
                        Label("Associazione e richieste di aiuto", systemImage: "person.2")
                    }
                } header: { Text("Associazione") } footer: { Text("Volontari che accompagnano agli appuntamenti. Scegli tu cosa condividere.") }

                Section {
                    Toggle("Blocca con \(lock.biometryName)", isOn: $settings.faceIDEnabled)
                        .disabled(!lock.isAvailable)
                        .onChange(of: settings.faceIDEnabled) { _, on in
                            if on { Task { if !(await lock.unlock(reason: "Attiva la protezione di Aida")) { settings.faceIDEnabled = false } } }
                        }
                    Button { Directions.call(p.assistance.phone) } label: {
                        LabeledContent("Centro Screening", value: p.assistance.phone).foregroundStyle(AidaColor.text)
                    }
                    Button { Directions.call(p.assistance.emergency) } label: {
                        LabeledContent("Emergenza", value: p.assistance.emergency).foregroundStyle(AidaStatus.critical)
                    }
                } header: { Text("Sicurezza e assistenza") } footer: { Text(p.assistance.hours) }
            } else if let e = model.error {
                Section { Text(e).foregroundStyle(AidaColor.text); Button("Riprova") { Task { await model.load() } } }
            } else {
                Section { FiloCaricamento(righe: 3).listRowBackground(Color.clear) }
            }

            Section {
                NavigationLink { DeveloperView() } label: { LabeledContent("Server", value: settings.apiBaseURL.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: "")) }
                Button("Esci", role: .destructive) { confirmLogout = true }
                    .confirmationDialog("Vuoi uscire da Aida?", isPresented: $confirmLogout, titleVisibility: .visible) {
                        Button("Esci", role: .destructive) { Task { await session.logout() } }
                        Button("Non ora", role: .cancel) {}
                    }
            } footer: { Text("Prototipo con dati sintetici.") }
        }
        .tint(AidaColor.accent)
        .scrollContentBackground(.hidden)
        .background(AidaBackground())
        .navigationTitle("Profilo")
        .confirmationToast($model.toast)
        .sheet(isPresented: $showPrivacy) { PrivacyNoticeView() }
        .navigationDestination(isPresented: Binding(get: { router.apriAssociazione }, set: { router.apriAssociazione = $0 })) { AssociationView(pushed: true) }
        .task(id: sync.reloadToken) { await model.load() }
        .refreshable { await model.load() }
    }

    private func riepilogoContatti(_ p: ProfileResponse.Preferences) -> String {
        var parti: [String] = [["telefono": "Telefonata", "testo": "Messaggio", "indifferente": "Telefono o messaggi"][p.contactPreference] ?? p.contactPreference]
        if let b = p.preferredTimeBand, b != "indifferente" { parti.append(PreferencesView.bandLabel(b).lowercased()) }
        return parti.joined(separator: ", ")
    }
}

// MARK: - Preferenze di comunicazione

struct PreferencesView: View {
    let initial: ProfileResponse.Preferences
    var onSaved: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var prefs: ProfileResponse.Preferences
    @State private var saving = false
    @State private var error: String?

    init(initial: ProfileResponse.Preferences, onSaved: @escaping () -> Void) {
        self.initial = initial
        self.onSaved = onSaved
        _prefs = State(initialValue: initial)
    }

    static func bandLabel(_ b: String) -> String {
        ["mattina": "Mattina", "pomeriggio": "Pomeriggio", "sera": "Sera", "dopo_18": "Dopo le 18", "indifferente": "Qualsiasi orario"][b] ?? b
    }

    var body: some View {
        Form {
            Section {
                Picker("Come preferisci essere contattato", selection: $prefs.contactPreference) {
                    Text("Telefonata").tag("telefono")
                    Text("Messaggio (SMS o app)").tag("testo")
                    Text("Indifferente").tag("indifferente")
                }
                Picker("Fascia oraria preferita", selection: Binding(get: { prefs.preferredTimeBand ?? "indifferente" }, set: { prefs.preferredTimeBand = $0 })) {
                    ForEach(["mattina", "pomeriggio", "sera", "dopo_18", "indifferente"], id: \.self) { Text(Self.bandLabel($0)).tag($0) }
                }
                Picker("Lingua", selection: $prefs.language) {
                    Text("Italiano").tag("it"); Text("English").tag("en"); Text("Română").tag("ro"); Text("العربية").tag("ar"); Text("Español").tag("es"); Text("Українська").tag("uk"); Text("中文").tag("zh"); Text("Français").tag("fr")
                }
            } header: { Text("Contatti") } footer: { Text("Aida le usa per scegliere come e quando contattarti.") }

            Section {
                Toggle("Comunicazione semplificata", isOn: $prefs.simplifiedCommunication)
                Toggle("Parlare lentamente al telefono", isOn: need("parlare_lentamente"))
                Toggle("Frasi brevi", isOn: need("frasi_brevi"))
                Toggle("Ripetere le informazioni", isOn: need("ripetere_le_informazioni"))
                Toggle("Serve un mediatore linguistico", isOn: need("mediatore_linguistico"))
            } header: { Text("Esigenze di comunicazione") }

            Section {
                Toggle("Non desidero essere contattato", isOn: $prefs.doNotContact)
            } footer: { Text("Aida non ti chiamerà e non ti scriverà per gli inviti. Puoi cambiare idea quando vuoi.") }

            if let error { Section { Text(error).foregroundStyle(AidaStatus.critical) } }
        }
        .navigationTitle("Comunicazione")
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button { Task { await save() } } label: { if saving { ProgressView() } else { Text("Salva") } }
                    .disabled(prefs == initial || saving)
            }
        }
    }

    private func need(_ key: String) -> Binding<Bool> {
        Binding(get: { prefs.communicationNeeds.contains(key) }, set: { on in
            if on { if !prefs.communicationNeeds.contains(key) { prefs.communicationNeeds.append(key) } } else { prefs.communicationNeeds.removeAll { $0 == key } }
        })
    }

    private func save() async {
        saving = true; defer { saving = false }
        struct B: Encodable { let contactPreference: String; let preferredTimeBand: String?; let language: String; let simplifiedCommunication: Bool; let communicationNeeds: [String]; let doNotContact: Bool }
        do {
            let _: OkResponse = try await APIClient.shared.patch("/me/preferences", body: B(contactPreference: prefs.contactPreference, preferredTimeBand: prefs.preferredTimeBand, language: prefs.language, simplifiedCommunication: prefs.simplifiedCommunication, communicationNeeds: prefs.communicationNeeds, doNotContact: prefs.doNotContact))
            Haptics.success()
            onSaved()
            dismiss()
        } catch { self.error = (error as? LocalizedError)?.errorDescription; Haptics.error() }
    }
}

// MARK: - Delegati

struct DelegatesView: View {
    let profile: ProfileResponse
    var onChange: () -> Void
    @State private var showAdd = false
    @State private var toRevoke: ProfileResponse.Delegate?
    @State private var error: String?

    var body: some View {
        List {
            Section {
                if profile.delegates.isEmpty {
                    Text("Nessuno, per ora. Puoi indicare una persona di fiducia che ti aiuti con gli appuntamenti.").font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                }
                ForEach(profile.delegates) { d in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Avatar(name: d.name, size: 40)
                            VStack(alignment: .leading) {
                                Text(d.name).font(.headline)
                                Text([d.relation, d.phone].compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(AidaColor.textSecondary)
                            }
                            Spacer()
                            ParolaStato(testo: d.status == "active" ? "Attiva" : d.status.capFirst, colore: d.status == "active" ? AidaStatus.confirmed : AidaStatus.pending)
                        }
                        Text(d.scopes.map { s in profile.delegateScopes.first { $0.key == s }?.label ?? s }.joined(separator: " · ")).font(.caption).foregroundStyle(AidaColor.textSecondary)
                        Text("Creata \(d.createdVia == "voce" ? "a voce durante una telefonata" : d.createdVia == "app" ? "dall'app" : "da un operatore") · \(AidaDate.long(d.createdAt))").font(.caption2).foregroundStyle(AidaColor.textTertiary)
                    }
                    .swipeActions { Button("Revoca", role: .destructive) { toRevoke = d } }
                    .contextMenu { Button("Revoca la delega", role: .destructive) { toRevoke = d } }
                }
            } header: { Text("Chi può aiutarti") } footer: { Text("Vede e fa solo ciò che autorizzi. Puoi togliere la delega quando vuoi.") }
            if !profile.assisting.isEmpty {
                Section("Persone che assisti") {
                    ForEach(profile.assisting) { a in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(a.name).font(.headline)
                            Text(a.scopes.map { s in profile.delegateScopes.first { $0.key == s }?.label ?? s }.joined(separator: " · ")).font(.caption).foregroundStyle(AidaColor.textSecondary)
                        }
                    }
                }
            }
            if let error { Section { Text(error).foregroundStyle(AidaStatus.critical) } }
        }
        .navigationTitle("Persone di fiducia")
        .toolbar { ToolbarItem(placement: .primaryAction) { Button { showAdd = true } label: { Label("Aggiungi", systemImage: "plus") } } }
        .sheet(isPresented: $showAdd) { AddDelegateSheet(scopes: profile.delegateScopes) { onChange() } }
        .confirmationDialog("Revocare la delega?", isPresented: Binding(get: { toRevoke != nil }, set: { if !$0 { toRevoke = nil } }), titleVisibility: .visible, presenting: toRevoke) { d in
            Button("Revoca \(d.name)", role: .destructive) { Task { await revoke(d) } }
        } message: { d in Text("\(d.name) non potrà più vedere né gestire i tuoi appuntamenti.") }
    }

    private func revoke(_ d: ProfileResponse.Delegate) async {
        do {
            let _: OkResponse = try await APIClient.shared.delete("/me/delegates/\(d.id)")
            Haptics.success()
            onChange()
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }
}

struct AddDelegateSheet: View {
    let scopes: [ScopeOption]
    var onDone: () -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var phone = ""
    @State private var relation = ""
    @State private var selected: Set<String> = ["appuntamenti_vedere", "notifiche"]
    @State private var confirm = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Persona di fiducia") {
                    TextField("Nome e cognome", text: $name).textContentType(.name)
                    TextField("Telefono", text: $phone).keyboardType(.phonePad).textContentType(.telephoneNumber)
                    TextField("Relazione (es. figlio, figlia)", text: $relation)
                }
                Section {
                    ForEach(scopes) { s in
                        Toggle(s.label, isOn: Binding(get: { selected.contains(s.key) }, set: { if $0 { selected.insert(s.key) } else { selected.remove(s.key) } }))
                    }
                } header: { Text("Cosa può fare") } footer: { Text("I documenti sanitari restano esclusi se non li selezioni.") }
                if let error { Section { Text(error).foregroundStyle(AidaStatus.critical) } }
            }
            .navigationTitle("Nuova persona")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Continua") { confirm = true }.disabled(name.count < 2 || phone.filter(\.isNumber).count < 9 || selected.isEmpty) }
            }
            .confirmationDialog("Confermi la delega?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Sì, autorizzo \(name)") { Task { await save() } }
            } message: { Text("\(name) potrà: \(selected.compactMap { k in scopes.first { $0.key == k }?.label.lowercased() }.joined(separator: ", ")).") }
        }
    }

    private func save() async {
        struct B: Encodable { let name: String; let phone: String; let relation: String?; let scopes: [String]; let confirm: Bool }
        do {
            let _: OkResponse = try await APIClient.shared.post("/me/delegates", body: B(name: name, phone: phone, relation: relation.isEmpty ? nil : relation, scopes: Array(selected), confirm: true))
            Haptics.success()
            onDone()
            dismiss()
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }
}

// MARK: - Consensi

struct ConsentsView: View {
    let consents: [ProfileResponse.Consent]
    var onChange: () -> Void
    @State private var toRevoke: ProfileResponse.Consent?
    @State private var showPrivacy = false

    var body: some View {
        List {
            Section {
                Button("Informativa sulla privacy") { showPrivacy = true }
            }
            Section("Attivi") {
                ForEach(consents.filter { $0.revokedAt == nil }) { c in consentRow(c).swipeActions { Button("Revoca", role: .destructive) { toRevoke = c } } }
            }
            let revoked = consents.filter { $0.revokedAt != nil }
            if !revoked.isEmpty {
                Section("Revocati") { ForEach(revoked) { c in consentRow(c).opacity(0.6) } }
            }
        }
        .navigationTitle("Consensi")
        .sheet(isPresented: $showPrivacy) { PrivacyNoticeView() }
        .confirmationDialog("Revocare il consenso?", isPresented: Binding(get: { toRevoke != nil }, set: { if !$0 { toRevoke = nil } }), titleVisibility: .visible, presenting: toRevoke) { c in
            Button("Revoca", role: .destructive) { Task { let _: OkResponse? = try? await APIClient.shared.post("/me/consents/\(c.id)/revoke"); Haptics.success(); onChange() } }
        } message: { c in Text("\(c.label ?? Self.kindLabel(c.kind)) non riceverà più nuove informazioni.") }
    }

    private func consentRow(_ c: ProfileResponse.Consent) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(c.label ?? Self.kindLabel(c.kind)).font(.headline)
            Text("\(Self.kindLabel(c.kind)) · \(c.scopes.joined(separator: ", "))").font(.caption).foregroundStyle(AidaColor.textSecondary)
            Text("Dato \(Self.method(c.method)) · \(AidaDate.long(c.grantedAt))").font(.caption2).foregroundStyle(AidaColor.textTertiary)
            if let e = c.evidence { Text(e).font(.caption2).foregroundStyle(AidaColor.textTertiary).lineLimit(2) }
        }
        .padding(.vertical, 2)
    }

    static func kindLabel(_ k: String) -> String {
        ["association": "Associazione", "delegate": "Delega", "notifications": "Notifiche", "assistant": "Assistente", "calendar": "Calendario", "sms": "SMS", "voice": "Telefonate"][k] ?? k
    }
    static func method(_ m: String) -> String {
        ["app": "dall'app", "voce": "a voce", "operatore": "con un operatore", "modulo": "con modulo firmato"][m] ?? m
    }
}

// MARK: - Sviluppo

struct DeveloperView: View {
    @Environment(AppSettings.self) private var settings
    @State private var status = ""
    var body: some View {
        @Bindable var settings = settings
        Form {
            Section {
                TextField(AppSettings.defaultAPIBaseURL, text: $settings.apiBaseURL)
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                Button("Verifica connessione") { Task { await check() } }
                if !status.isEmpty { Text(status).font(.footnote).foregroundStyle(AidaColor.textSecondary) }
            } header: { Text("Server API") } footer: { Text("Predefinito: il server online (\(AppSettings.defaultAPIBaseURL)). Per un server sul Mac usa http://localhost:3000 dal simulatore o l'indirizzo del Mac nella rete locale da un iPhone reale. L'app non contiene chiavi o segreti del backend.") }
            Section("Integrazioni del prototipo") {
                LabeledContent("Notifiche", value: "Locali (APNs non configurato)")
                LabeledContent("Accesso", value: "Account dimostrativi")
                LabeledContent("Dati", value: "Sintetici")
            }
        }
        .navigationTitle("Sviluppo")
    }

    private func check() async {
        struct Health: Decodable { let ok: Bool; let citizens: Int? }
        do {
            let h: Health = try await APIClient.shared.get("/health")
            status = h.ok ? "Connesso · \(h.citizens ?? 0) persone sintetiche" : "Risposta inattesa"
        } catch { status = (error as? LocalizedError)?.errorDescription ?? "Errore" }
    }
}
