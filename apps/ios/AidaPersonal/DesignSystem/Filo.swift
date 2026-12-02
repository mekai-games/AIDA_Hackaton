import SwiftUI

// Il filo: il segno grafico di Aida (docs/redesign/02-direzione-artistica.md).
// Tratteggiato = non ancora raggiunto / da fare. Pieno = raggiunto / fatto. Spirale = telefonata.
// Impulso = qualcosa sta accadendo adesso (menta: Aida; corallo: una persona).

enum FiloStile: Equatable { case pieno, tratteggiato }

enum FiloMetrica {
    static let spessore: CGFloat = 2.5
    static let tratteggio: [CGFloat] = [1.5, 7]
}

// MARK: - Tratto verticale (percorso)

/// Tratto verticale del filo. `progresso` 0…1 lo disegna dall'alto verso il basso.
struct FiloVerticale: View {
    var stile: FiloStile = .pieno
    var colore: Color = AidaColor.thread
    var progresso: CGFloat = 1

    var body: some View {
        GeometryReader { g in
            Path { p in
                p.move(to: CGPoint(x: g.size.width / 2, y: 0))
                p.addLine(to: CGPoint(x: g.size.width / 2, y: g.size.height))
            }
            .trim(from: 0, to: progresso)
            .stroke(
                colore.opacity(stile == .pieno ? 1 : 0.6),
                style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round, dash: stile == .pieno ? [] : FiloMetrica.tratteggio)
            )
        }
        .accessibilityHidden(true)
    }
}

// MARK: - Tratto orizzontale

struct FiloOrizzontale: View {
    var stile: FiloStile = .pieno
    var colore: Color = AidaColor.thread
    var progresso: CGFloat = 1

    var body: some View {
        GeometryReader { g in
            Path { p in
                p.move(to: CGPoint(x: 0, y: g.size.height / 2))
                p.addLine(to: CGPoint(x: g.size.width, y: g.size.height / 2))
            }
            .trim(from: 0, to: progresso)
            .stroke(
                colore.opacity(stile == .pieno ? 1 : 0.6),
                style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round, dash: stile == .pieno ? [] : FiloMetrica.tratteggio)
            )
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

// MARK: - Stato a tappe (richieste, percorsi brevi)

/// Mini filo a tappe: le tappe raggiunte sono piene, le successive tratteggiate.
/// Con VoiceOver si legge come frase ("Inviata, non ancora presa in carico").
struct FiloStato: View {
    let tappe: [String]
    /// Numero di tappe raggiunte (1 = solo la prima).
    let raggiunte: Int
    var colore: Color = AidaColor.thread
    var mostraEtichette = true
    @State private var disegnato = false
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 0) {
                ForEach(Array(tappe.enumerated()), id: \.offset) { i, _ in
                    punto(i)
                    if i < tappe.count - 1 {
                        FiloOrizzontale(stile: i < raggiunte - 1 ? .pieno : .tratteggiato, colore: colore, progresso: disegnato || reduce ? 1 : 0)
                            .animation(reduce ? nil : .easeOut(duration: AidaMotion.ampia).delay(Double(i) * 0.12), value: disegnato)
                    }
                }
            }
            if mostraEtichette {
                HStack(spacing: 0) {
                    ForEach(Array(tappe.enumerated()), id: \.offset) { i, t in
                        Text(t)
                            .font(.caption)
                            .fontWeight(i == raggiunte - 1 ? .semibold : .regular)
                            .foregroundStyle(i < raggiunte ? AidaColor.text : AidaColor.textTertiary)
                            .frame(maxWidth: .infinity, alignment: i == 0 ? .leading : i == tappe.count - 1 ? .trailing : .center)
                    }
                }
            }
        }
        .onAppear { disegnato = true }
        .accessibilityElement()
        .accessibilityLabel(frase)
    }

    private func punto(_ i: Int) -> some View {
        ZStack {
            if i < raggiunte {
                Circle().fill(colore)
            } else {
                Circle().fill(AidaColor.bg)
                Circle().strokeBorder(colore.opacity(0.6), lineWidth: 2)
            }
        }
        .frame(width: 12, height: 12)
    }

    private var frase: String {
        guard !tappe.isEmpty else { return "" }
        let fatto = tappe[max(0, min(raggiunte, tappe.count) - 1)]
        if raggiunte >= tappe.count { return fatto }
        return "\(fatto), non ancora \(tappe[min(raggiunte, tappe.count - 1)].lowercased())"
    }
}

// MARK: - Onda (il filo vibra con la voce)

