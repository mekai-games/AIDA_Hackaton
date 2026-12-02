import AVFoundation
import EventKit
import MapKit
import Speech
import SwiftUI
import UIKit

// MARK: - Calendario (accesso in sola scrittura, previa autorizzazione)

@MainActor
enum CalendarService {
    enum Outcome { case added, denied, failed(String) }

    static func add(_ a: Appointment) async -> Outcome {
        let store = EKEventStore()
        do {
            let granted = try await store.requestWriteOnlyAccessToEvents()
            guard granted else { return .denied }
            let ev = EKEvent(eventStore: store)
            ev.title = "Appuntamento di prevenzione"
            ev.location = "\(a.site.name), \(a.site.address)"
            ev.notes = "\(a.title)\n\(a.adminNotes ?? "Porta la tessera sanitaria.")\nPer cambiare data usa l'app Aida."
            ev.startDate = a.start
            ev.endDate = a.end
            ev.addAlarm(EKAlarm(relativeOffset: -24 * 3600))
            ev.calendar = store.defaultCalendarForNewEvents
            try store.save(ev, span: .thisEvent)
            return .added
        } catch {
            return .failed(error.localizedDescription)
        }
    }

    /// Evento di prevenzione (accesso libero o iscrizione): nel calendario con il luogo e un promemoria il giorno prima.
    static func add(_ e: PreventionEvent) async -> Outcome {
        let store = EKEventStore()
        do {
            let granted = try await store.requestWriteOnlyAccessToEvents()
            guard granted else { return .denied }
            guard let start = AidaDate.parse(e.startsAt), let end = AidaDate.parse(e.endsAt) else { return .failed("data non valida") }
            let ev = EKEvent(eventStore: store)
            ev.title = e.title
            ev.location = [e.place.name, e.place.address].compactMap { $0 }.joined(separator: ", ")
            ev.notes = "\(e.kindLabel) · \(e.organizer.name)\n\(e.description)"
            ev.startDate = start
            ev.endDate = end
            ev.addAlarm(EKAlarm(relativeOffset: -24 * 3600))
            ev.calendar = store.defaultCalendarForNewEvents
            try store.save(ev, span: .thisEvent)
            return .added
        } catch {
            return .failed(error.localizedDescription)
        }
    }
}

// MARK: - Indicazioni stradali e contatti

@MainActor
enum Directions {
    static func open(name: String, address: String, lat: Double?, lng: Double?) {
        if let lat, let lng {
            let item = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng)))
            item.name = name
            item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDefault])
        } else if let url = URL(string: "maps://?q=\((name + ", " + address).addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")") {
            UIApplication.shared.open(url)
        }
    }

    static func call(_ phone: String?) {
        guard let phone else { return }
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        if let url = URL(string: "tel:\(digits)") { UIApplication.shared.open(url) }
    }

    static func mail(_ email: String?) {
        guard let email, let url = URL(string: "mailto:\(email)") else { return }
        UIApplication.shared.open(url)
    }
}

// MARK: - Voce: riconoscimento (it-IT) e lettura delle risposte

