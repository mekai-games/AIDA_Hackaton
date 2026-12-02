import SwiftUI

// Movimento condiviso (docs/redesign/08-motion.md). Ogni animazione risponde a: cosa è cambiato,
// cosa sta succedendo, dove sono finito. Tutto rispetta Riduci movimento.

// MARK: - Titoli che entrano parola per parola (una sola volta)

struct BlurInText: View {
    let text: String
    var font: Font = AidaFont.titolo
    var delay: Double = 0
    var step: Double = 0.04
    var alignment: HorizontalAlignment = .leading
    @State private var visible = false
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        let words = text.split(separator: " ").map(String.init)
        FlowLayout(spacing: 0, lineSpacing: 2, alignment: alignment) {
            ForEach(Array(words.enumerated()), id: \.offset) { i, w in
                Text(w + (i < words.count - 1 ? " " : ""))
                    .font(font)
                    .blur(radius: visible || reduce ? 0 : 8)
                    .opacity(visible || reduce ? 1 : 0)
                    .offset(y: visible || reduce ? 0 : 8)
                    .animation(reduce ? nil : .easeOut(duration: AidaMotion.ampia).delay(delay + Double(min(i, 8)) * step), value: visible)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
        .accessibilityAddTraits(.isHeader)
        .onAppear { visible = true }
    }
}

/// Layout a capo automatico. Righe calcolate allo stesso modo in misura e posa.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8
    var lineSpacing: CGFloat = 8
    var alignment: HorizontalAlignment = .leading

    private func rows(_ subviews: Subviews, maxW: CGFloat) -> [[(index: Int, size: CGSize)]] {
        var rows: [[(index: Int, size: CGSize)]] = [[]]
        var x: CGFloat = 0
        for (i, v) in subviews.enumerated() {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > maxW + 0.5 { rows.append([]); x = 0 }
            rows[rows.count - 1].append((i, s))
            x += s.width + spacing
        }
        return rows.filter { !$0.isEmpty }
    }

    private func rowWidth(_ r: [(index: Int, size: CGSize)]) -> CGFloat {
        r.reduce(0) { $0 + $1.size.width } + spacing * CGFloat(max(r.count - 1, 0))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxW = proposal.width ?? .infinity
        let rs = rows(subviews, maxW: maxW)
        let h = rs.reduce(0) { $0 + ($1.map(\.size.height).max() ?? 0) } + lineSpacing * CGFloat(max(rs.count - 1, 0))
        let w = rs.map(rowWidth).max() ?? 0
        return CGSize(width: alignment == .leading ? w : (proposal.width ?? w), height: h)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let maxW = proposal.width ?? bounds.width
        var y = bounds.minY
        for r in rows(subviews, maxW: maxW) {
            let w = rowWidth(r)
            var x: CGFloat
            switch alignment {
            case .center: x = bounds.minX + (bounds.width - w) / 2
            case .trailing: x = bounds.maxX - w
            default: x = bounds.minX
            }
            let lineH = r.map(\.size.height).max() ?? 0
            for item in r {
                subviews[item.index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(item.size))
                x += item.size.width + spacing
            }
            y += lineH + lineSpacing
        }
    }
}

// MARK: - Cifra che sale al nuovo valore (comportamento 7, "Contatore")

struct CifraCheSale: View {
    let valore: Int
    var font: Font = .system(.title, design: .rounded, weight: .bold)
    @State private var mostrato = 0
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        Text("\(mostrato)")
            .font(font)
            .monospacedDigit()
            .contentTransition(.numericText(value: Double(mostrato)))
            .task(id: valore) {
                if reduce || valore <= mostrato { mostrato = valore; return }
                let passi = min(valore - mostrato, 12)
                let inizio = mostrato
                for i in 1...passi {
                    try? await Task.sleep(for: .milliseconds(Int(AidaMotion.ampia * 1000) / passi))
                    withAnimation(.easeOut(duration: AidaMotion.breve)) { mostrato = inizio + (valore - inizio) * i / passi }
                }
            }
            .accessibilityLabel("\(valore)")
    }
}

// MARK: - Segno di spunta

struct CheckShape: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX + r.width * 0.26, y: r.minY + r.height * 0.53))
        p.addLine(to: CGPoint(x: r.minX + r.width * 0.43, y: r.minY + r.height * 0.69))
        p.addLine(to: CGPoint(x: r.minX + r.width * 0.75, y: r.minY + r.height * 0.34))
        return p
    }
}

// MARK: - "Passo": gli elementi entrano in sequenza (8 px di salita, scarto 40 ms, al massimo otto)

struct PassoModifier: ViewModifier {
    var indice: Int
    @State private var shown = false
    @Environment(\.aidaReduceMotion) private var reduce
    func body(content: Content) -> some View {
        content
            .opacity(shown || reduce ? 1 : 0)
            .offset(y: shown || reduce ? 0 : 8)
            .onAppear {
                withAnimation(reduce ? nil : .easeOut(duration: AidaMotion.media).delay(Double(min(indice, 8)) * 0.04)) { shown = true }
            }
    }
}

extension View {
    /// Ingresso in sequenza: `indice` è la posizione dell'elemento nella schermata.
    func passo(_ indice: Int = 0) -> some View { modifier(PassoModifier(indice: indice)) }
}