/// Il filo come forma d'onda: l'ampiezza segue la cronologia dei livelli reali (microfono o voce di Aida).
/// A riposo è una linea piatta; con Riduci movimento l'onda non scorre.
struct FiloOnda: View {
    var livelli: [CGFloat]
    var attiva: Bool
    var colore: Color = AidaColor.thread
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 40.0, paused: !attiva || reduce)) { ctx in
            Canvas { g, size in
                let t = ctx.date.timeIntervalSinceReferenceDate
                var p = Path()
                let mid = size.height / 2
                let n = max(livelli.count, 2)
                let passo: CGFloat = 2
                var x: CGFloat = 0
                p.move(to: CGPoint(x: 0, y: mid))
                while x <= size.width {
                    let u = x / max(size.width, 1)
                    let pos = u * CGFloat(n - 1)
                    let i = min(Int(pos), n - 2)
                    let f = pos - CGFloat(i)
                    let a = livelli.isEmpty ? 0 : livelli[i] * (1 - f) + livelli[min(i + 1, livelli.count - 1)] * f
                    let inviluppo = sin(.pi * u)
                    let fase = reduce ? 0 : t * 5.2
                    let y = mid + sin(Double(u) * 22 + fase) * Double((attiva ? a : 0) * inviluppo * (size.height * 0.46))
                    p.addLine(to: CGPoint(x: x, y: y))
                    x += passo
                }
                g.stroke(p, with: .color(colore.opacity(attiva ? 1 : 0.45)), style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round, lineJoin: .round))
            }
        }
        .frame(height: 44)
        .accessibilityHidden(true)
    }
}

// MARK: - Spirale (telefonata)

/// Il cavo a spirale del telefono fisso: usato nel benvenuto e nelle righe di contatto telefonico.
struct FiloSpirale: Shape {
    var giri: Int = 7
    func path(in r: CGRect) -> Path {
        var p = Path()
        let passo = r.width / CGFloat(giri)
        let raggio = min(r.height / 2, passo * 0.62)
        p.move(to: CGPoint(x: r.minX, y: r.midY))
        var x = r.minX
        for _ in 0..<giri {
            p.addCurve(
                to: CGPoint(x: x + passo, y: r.midY),
                control1: CGPoint(x: x + passo * 1.15, y: r.midY - raggio * 2.1),
                control2: CGPoint(x: x - passo * 0.15, y: r.midY + raggio * 2.1)
            )
            x += passo
        }
        return p
    }
}

// MARK: - Caricamento a filo

/// Caricamento: fili tratteggiati che scorrono nella posizione dei contenuti. All'arrivo dei dati lasciano il posto al contenuto.
struct FiloCaricamento: View {
    var righe: Int = 3
    @State private var fase: CGFloat = 0
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        VStack(alignment: .leading, spacing: 26) {
            ForEach(0..<righe, id: \.self) { i in
                GeometryReader { g in
                    Path { p in
                        p.move(to: CGPoint(x: 0, y: 3))
                        p.addLine(to: CGPoint(x: g.size.width * larghezza(i), y: 3))
                    }
                    .stroke(AidaColor.thread.opacity(0.55), style: StrokeStyle(lineWidth: FiloMetrica.spessore, lineCap: .round, dash: FiloMetrica.tratteggio, dashPhase: reduce ? 0 : -fase))
                }
                .frame(height: 6)
            }
        }
        .padding(.vertical, 18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .onAppear {
            guard !reduce else { return }
            withAnimation(.linear(duration: 1.1).repeatForever(autoreverses: false)) { fase = 34 }
        }
        .accessibilityElement()
        .accessibilityLabel("Caricamento")
    }

    private func larghezza(_ i: Int) -> CGFloat { [0.82, 0.56, 0.7, 0.44][i % 4] }
}

// MARK: - Impulso lungo un filo verticale

/// Un punto luminoso che percorre il filo una volta: "qualcosa è appena successo".
struct ImpulsoVerticale: View {
    var colore: Color = AidaColor.aida
    var attivo: Bool
    @State private var t: CGFloat = 0
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        GeometryReader { g in
            Circle()
                .fill(colore)
                .frame(width: 8, height: 8)
                .shadow(color: colore.opacity(0.9), radius: 5)
                .position(x: g.size.width / 2, y: g.size.height * t)
                .opacity(attivo && !reduce && t > 0 && t < 1 ? 1 : 0)
        }
        .onChange(of: attivo) { _, on in
            guard on, !reduce else { return }
            t = 0.001
            withAnimation(.easeInOut(duration: AidaMotion.impulso)) { t = 0.999 }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
