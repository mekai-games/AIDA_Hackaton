import SwiftUI

// La tessera: il quadrato morbido inclinato del logo, usato per i momenti importanti (un appuntamento).
// Il biglietto: l'appuntamento come foglio bianco, senza cerchi né sfumature.

// MARK: - Tessera con la data

struct Tessera: View {
    let data: Date
    var lato: CGFloat = 76
    /// Mostra il segno di spunta disegnato (conferma appena avvenuta o stato confermato).
    var spunta = false
    /// Tessera attenuata (appuntamento disdetto o passato).
    var attenuata = false
    @ScaledMetric(relativeTo: .title) private var scala: CGFloat = 1

    private var l: CGFloat { min(lato * min(scala, 1.25), 110) }

    var body: some View {
        VStack(spacing: -2) {
            Text(AidaDate.weekdayShort(data).uppercased().replacingOccurrences(of: ".", with: ""))
                .font(.system(size: l * 0.17, weight: .bold, design: .rounded))
                .opacity(0.85)
            Text(AidaDate.dayNumber(data))
                .font(.system(size: l * 0.42, weight: .bold, design: .rounded))
                .monospacedDigit()
            Text(AidaDate.monthShort(data).lowercased().replacingOccurrences(of: ".", with: ""))
                .font(.system(size: l * 0.17, weight: .semibold, design: .rounded))
                .opacity(0.85)
        }
        .foregroundStyle(AidaColor.accentContrast)
        .frame(width: l, height: l)
        .background(RoundedRectangle(cornerRadius: l * 0.22, style: .continuous).fill(attenuata ? AidaColor.textTertiary : AidaColor.accent))
        .rotationEffect(.degrees(-6))
        .overlay(alignment: .bottomTrailing) {
            if spunta {
                SpuntaDisegnata(lato: l * 0.34)
                    .offset(x: l * 0.1, y: l * 0.06)
                    .transition(.scale(scale: 0.3).combined(with: .opacity))
            }
        }
        .accessibilityHidden(true)
    }
}

/// Segno di spunta che si disegna dentro un punto pieno: la conferma di Aida.
struct SpuntaDisegnata: View {
    var lato: CGFloat = 26
    var colore: Color = AidaStatus.confirmed
    @State private var on = false
    @Environment(\.aidaReduceMotion) private var reduce

    var body: some View {
        ZStack {
            Circle().fill(colore)
            Circle().strokeBorder(AidaColor.surface, lineWidth: lato * 0.09)
            CheckShape()
                .trim(from: 0, to: on || reduce ? 1 : 0)
                .stroke(.white, style: StrokeStyle(lineWidth: lato * 0.11, lineCap: .round, lineJoin: .round))
        }
        .frame(width: lato, height: lato)
        .scaleEffect(on || reduce ? 1 : 0.4)
        .onAppear { withAnimation(reduce ? nil : AidaMotion.viva.delay(0.05)) { on = true } }
        .accessibilityHidden(true)
    }
}

// MARK: - Stato dell'appuntamento in una parola (niente badge)

struct ParolaStato: View {
    let testo: String
    var colore: Color
    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(colore).frame(width: 7, height: 7)
            Text(testo).font(.footnote.weight(.semibold)).foregroundStyle(colore)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Stato: \(testo)")
    }
}

extension Appointment {
    /// Stato in una parola e colore semantico.
    var parolaStato: (testo: String, colore: Color) {
        switch status {
        case "confirmed": return ("Confermato", AidaStatus.confirmed)
        case "rescheduled": return ("Spostato e confermato", AidaStatus.confirmed)
        case "cancelled": return ("Disdetto", AidaStatus.cancelled)
        case "completed": return ("Svolto", AidaStatus.completed)
        default: return ("Da confermare", AidaStatus.pending)
        }
    }

    /// "Mercoledì 9 dicembre alle 17:30, Ospedale Centrale"
    var fraseCompleta: String { "\(dateLabel.capFirst) alle \(timeLabel), \(site.name)" }
}

// MARK: - Biglietto dell'appuntamento

struct BigliettoAppuntamento: View {
    let appuntamento: Appointment
    /// Versione ridotta (dentro una risposta di Aida o un passo del percorso): senza indirizzo.
    var compatto = false
    /// Fa comparire la spunta sulla tessera con animazione (conferma appena avvenuta).
    var appenaConfermato = false

    var body: some View {
        let a = appuntamento
        VStack(alignment: .leading, spacing: compatto ? 0 : 16) {
            HStack(alignment: .center, spacing: 18) {
                Tessera(data: a.start, lato: compatto ? 64 : 80, spunta: a.isConfirmed || appenaConfermato, attenuata: a.status == "cancelled")
                    .padding(.leading, 4)
                VStack(alignment: .leading, spacing: 3) {
                    Text(a.timeLabel)
                        .font(.system(compatto ? .title : .largeTitle, design: .rounded, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(AidaColor.text)
                    Text(a.title).font(.headline).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                    Text(a.site.name).font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            if !compatto {
                Rectangle().fill(AidaColor.line).frame(height: 1)
                // Stato e indirizzo su una riga; con testo grande vanno su due.
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        ParolaStato(testo: a.parolaStato.testo, colore: a.parolaStato.colore).fixedSize()
                        Spacer(minLength: 8)
                        Text(a.site.address).font(.footnote).foregroundStyle(AidaColor.textSecondary).fixedSize()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary)
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        ParolaStato(testo: a.parolaStato.testo, colore: a.parolaStato.colore)
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Text(a.site.address).font(.footnote).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 8)
                            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary)
                        }
                    }
                }
            }
        }
        .padding(compatto ? 16 : 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foglio(raggio: AidaRadius.xl)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(a.title). \(a.fraseCompleta), \(a.site.address). \(a.parolaStato.testo).")
    }
}

/// Una data proposta per lo spostamento, come biglietto piccolo.
struct BigliettoProposta: View {
    let proposta: SlotOption
    var selezionata = false

    var body: some View {
        HStack(spacing: 16) {
            Tessera(data: proposta.start, lato: 58)
            VStack(alignment: .leading, spacing: 2) {
                Text("\(AidaDate.long(proposta.startsAt).capFirst)")
                    .font(.headline).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
                Text("ore \(AidaDate.time(proposta.startsAt)) · \(proposta.siteName)")
                    .font(.subheadline).foregroundStyle(AidaColor.textSecondary).fixedSize(horizontal: false, vertical: true)
                Text("\(proposta.travelMinutes) minuti da casa").font(.footnote).foregroundStyle(AidaColor.textTertiary)
            }
            Spacer(minLength: 0)
            Image(systemName: selezionata ? "checkmark.circle.fill" : "chevron.right")
                .font(selezionata ? .title3 : .footnote.weight(.semibold))
                .foregroundStyle(selezionata ? AidaStatus.confirmed : AidaColor.textTertiary)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foglio(raggio: AidaRadius.sheet)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(AidaDate.long(proposta.startsAt)) alle \(AidaDate.time(proposta.startsAt)), \(proposta.siteName), \(proposta.travelMinutes) minuti da casa")
    }
}