/// Motore audio separato dal MainActor: il tap del microfono gira su un thread audio.
nonisolated final class AudioCapture: @unchecked Sendable {
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "it-IT"))

    init() {}

    static func authorize() async -> Bool {
        let speech = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
            SFSpeechRecognizer.requestAuthorization { status in c.resume(returning: status == .authorized) }
        }
        let mic = await AVAudioApplication.requestRecordPermission()
        return speech && mic
    }

    func start(onText: @escaping @Sendable (String, Bool) -> Void, onLevel: @escaping @Sendable (Float) -> Void, onError: @escaping @Sendable (String) -> Void) {
        guard let recognizer, recognizer.isAvailable else { onError("Riconoscimento vocale non disponibile."); return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker])
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let req = SFSpeechAudioBufferRecognitionRequest()
            req.shouldReportPartialResults = true
            if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = false }
            request = req
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            input.removeTap(onBus: 0)
            nonisolated(unsafe) let sink = req
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                sink.append(buffer)
                guard let ch = buffer.floatChannelData?[0] else { return }
                let n = Int(buffer.frameLength)
                var sum: Float = 0
                for i in 0..<n { sum += ch[i] * ch[i] }
                let rms = sqrt(sum / Float(max(n, 1)))
                onLevel(min(1, rms * 12))
            }
            engine.prepare()
            try engine.start()
            task = recognizer.recognitionTask(with: req) { result, error in
                if let result { onText(result.bestTranscription.formattedString, result.isFinal) }
                if let error, result == nil { onError(error.localizedDescription) }
            }
        } catch {
            onError(error.localizedDescription)
        }
    }

    func stop() {
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.finish()
        request = nil
        task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

/// Eventi reali della sintesi vocale: ogni parola pronunciata muove il filo (nessuna barra finta).
private final class SpeechEvents: NSObject, AVSpeechSynthesizerDelegate, @unchecked Sendable {
    var onWord: (@Sendable (Int) -> Void)?
    var onFinish: (@Sendable () -> Void)?
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString characterRange: NSRange, utterance: AVSpeechUtterance) { onWord?(characterRange.length) }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { onFinish?() }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { onFinish?() }
}

@MainActor
@Observable
final class VoiceAssistant {
    enum State: Equatable { case idle, listening, unavailable(String) }
    var state: State = .idle
    var transcript = ""
    /// Cronologia dei livelli (microfono in ascolto, parole pronunciate quando Aida parla): disegna l'onda del filo.
    var levels: [CGFloat] = Array(repeating: 0, count: 32)
    var isSpeaking = false
    /// Livello attuale 0…1.
    var livello: CGFloat { levels.last ?? 0 }

    private let capture = AudioCapture()
    private let synth = AVSpeechSynthesizer()
    private let events = SpeechEvents()
    private var voce: CGFloat = 0
    private var decadimento: Task<Void, Never>?

    init() {
        synth.delegate = events
        events.onWord = { [weak self] n in Task { @MainActor in self?.voce = min(1, 0.4 + CGFloat(n) * 0.07) } }
        events.onFinish = { [weak self] in Task { @MainActor in self?.fineParlato() } }
    }

    func requestPermissions() async -> Bool {
        await AudioCapture.authorize()
    }

    func startListening() async {
        stopSpeaking()
        guard await requestPermissions() else {
            state = .unavailable("Per parlare con Aida consenti microfono e riconoscimento vocale nelle Impostazioni.")
            return
        }
        transcript = ""
        state = .listening
        capture.start(
            onText: { [weak self] text, _ in Task { @MainActor in self?.transcript = text } },
            onLevel: { [weak self] level in Task { @MainActor in self?.push(level: CGFloat(level)) } },
            onError: { [weak self] msg in Task { @MainActor in
                guard let self, self.state == .listening, self.transcript.isEmpty else { return }
                self.capture.stop()
                self.state = .unavailable("Voce non disponibile: \(msg)")
            } }
        )
    }

    /// Ferma l'ascolto e restituisce la trascrizione da inviare.
    func stopListening() -> String {
        capture.stop()
        if case .listening = state { state = .idle }
        azzera()
        return transcript.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func clearUnavailable() {
        if case .unavailable = state { state = .idle }
    }

    private func push(level: CGFloat) {
        levels.removeFirst()
        levels.append(max(0, min(1, level)))
    }

    private func azzera() { levels = Array(repeating: 0, count: levels.count) }

    func speak(_ text: String) {
        guard !text.isEmpty else { return }
        stopSpeaking()
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: "it-IT")
        u.rate = 0.46
        u.pitchMultiplier = 1.02
        synth.speak(u)
        isSpeaking = true
        voce = 0.3
        decadimento?.cancel()
        decadimento = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(70))
                guard let self, self.isSpeaking else { return }
                self.push(level: self.voce)
                self.voce *= 0.8
            }
        }
    }

    private func fineParlato() {
        isSpeaking = false
        decadimento?.cancel()
        azzera()
    }

    func stopSpeaking() {
        if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
        fineParlato()
    }
}
