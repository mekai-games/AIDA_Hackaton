import SwiftUI

// Aida: non una chat. Uno spazio con una presenza, che risponde con una cosa alla volta.
// In alto il logo con il suo stato, sotto il filo che vibra con la voce, poi l'ultima domanda (piccola)
// e la risposta (grande) con le sue schede. In basso il microfono, la tastiera e "una persona".

// MARK: - Modello della conversazione

struct ChatItem: Identifiable, Equatable {
    enum Kind: Equatable {
        case user(String, voice: Bool)
        case assistant(AssistantMessage)
        case error(String)
    }
    let id = UUID()
    let kind: Kind
}

@MainActor
@Observable
final class AssistantModel {
    var items: [ChatItem] = []
    var conversationId: String?
    var thinking = false
    var decided: [String: String] = [:]

    func reset() {
        items = []
        conversationId = nil
        decided = [:]
    }

    /// L'ultima cosa detta dalla persona.
    var domanda: String? {
        for i in items.reversed() { if case .user(let t, _) = i.kind { return t } }
        return nil
    }

    /// L'ultima risposta di Aida (o errore), se è arrivata dopo l'ultima domanda.
    var risposta: ChatItem? {
        guard let last = items.last else { return nil }
        if case .user = last.kind { return nil }
        return last
    }

    @discardableResult
    func send(_ text: String, choice: (slotId: String, appointmentId: String)? = nil, voice: Bool = false, subject: String?) async -> AssistantMessage? {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return nil }
        withAnimation(AidaMotion.morbida) { items.append(ChatItem(kind: .user(t, voice: voice))); thinking = true }
        defer { withAnimation(AidaMotion.morbida) { thinking = false } }
        struct Choice: Encodable { let slotId: String; let appointmentId: String }
        struct Body: Encodable { let message: String; let conversationId: String?; let choice: Choice? }
        do {
            let r: AssistantReply = try await APIClient.shared.post(
                "/assistant/messages",
                body: Body(message: t, conversationId: conversationId, choice: choice.map { Choice(slotId: $0.slotId, appointmentId: $0.appointmentId) }),
                subject: subject
            )
            conversationId = r.conversationId ?? conversationId
            withAnimation(AidaMotion.morbida) { items.append(ChatItem(kind: .assistant(r.message))) }
            Haptics.soft()
            return r.message
        } catch {
            let msg: String
            if case .server(404, _, _) = error as? APIError { msg = "Non riesco a raggiungere il servizio. Riprova tra poco." }
            else { msg = (error as? LocalizedError)?.errorDescription ?? "Non sono riuscita a rispondere. Riprova." }
            withAnimation(AidaMotion.morbida) { items.append(ChatItem(kind: .error(msg))) }
            Haptics.error()
            return nil
        }
    }

    func decide(_ actionId: String, _ decision: String, subject: String?) async -> AssistantMessage? {
        decided[actionId] = decision
        thinking = true
        defer { thinking = false }
        struct Body: Encodable { let decision: String }
        do {
            let r: AssistantActionReply = try await APIClient.shared.post("/assistant/actions/\(actionId)", body: Body(decision: decision), subject: subject)
            withAnimation(AidaMotion.morbida) { items.append(ChatItem(kind: .assistant(r.message))) }
            return r.message
        } catch {
            decided[actionId] = nil
            withAnimation(AidaMotion.morbida) { items.append(ChatItem(kind: .error((error as? LocalizedError)?.errorDescription ?? "Non è andata a buon fine. Riprova."))) }
            Haptics.error()
            return nil
        }
    }
}

extension AssistantMessage {
    var contiene: (fatto: Bool, sicurezza: Bool) {
        var f = false, s = false
        for b in blocks {
            if case .done = b { f = true }
            if case .safety = b { s = true }
        }
        return (f, s)
    }

    /// Testo da leggere ad alta voce o mostrare in cronologia.
    var testoSemplice: String {
        blocks.compactMap { b -> String? in
            switch b {
            case .text(let t), .done(let t): return t
            case .safety(_, let t, _): return t
            case .confirm(_, let titolo, let riepilogo, _, _): return "\(titolo) \(riepilogo)"
            default: return nil
            }
        }.joined(separator: " ")
    }
}

// MARK: - Vista

