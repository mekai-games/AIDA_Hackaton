import SwiftUI

// La presenza di Aida: il logo ORIGINALE (immagine `AidaIcon`, mai ridisegnata) con cinque stati animati.
// Si muove l'immagine intera; attorno si disegna un'aura con il tratto del filo (docs/redesign/08-motion.md).

enum StatoAida: Equatable {
    case riposo, ascolto, elaborazione, comunicazione, completamento

    var descrizione: String {
        switch self {
        case .riposo: return "Aida"
        case .ascolto: return "Aida ti sta ascoltando"
        case .elaborazione: return "Aida sta elaborando"
        case .comunicazione: return "Aida sta parlando"
        case .completamento: return "Aida ha completato l'operazione"
        }
    }
}

/// Parametri animabili del movimento: si interpolano in 320 ms a ogni cambio di stato.
struct MotoAida: VectorArithmetic {
    var respiro: CGFloat = 0      // ampiezza del respiro (scala)
    var inclina: CGFloat = 0      // inclinazione fissa in gradi
    var oscilla: CGFloat = 0      // oscillazione in gradi
    var rimbalzo: CGFloat = 0     // rimbalzo verticale in punti
    var scala: CGFloat = 0        // scala aggiuntiva
    var anello: CGFloat = 0       // aura: anello dell'ascolto
    var giro: CGFloat = 0         // aura: tratto che gira (elaborazione)
    var onda: CGFloat = 0         // aura: filo che vibra (comunicazione)
    var chiuso: CGFloat = 0       // aura: anello pieno (completamento)

    init() {}

    init(_ s: StatoAida) {
        switch s {
        case .riposo: respiro = 1
        case .ascolto: inclina = 4; scala = 0.04; anello = 1
        case .elaborazione: oscilla = 2; giro = 1
        case .comunicazione: rimbalzo = 1; onda = 1; respiro = 0.4
        case .completamento: chiuso = 1
        }
    }

    static var zero: MotoAida { MotoAida() }
    static func + (a: MotoAida, b: MotoAida) -> MotoAida { a.combina(b) { $0 + $1 } }
    static func - (a: MotoAida, b: MotoAida) -> MotoAida { a.combina(b) { $0 - $1 } }
    mutating func scale(by k: Double) { self = combina(self) { x, _ in x * CGFloat(k) } }
    var magnitudeSquared: Double {
        Double(respiro * respiro + inclina * inclina + oscilla * oscilla + rimbalzo * rimbalzo + scala * scala + anello * anello + giro * giro + onda * onda + chiuso * chiuso)
    }

    private func combina(_ o: MotoAida, _ f: (CGFloat, CGFloat) -> CGFloat) -> MotoAida {
        var r = MotoAida()
        r.respiro = f(respiro, o.respiro); r.inclina = f(inclina, o.inclina); r.oscilla = f(oscilla, o.oscilla)
        r.rimbalzo = f(rimbalzo, o.rimbalzo); r.scala = f(scala, o.scala); r.anello = f(anello, o.anello)
        r.giro = f(giro, o.giro); r.onda = f(onda, o.onda); r.chiuso = f(chiuso, o.chiuso)
        return r
    }
}

/// Logo + aura, ridisegnati a ogni fotogramma con i parametri interpolati.
private struct ScenaAida: View, Animatable {
    var moto: MotoAida
    var livello: CGFloat
    var chiusura: CGFloat
    var lato: CGFloat
    var fermo: Bool

    var animatableData: AnimatablePair<MotoAida, AnimatablePair<CGFloat, CGFloat>> {
        get { AnimatablePair(moto, AnimatablePair(livello, chiusura)) }
        set { moto = newValue.first; livello = newValue.second.first; chiusura = newValue.second.second }
    }

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 40.0, paused: fermo)) { ctx in
            let t: Double = fermo ? 0 : ctx.date.timeIntervalSinceReferenceDate
            let sRespiro = CGFloat(sin(t * 2 * Double.pi / 4))
            let sOscilla = CGFloat(sin(t * 2 * Double.pi / 1.7))
            let sRimbalzo = CGFloat(abs(sin(t * 2 * Double.pi / 0.95)))
            let respiro: CGFloat = 1 + moto.respiro * 0.015 * (1 + sRespiro)
            let scala: CGFloat = respiro + moto.scala + moto.anello * livello * 0.03
            let gradi: CGFloat = moto.inclina + moto.oscilla * sOscilla
            let dy: CGFloat = -moto.rimbalzo * (1.5 + livello * 3.5) * sRimbalzo
            ZStack {
                Canvas { g, size in aura(&g, size: size, t: t) }
                    .frame(width: lato * 1.7, height: lato * 1.7)
                Image("AidaIcon")
                    .resizable()
                    .interpolation(.high)
                    .scaledToFit()
                    .frame(width: lato, height: lato)
                    .shadow(color: AidaBrand.tealInk.opacity(0.14), radius: lato * 0.1, y: lato * 0.05)
                    .scaleEffect(scala)
                    .rotationEffect(.degrees(Double(gradi)))
                    .offset(y: dy)
            }
        }
        .frame(width: lato * 1.7, height: lato * 1.7)
    }

    /// L'aura è fatta di filo: stesso spessore, estremità tonde. Non tocca mai il disegno del logo.
    private func aura(_ g: inout GraphicsContext, size: CGSize, t: Double) {
        let c = CGPoint(x: size.width / 2, y: size.height / 2)
        let base = lato * 0.66
        let spessore = max(1.5, lato * 0.028)
        let stile = StrokeStyle(lineWidth: spessore, lineCap: .round, lineJoin: .round)

        // Ascolto: un anello che si allarga con il volume della voce (corallo: sta parlando una persona).
        if moto.anello > 0.01 {
            let r = base + livello * lato * 0.16
            var p = Path()
            p.addEllipse(in: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
            g.stroke(p, with: .color(AidaColor.human.opacity(0.9 * moto.anello)), style: stile)
            let r2 = r + lato * 0.08 + livello * lato * 0.1
            var p2 = Path()
            p2.addEllipse(in: CGRect(x: c.x - r2, y: c.y - r2, width: r2 * 2, height: r2 * 2))
            g.stroke(p2, with: .color(AidaColor.human.opacity(0.35 * moto.anello * livello)), style: stile)
        }

        // Elaborazione: un tratto tratteggiato che gira attorno al logo (1,4 s a giro).
        if moto.giro > 0.01 {
            let inizio = Angle.radians(t * 2 * .pi / 1.4)
            var p = Path()
            p.addArc(center: c, radius: base, startAngle: inizio, endAngle: inizio + .degrees(250), clockwise: false)
            g.stroke(p, with: .color(AidaColor.thread.opacity(0.95 * moto.giro)), style: StrokeStyle(lineWidth: spessore, lineCap: .round, dash: [1.5, spessore * 3.2]))
        }

        // Comunicazione: il filo attorno vibra come un'onda.
        if moto.onda > 0.01 {
            var p = Path()
            let passi = 96
            for i in 0...passi {
                let a = Double(i) / Double(passi) * 2 * .pi
                let amp = lato * (0.018 + 0.04 * livello)
                let r = base + CGFloat(sin(a * 7 + t * 6)) * amp
                let pt = CGPoint(x: c.x + CGFloat(cos(a)) * r, y: c.y + CGFloat(sin(a)) * r)
                if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
            }
            p.closeSubpath()
            g.stroke(p, with: .color(AidaColor.thread.opacity(0.9 * moto.onda)), style: stile)
        }

        // Completamento: l'anello si chiude e diventa pieno.
        if moto.chiuso > 0.01 {
            var p = Path()
            p.addArc(center: c, radius: base, startAngle: .degrees(-90), endAngle: .degrees(-90 + 360 * Double(chiusura)), clockwise: false)
            g.stroke(p, with: .color(AidaStatus.confirmed.opacity(moto.chiuso)), style: stile)
        }
    }
}

struct PresenzaAida: View {
    var stato: StatoAida = .riposo
    /// Lato del logo in punti. Il logo sorgente è largo 190 px: oltre 96 pt risulta sfocato.
    var lato: CGFloat = 96
    /// Volume della voce 0…1 (microfono in ascolto, voce di Aida in comunicazione).
    var livello: CGFloat = 0
    var frase: String? = nil

    @State private var moto = MotoAida(.riposo)
    @State private var chiusura: CGFloat = 0
    @State private var colpo = false
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        VStack(spacing: lato * 0.04) {
            ScenaAida(moto: moto, livello: reduce ? 0 : livello, chiusura: chiusura, lato: min(lato, 96), fermo: reduce)
                .scaleEffect(colpo ? 0.93 : 1)
                .animation(.easeOut(duration: 0.12), value: livello)
            if let frase {
                Text(frase)
                    .font(AidaFont.serif(21, relativeTo: .title3, grande: false))
                    .foregroundStyle(AidaColor.text)
                    .multilineTextAlignment(.center)
                    .contentTransition(.opacity)
                    .animation(.easeInOut(duration: AidaMotion.breve), value: frase)
                    .accessibilityAddTraits(.updatesFrequently)
            }
        }
        .onAppear { moto = MotoAida(stato); if stato == .completamento { chiusura = 1 } }
        .onChange(of: stato) { _, nuovo in
            withAnimation(reduce ? nil : .easeInOut(duration: AidaMotion.media)) { moto = MotoAida(nuovo) }
            if nuovo == .completamento {
                chiusura = reduce ? 1 : 0
                withAnimation(reduce ? nil : .easeOut(duration: AidaMotion.ampia)) { chiusura = 1 }
                guard !reduce else { return }
                colpo = true
                withAnimation(AidaMotion.viva.delay(0.08)) { colpo = false }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(frase ?? stato.descrizione)
    }
}