struct AssistantView: View {
    @Environment(SessionStore.self) private var session
    @Environment(AppRouter.self) private var router
    @Environment(VoiceAssistant.self) private var voice
    @Environment(AppSettings.self) private var settings
    @Environment(SyncService.self) private var sync
    @Environment(\.aidaReduceMotion) private var reduce
    @State private var model = AssistantModel()
    @State private var bozza = ""
    @State private var tastiera = false
    @State private var cronologia = false
    @State private var persone = false
    @State private var appenaFatto = false
    @FocusState private var fuoco: Bool

    private var inAscolto: Bool { voice.state == .listening }

    private var stato: StatoAida {
        if inAscolto { return .ascolto }
        if model.thinking { return .elaborazione }
        if appenaFatto { return .completamento }
        if voice.isSpeaking { return .comunicazione }
        return .riposo
    }

    private var frase: String? {
        switch stato {
        case .ascolto: return "Ti ascolto"
        case .elaborazione: return "Ci penso"
        case .completamento: return "Fatto"
        case .comunicazione: return nil
        case .riposo: return model.items.isEmpty ? "Come posso aiutarti?" : nil
        }
    }

    private var messaggio: AssistantMessage? {
        if case .assistant(let m) = model.risposta?.kind { return m }
        return nil
    }

    var body: some View {
        ZStack {
            AidaBackground()
            VStack(spacing: 0) {
                barraAlta
                // La presenza resta in alto: scorre solo lo scambio.
                presenza
                    .padding(.horizontal, 20)
                ScrollView {
                    scambio
                        .padding(.horizontal, 20)
                        .padding(.top, 10)
                        .padding(.bottom, 24)
                        .frame(maxWidth: .infinity)
                }
                .scrollDismissesKeyboard(.interactively)
                .mask {
                    VStack(spacing: 0) {
                        LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom).frame(height: 12)
                        Color.black
                        LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom).frame(height: 20)
                    }
                }
                azioniRapide
                barraBassa
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .task(id: session.currentSubject?.citizenId) {
            model.reset()
            if let q = router.pendingQuestion { router.pendingQuestion = nil; await send(q) }
        }
        .onChange(of: router.pendingQuestion) { _, q in
            guard let q else { return }
            router.pendingQuestion = nil
            Task { await send(q) }
        }
        .onChange(of: fuoco) { prima, attivo in
            // La tastiera è stata chiusa senza scrivere nulla: torna il microfono.
            if prima, !attivo, bozza.trimmingCharacters(in: .whitespaces).isEmpty {
                withAnimation(reduce ? nil : AidaMotion.morbida) { tastiera = false }
            }
        }
        .onDisappear { silenzio() }
        .onChange(of: router.tab) { _, t in if t != .aida { silenzio(); fuoco = false } }
        .sheet(isPresented: $cronologia) { CronologiaSheet(items: model.items) }
        .sheet(isPresented: $persone) { PersoneSheet() }
    }

    // MARK: In alto: "Prima", persona, lettura ad alta voce

    private var barraAlta: some View {
        HStack(spacing: 10) {
            Button("Prima") { cronologia = true }
                .buttonStyle(AidaTextButtonStyle())
                .opacity(model.items.count > 2 ? 1 : 0)
                .disabled(model.items.count <= 2)
                .accessibilityLabel("Cronologia della conversazione")
            Spacer(minLength: 8)
            SubjectPicker()
            Button {
                settings.readAloud.toggle()
                if !settings.readAloud { voice.stopSpeaking() }
                Haptics.selection()
            } label: {
                Image(systemName: settings.readAloud ? "speaker.wave.2.fill" : "speaker.slash")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(settings.readAloud ? AidaColor.accent : AidaColor.textSecondary)
                    .frame(width: 44, height: 44)
                    .background(AidaColor.calm, in: Circle())
            }
            .accessibilityLabel("Lettura ad alta voce")
            .accessibilityValue(settings.readAloud ? "Attiva" : "Non attiva")
        }
        .padding(.horizontal, 20)
        .frame(minHeight: 48)
    }

    // MARK: Presenza e filo

    private var presenza: some View {
        let grande = model.items.isEmpty
        return VStack(spacing: 0) {
            PresenzaAida(stato: stato, lato: grande ? 96 : 56, livello: voice.livello, frase: frase)
                .environment(\.aidaReduceMotion, reduce || messaggio?.contiene.sicurezza == true)
            FiloOnda(livelli: voice.levels, attiva: inAscolto || voice.isSpeaking, colore: inAscolto ? AidaColor.human : AidaColor.thread)
                .padding(.horizontal, -20)
            if grande, !inAscolto {
                Text("Assistente automatica. Per domande sulla salute chiedi al tuo medico.")
                    .font(.footnote)
                    .foregroundStyle(AidaColor.textTertiary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 24)
                    .padding(.top, 2)
            }
        }
        .animation(reduce ? nil : AidaMotion.morbida, value: grande)
    }

    // MARK: Uno scambio alla volta

    @ViewBuilder private var scambio: some View {
        if inAscolto {
            Text(voice.transcript.isEmpty ? "Parla pure." : "«\(voice.transcript)»")
                .font(AidaFont.risposta)
                .foregroundStyle(voice.transcript.isEmpty ? AidaColor.textTertiary : AidaColor.text)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .accessibilityLabel(voice.transcript.isEmpty ? "Parla pure" : "Hai detto: \(voice.transcript)")
        } else if !model.items.isEmpty {
            VStack(alignment: .leading, spacing: 16) {
                if let d = model.domanda {
                    Text("«\(d)»")
                        .font(.subheadline)
                        .foregroundStyle(AidaColor.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityLabel("Hai chiesto: \(d)")
                }
                if let r = model.risposta {
                    Group {
                        switch r.kind {
                        case .assistant(let m):
                            RispostaAida(message: m, model: model, onSlot: { slot, apptId in
                                Task { await send("Scelgo \(slot.label)", choice: (slot.slotId, apptId)) }
                            }, onDecide: { id, d in
                                Task {
                                    if let m = await model.decide(id, d, subject: session.subjectHeader) { accogli(m) }
                                }
                            })
                        case .error(let e):
                            RigaErrore(messaggio: e)
                        case .user:
                            EmptyView()
                        }
                    }
                    .id(r.id)
                    .transition(reduce ? .opacity : .asymmetric(insertion: .offset(y: 14).combined(with: .opacity), removal: .offset(y: -14).combined(with: .opacity)))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    // MARK: Azioni rapide (al massimo tre, scritte come le direbbe la persona)

    /// Etichetta breve sulla pillola, domanda completa inviata ad Aida.
    private struct Suggerimento: Hashable {
        let etichetta: String
        let domanda: String
    }

    private var suggerimenti: [Suggerimento] {
        if model.items.isEmpty {
            return [
                Suggerimento(etichetta: "Il mio appuntamento", domanda: "Quando ho il prossimo appuntamento?"),
                Suggerimento(etichetta: "Sposta la visita", domanda: "Posso spostare la visita?"),
                Suggerimento(etichetta: "Chiedi un accompagnatore", domanda: "Come posso richiedere un accompagnatore?"),
            ]
        }
        guard let m = messaggio else { return [] }
        for b in m.blocks {
            if case .suggestions(let s) = b { return s.prefix(3).map { Suggerimento(etichetta: $0, domanda: $0) } }
        }
        return []
    }

    @ViewBuilder private var azioniRapide: some View {
        let s = suggerimenti
        if !s.isEmpty, !inAscolto, !model.thinking {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(s, id: \.self) { t in
                        PillolaAzione(testo: t.etichetta) { Task { await send(t.domanda) } }
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.bottom, 10)
            .transition(.opacity)
        }
    }

    // MARK: In basso: tastiera, microfono, una persona

    private var barraBassa: some View {
        VStack(spacing: 10) {
            if case .unavailable(let msg) = voice.state {
                Button { voice.clearUnavailable() } label: { NoticeBanner(text: msg, systemImage: "mic.slash") }
                    .buttonStyle(.plain)
                    .padding(.horizontal, 20)
            }
            if tastiera {
                HStack(spacing: 10) {
                    Button {
                        Haptics.tap()
                        fuoco = false
                        bozza = ""
                        withAnimation(reduce ? nil : AidaMotion.morbida) { tastiera = false }
                    } label: {
                        Image(systemName: "mic")
                            .font(.title3.weight(.medium))
                            .foregroundStyle(AidaColor.accent)
                            .frame(width: 48, height: 56)
                    }
                    .accessibilityLabel("Torna al microfono")
                    TextField("Scrivi ad Aida", text: $bozza, axis: .vertical)
                        .lineLimit(1...3)
                        .focused($fuoco)
                        .submitLabel(.send)
                        .onSubmit { Task { await send(bozza) } }
                        .font(.body)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 14)
                        .frame(minHeight: 56)
                        .background(AidaColor.surface, in: RoundedRectangle(cornerRadius: AidaRadius.field, style: .continuous))
                    Button { Task { await send(bozza) } } label: {
                        Image(systemName: "arrow.up")
                            .font(.title3.weight(.bold))
                            .foregroundStyle(AidaColor.accentContrast)
                            .frame(width: 56, height: 56)
                            .background(AidaColor.accent, in: Circle())
                    }
                    .disabled(model.thinking || bozza.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityLabel("Invia")
                }
                .padding(.horizontal, 20)
            } else {
                HStack(alignment: .center) {
                    tastoLaterale("Scrivi", simbolo: "keyboard", persona: false, etichetta: "Scrivi ad Aida") {
                        voice.clearUnavailable()
                        withAnimation(reduce ? nil : AidaMotion.morbida) { tastiera = true }
                        // Il campo deve esistere prima di ricevere il fuoco.
                        Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(150))
                            fuoco = true
                        }
                    }
                    Spacer(minLength: 0)
                    microfono
                    Spacer(minLength: 0)
                    tastoLaterale("Una persona", simbolo: "person.wave.2", persona: true, etichetta: "Parla con una persona") { persone = true }
                }
                .padding(.horizontal, 20)
            }
        }
        .padding(.top, 6)
        .padding(.bottom, 10)
        .animation(reduce ? nil : AidaMotion.morbida, value: voice.state)
    }

    private var microfono: some View {
        Button { Task { await toggleMic() } } label: {
            ZStack {
                if inAscolto, !reduce {
                    Circle().stroke(AidaColor.human, lineWidth: FiloMetrica.spessore)
                        .frame(width: 72, height: 72)
                        .scaleEffect(1 + voice.livello * 0.35)
                        .opacity(0.7)
                        .animation(.easeOut(duration: 0.12), value: voice.livello)
                }
                Circle().fill(inAscolto ? AidaColor.human : AidaColor.accent).frame(width: 72, height: 72)
                Image(systemName: inAscolto ? "stop.fill" : "mic.fill")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(inAscolto ? AidaBrand.tealInk : AidaColor.accentContrast)
            }
            .frame(width: 88, height: 80)
        }
        .buttonStyle(PressioneStyle())
        .disabled(model.thinking)
        .accessibilityLabel(inAscolto ? "Ho finito di parlare" : "Parla con Aida")
        .accessibilityHint(inAscolto ? "Invia quello che hai detto" : "Tocca e parla")
    }

    private func tastoLaterale(_ titolo: String, simbolo: String, persona: Bool, etichetta: String, azione: @escaping () -> Void) -> some View {
        Button { Haptics.tap(); azione() } label: {
            VStack(spacing: 4) {
                Image(systemName: simbolo)
                    .font(.system(size: 20, weight: .medium))
                    .foregroundStyle(persona ? AidaColor.humanText : AidaColor.accent)
                    .frame(width: 52, height: 52)
                    .background(persona ? AidaColor.humanSoft : AidaColor.calm, in: Circle())
                Text(titolo).font(.caption.weight(.medium)).foregroundStyle(AidaColor.textSecondary).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(width: 92)
        }
        .buttonStyle(PressioneStyle())
        .accessibilityLabel(etichetta)
    }

    // MARK: Azioni

    /// Uscendo dalla scheda Aida smette di parlare e di ascoltare.
    private func silenzio() {
        voice.stopSpeaking()
        if inAscolto { _ = voice.stopListening() }
    }

    private func toggleMic() async {
        Haptics.tap()
        if inAscolto {
            let text = voice.stopListening()
            if !text.isEmpty { await send(text, voice: true) }
        } else {
            fuoco = false
            await voice.startListening()
            if case .unavailable = voice.state { Haptics.error() }
        }
    }

    private func send(_ text: String, choice: (slotId: String, appointmentId: String)? = nil, voice isVoice: Bool = false) async {
        guard !model.thinking else { return }
        bozza = ""
        fuoco = false
        voice.stopSpeaking()
        if let m = await model.send(text, choice: choice, voice: isVoice, subject: session.subjectHeader) { accogli(m) }
    }

    /// Una risposta è arrivata: voce, stato di completamento, aggiornamento degli altri schermi.
    private func accogli(_ m: AssistantMessage) {
        if m.contiene.fatto {
            Haptics.success()
            sync.bump()
            appenaFatto = true
            Task {
                try? await Task.sleep(for: .seconds(2.2))
                appenaFatto = false
            }
        }
        if settings.readAloud { voice.speak(m.testoSemplice) }
    }
}

// MARK: - La risposta di Aida: testo grande e schede

struct RispostaAida: View {
    @Environment(AppRouter.self) private var eventsRouter
    let message: AssistantMessage
    let model: AssistantModel
    var onSlot: (SlotOption, String) -> Void
    var onDecide: (String, String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(Array(message.blocks.enumerated()), id: \.offset) { i, b in
                blocco(b).passo(i)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func blocco(_ b: AssistantBlock) -> some View {
        switch b {
        case .text(let t):
            Text(t)
                .font(t.count > 170 ? AidaFont.testoGrande : AidaFont.risposta)
                .foregroundStyle(AidaColor.text)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel("Aida: \(t)")

        case .appointment(let a):
            NavigationLink { AppointmentDetailView(appointmentId: a.id, initial: a) } label: {
                BigliettoAppuntamento(appuntamento: a, compatto: true)
            }
            .buttonStyle(PressioneStyle())
            .accessibilityHint("Apre il dettaglio")

        case .slots(let apptId, let slots):
            VStack(spacing: 10) {
                ForEach(slots.prefix(3)) { s in
                    Button { Haptics.tap(); onSlot(s, apptId) } label: { BigliettoProposta(proposta: s) }
                        .buttonStyle(PressioneStyle())
                        .accessibilityHint("Scegli questa data. Ti chiedo conferma prima di spostare.")
                }
            }

        case .confirm(let id, let titolo, let riepilogo, let ok, let annulla):
            let decisione = model.decided[id]
            VStack(alignment: .leading, spacing: 12) {
                Text(titolo).font(.headline).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                Text(riepilogo).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                if let decisione {
                    ParolaStato(testo: decisione == "confirm" ? "Hai detto sì" : "Hai detto no", colore: decisione == "confirm" ? AidaStatus.confirmed : AidaColor.textSecondary)
                } else {
                    VStack(spacing: 2) {
                        Button(ok) { onDecide(id, "confirm") }.buttonStyle(AidaPrimaryButtonStyle())
                        Button(annulla) { onDecide(id, "cancel") }.buttonStyle(AidaTextButtonStyle())
                    }
                    .disabled(model.thinking)
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foglio(raggio: AidaRadius.xl)

        case .association(let a):
            let nome = a.referent?.name ?? a.name
            VStack(spacing: 0) {
                RigaPersona(titolo: a.referent?.name.map { "\($0.components(separatedBy: " ").first ?? $0), \(a.name)" } ?? a.name,
                            sottotitolo: a.hours ?? a.referent?.role,
                            azione: a.phone == nil ? nil : "Chiama") {
                    Avatar(name: nome, size: 48)
                } onTap: {
                    if a.phone != nil { Directions.call(a.phone) } else { Directions.mail(a.email) }
                }
                if a.phone != nil, a.email != nil {
                    Linea()
                    RigaPersona(titolo: "Scrivi un'email", sottotitolo: a.email) {
                        SimboloTondo(simbolo: "envelope", size: 48)
                    } onTap: {
                        Directions.mail(a.email)
                    }
                }
            }

        case .documents(let docs):
            VStack(spacing: 0) {
                ForEach(Array(docs.enumerated()), id: \.element.id) { i, d in
                    if i > 0 { Linea() }
                    NavigationLink { DocumentDetailView(documentId: d.id) } label: { DocumentRow(doc: d) }.buttonStyle(.plain)
                }
            }

        case .directions(let site):
            Button {
                Directions.open(name: site.name, address: site.address, lat: site.lat, lng: site.lng)
            } label: {
                Label("Indicazioni per \(site.name)", systemImage: "arrow.triangle.turn.up.right.diamond")
            }
            .buttonStyle(AidaSecondaryButtonStyle())

        case .safety(let livello, let testo, let numero):
            let emergenza = livello == "emergency"
            VStack(alignment: .leading, spacing: 14) {
                Text(testo)
                    .font(AidaFont.risposta)
                    .foregroundStyle(AidaColor.text)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                if let numero {
                    Button { Directions.call(numero) } label: {
                        Label("Chiama il \(numero)", systemImage: "phone.fill")
                    }
                    .buttonStyle(AidaPrimaryButtonStyle(tint: AidaStatus.critical, testo: .white))
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(emergenza ? AidaStatus.criticalSoft : AidaColor.humanSoft, in: RoundedRectangle(cornerRadius: AidaRadius.xl, style: .continuous))
            .accessibilityElement(children: .contain)

        case .done(let t):
            HStack(alignment: .center, spacing: 14) {
                SpuntaDisegnata(lato: 34)
                Text(t).font(.title3.weight(.semibold)).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)

        case .support(let r):
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(r.kindLabel ?? "Richiesta di aiuto").font(.headline).foregroundStyle(AidaColor.text)
                    if let n = r.associationName { Text("Inviata a \(n)").font(.subheadline).foregroundStyle(AidaColor.textSecondary) }
                }
                FiloStato(tappe: SupportRequest.tappe, raggiunte: SupportRequest.raggiunte(r.status ?? "nuova"), colore: AidaColor.human)
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foglio(raggio: AidaRadius.xl)

        case .events(let items):
            // Eventi di prevenzione: si aprono nella scheda Eventi, dove si prenota o ci si iscrive.
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.id) { i, e in
                    if i > 0 { Linea() }
                    RigaPersona(titolo: e.title, sottotitolo: "\(e.whenShort) · \(e.place.name) · \(e.availability.label)") {
                        SimboloTondo(simbolo: e.symbol, size: 44)
                    } onTap: {
                        eventsRouter.mostraEvento(e)
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .foglio(raggio: AidaRadius.xl)

        case .suggestions, .unknown:
            EmptyView()
        }
    }
}

// MARK: - "Prima": la cronologia in un foglio

struct CronologiaSheet: View {
    let items: [ChatItem]
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(items) { item in
                        switch item.kind {
                        case .user(let t, _):
                            Linea().padding(.top, 4)
                            Text("«\(t)»").font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                                .accessibilityLabel("Hai chiesto: \(t)")
                        case .assistant(let m):
                            let testo = m.testoSemplice
                            if !testo.isEmpty {
                                Text(testo).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                                    .accessibilityLabel("Aida: \(testo)")
                            }
                        case .error(let e):
                            Text(e).font(.body).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .padding(20)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(AidaColor.bg)
            .navigationTitle("Prima")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Chiudi") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

// MARK: - "Parla con una persona": referente, centro, emergenza

struct PersoneSheet: View {
    @Environment(SessionStore.self) private var session
    @Environment(AppRouter.self) private var router
    @Environment(\.dismiss) private var dismiss
    @State private var associazione: AssociationViewResponse?
    @State private var centro: ProfileResponse.Assistance?
    @State private var caricato = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Con chi vuoi parlare?")
                        .font(AidaFont.frase)
                        .foregroundStyle(AidaColor.text)
                        .padding(.bottom, 8)
                        .accessibilityAddTraits(.isHeader)
                    if !caricato {
                        FiloCaricamento(righe: 3)
                    } else {
                        if let v = associazione, v.isLinked, let a = v.association {
                            let referente = a.referent?.name ?? a.name
                            RigaPersona(titolo: referente, sottotitolo: [a.referent?.role, a.name].compactMap { $0 }.joined(separator: " · "), azione: a.phone == nil ? nil : "Chiama") {
                                Avatar(name: referente, size: 52)
                            } onTap: {
                                if a.phone != nil { Directions.call(a.phone) } else { dismiss(); router.mostraAssociazione() }
                            }
                            Linea()
                        }
                        if let c = centro {
                            RigaPersona(titolo: "Centro Screening", sottotitolo: c.hours, azione: "Chiama") {
                                SimboloTondo(simbolo: "phone", size: 52)
                            } onTap: {
                                Directions.call(c.phone)
                            }
                            Linea()
                        }
                        RigaPersona(titolo: "È un'emergenza", sottotitolo: "Chiama subito il 112", azione: "112") {
                            Image(systemName: "cross.case")
                                .font(.system(size: 21, weight: .medium))
                                .foregroundStyle(AidaStatus.critical)
                                .frame(width: 52, height: 52)
                                .background(AidaStatus.criticalSoft, in: Circle())
                                .accessibilityHidden(true)
                        } onTap: {
                            Directions.call(centro?.emergency ?? "112")
                        }
                    }
                }
                .padding(20)
            }
            .background(AidaColor.bg)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Chiudi") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .task {
            associazione = try? await APIClient.shared.get("/me/association", subject: session.subjectHeader)
            if let p: ProfileResponse = try? await APIClient.shared.get("/me/profile") { centro = p.assistance }
            withAnimation(AidaMotion.morbida) { caricato = true }
        }
    }
}
