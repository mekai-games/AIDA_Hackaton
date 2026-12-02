import SwiftUI

// Componenti condivisi di Aida Personal (versione 2, "Il filo"), costruiti sui token generati.
// Tre livelli soltanto: fondo (avorio), foglio (bianco, senza bordo), campo (quiete/menta). Liste = righe, non card.

// MARK: - Tipografia (SF Pro Rounded per titoli e cifre)

enum AidaFont {
    /// Titolo di schermata.
    static let titolo = Font.system(.largeTitle, design: .rounded, weight: .bold)
    /// La frase principale della schermata (28 pt).
    static let frase = Font.system(.title, design: .rounded, weight: .semibold)
    /// Risposta di Aida (22 pt).
    static let risposta = Font.system(.title2, design: .default, weight: .regular)
    /// Titolo di gruppo.
    static let gruppo = Font.system(.title3, design: .rounded, weight: .semibold)
    /// Testo grande di lettura.
    static let testoGrande = Font.system(.title3, design: .default, weight: .regular)
}

// MARK: - Superfici

extension View {
    /// Il foglio: piano bianco sollevato, senza bordo, con un'ombra appena percettibile.
    func foglio(raggio: CGFloat = AidaRadius.sheet) -> some View {
        modifier(FoglioModifier(raggio: raggio))
    }

    /// Campo di riposo (quiete): fondo tenue, senza ombra.
    func campoQuiete(raggio: CGFloat = AidaRadius.sheet) -> some View {
        background(AidaColor.calm, in: RoundedRectangle(cornerRadius: raggio, style: .continuous))
    }
}

private struct FoglioModifier: ViewModifier {
    var raggio: CGFloat
    @Environment(\.colorScheme) private var scheme
    func body(content: Content) -> some View {
        content
            .background(AidaColor.surface, in: RoundedRectangle(cornerRadius: raggio, style: .continuous))
            .shadow(color: AidaBrand.tealInk.opacity(scheme == .dark ? 0 : 0.07), radius: 18, y: 8)
    }
}

extension View {
    /// Nelle schermate senza barra di navigazione: i contenuti che scorrono non passano sotto l'orologio.
    func velaBarraDiStato() -> some View {
        overlay(alignment: .top) {
            Color.clear
                .frame(height: 0)
                .background(AidaColor.bg.ignoresSafeArea(edges: .top))
                .accessibilityHidden(true)
        }
    }
}

/// Fondo di lettura: avorio pieno, nessuna sfumatura.
struct AidaBackground: View {
    var body: some View { AidaColor.bg.ignoresSafeArea() }
}

/// Separatore sottile tra righe.
struct Linea: View {
    var body: some View { Rectangle().fill(AidaColor.line).frame(height: 1).accessibilityHidden(true) }
}

struct TitoloGruppo: View {
    let testo: String
    init(_ testo: String) { self.testo = testo }
    var body: some View {
        Text(testo)
            .font(AidaFont.gruppo)
            .foregroundStyle(AidaColor.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Pulsanti (alti 56 pt)

struct AidaPrimaryButtonStyle: ButtonStyle {
    var tint: Color = AidaColor.accent
    var testo: Color = AidaColor.accentContrast
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(testo)
            .padding(.horizontal, AidaSpace.s5)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(tint.opacity(enabled ? 1 : 0.45), in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(AidaMotion.viva, value: configuration.isPressed)
    }
}

struct AidaSecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(AidaColor.accent.opacity(enabled ? 1 : 0.45))
            .padding(.horizontal, AidaSpace.s5)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(AidaColor.calm, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(AidaMotion.viva, value: configuration.isPressed)
    }
}

/// Pulsante di solo testo (azione secondaria sotto la principale).
struct AidaTextButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(AidaColor.accent)
            .frame(minHeight: 48)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.55 : 1)
    }
}

/// Azione grande della griglia 2×2 (Indicazioni, Calendario, Chiama, Chiedi un accompagnatore).
struct AzioneGrande: View {
    let titolo: String
    let simbolo: String
    var persona = false
    let azione: () -> Void

    var body: some View {
        Button { Haptics.tap(); azione() } label: {
            VStack(alignment: .leading, spacing: 10) {
                Image(systemName: simbolo)
                    .font(.title2.weight(.medium))
                    .foregroundStyle(persona ? AidaColor.humanText : AidaColor.accent)
                    .frame(height: 30, alignment: .center)
                Text(titolo)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AidaColor.text)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(14)
            .frame(maxWidth: .infinity, minHeight: 96, maxHeight: .infinity, alignment: .topLeading)
            .background(persona ? AidaColor.humanSoft : AidaColor.calm, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
        }
        .buttonStyle(PressioneStyle())
        .accessibilityLabel(titolo)
    }
}

/// Azione compatta: simbolo in un cerchio e una parola sotto. Quattro in fila al posto della griglia di card.
struct AzioneCompatta: View {
    let titolo: String
    let simbolo: String
    var etichettaVoce: String? = nil
    var persona = false
    let azione: () -> Void
    @ScaledMetric(relativeTo: .body) private var lato: CGFloat = 54

    var body: some View {
        Button { Haptics.tap(); azione() } label: {
            VStack(spacing: 6) {
                Image(systemName: simbolo)
                    .font(.system(size: lato * 0.38, weight: .medium))
                    .foregroundStyle(persona ? AidaColor.humanText : AidaColor.accent)
                    .frame(width: lato, height: lato)
                    .background(persona ? AidaColor.humanSoft : AidaColor.calm, in: Circle())
                // caption: «Accompagnami» entra intera nella colonna come le altre etichette.
                Text(titolo)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AidaColor.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressioneStyle())
        .accessibilityLabel(etichettaVoce ?? titolo)
    }
}

struct PressioneStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(AidaMotion.viva, value: configuration.isPressed)
    }
}

/// Azione rapida a pillola (scheda Aida): scritta come la direbbe la persona.
struct PillolaAzione: View {
    let testo: String
    let azione: () -> Void
    var body: some View {
        Button { Haptics.selection(); azione() } label: {
            Text(testo)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(AidaColor.accent)
                .lineLimit(1)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(AidaColor.calm, in: Capsule())
        }
        .buttonStyle(PressioneStyle())
    }
}

/// Scelta a pillola con stato selezionato (fasce orarie, percorsi paralleli).
struct PillolaScelta: View {
    let testo: String
    let selezionata: Bool
    let azione: () -> Void
    var body: some View {
        Button { Haptics.selection(); azione() } label: {
            Text(testo)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(selezionata ? AidaColor.accentContrast : AidaColor.accent)
                .lineLimit(1)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(selezionata ? AidaColor.accent : AidaColor.calm, in: Capsule())
        }
        .buttonStyle(PressioneStyle())
        .accessibilityAddTraits(selezionata ? [.isSelected] : [])
    }
}

// MARK: - Persone (il corallo è una persona)

struct Avatar: View {
    let name: String
    var size: CGFloat = 48
    /// `true` (predefinito): iniziali su corallo tenue. `false`: tono neutro (l'utente stesso).
    var persona = true
    var body: some View {
        let initials = name.split(separator: " ").prefix(2).compactMap { $0.first }.map(String.init).joined()
        Text(initials)
            .font(.system(size: size * 0.38, weight: .semibold, design: .rounded))
            .foregroundStyle(persona ? AidaColor.humanText : AidaColor.accent)
            .frame(width: size, height: size)
            .background(persona ? AidaColor.humanSoft : AidaColor.calm, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Simbolo di sistema dentro un cerchio di quiete (contatti non personali: il centro, la struttura).
struct SimboloTondo: View {
    let simbolo: String
    var size: CGFloat = 48
    var body: some View {
        Image(systemName: simbolo)
            .font(.system(size: size * 0.4, weight: .medium))
            .foregroundStyle(AidaColor.accent)
            .frame(width: size, height: size)
            .background(AidaColor.calm, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Contenuto di una riga alta: elemento iniziale, titolo, sottotitolo, eventuale azione, freccia.
/// Si usa dentro un `NavigationLink` oppure, tramite `RigaPersona`, dentro un pulsante.
struct RigaEtichetta<Leading: View>: View {
    let titolo: String
    var sottotitolo: String? = nil
    var azione: String? = nil
    var freccia = true
    @ViewBuilder var leading: Leading
    @Environment(\.dynamicTypeSize) private var dynamicType

    var body: some View {
        // Con i testi d'accessibilità l'azione scende sotto il titolo: il titolo resta intero, senza sillabe spezzate.
        let grande = dynamicType.isAccessibilitySize
        HStack(spacing: 14) {
            leading
            VStack(alignment: .leading, spacing: 2) {
                Text(titolo).font(.body.weight(.semibold)).foregroundStyle(AidaColor.text).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                if let sottotitolo {
                    Text(sottotitolo).font(.subheadline).foregroundStyle(AidaColor.textSecondary).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                if grande, let azione { Text(azione).font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent) }
            }
            Spacer(minLength: 8)
            if !grande, let azione { Text(azione).font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.accent) }
            if freccia { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(AidaColor.textTertiary).accessibilityHidden(true) }
        }
        .padding(.vertical, 10)
        .frame(minHeight: 64)
        .contentShape(Rectangle())
    }
}

/// Una riga alta con una persona (o un contatto) e una sola azione.
struct RigaPersona<Leading: View>: View {
    let titolo: String
    var sottotitolo: String? = nil
    var azione: String? = nil
    @ViewBuilder var leading: Leading
    let onTap: () -> Void

    var body: some View {
        Button { Haptics.tap(); onTap() } label: {
            RigaEtichetta(titolo: titolo, sottotitolo: sottotitolo, azione: azione) { leading }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityHint(azione ?? "Apri")
    }
}

// MARK: - Colori di stato

enum StatusTone {
    case confirmed, pending, moved, cancelled, completed, critical, human, agent, neutral

    var color: Color {
        switch self {
        case .confirmed: return AidaStatus.confirmed
        case .pending: return AidaStatus.pending
        case .moved: return AidaStatus.moved
        case .cancelled: return AidaStatus.cancelled
        case .completed: return AidaStatus.completed
        case .critical: return AidaStatus.critical
        case .human: return AidaColor.humanText
        case .agent: return AidaStatus.agent
        case .neutral: return AidaColor.textSecondary
        }
    }
    var soft: Color {
        switch self {
        case .confirmed: return AidaStatus.confirmedSoft
        case .pending: return AidaStatus.pendingSoft
        case .moved: return AidaStatus.movedSoft
        case .cancelled: return AidaStatus.cancelledSoft
        case .completed: return AidaStatus.completedSoft
        case .critical: return AidaStatus.criticalSoft
        case .human: return AidaColor.humanSoft
        case .agent: return AidaColor.calm
        case .neutral: return AidaColor.calm
        }
    }
}

// MARK: - Note e avvisi (una riga, non un riquadro decorato)

struct NoticeBanner: View {
    let text: String
    var systemImage: String? = nil
    var tone: StatusTone = .neutral
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            if let systemImage { Image(systemName: systemImage).font(.subheadline).foregroundStyle(tone.color) }
            Text(text).font(.subheadline).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(tone.soft, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Nota di contesto a piè di pagina ("dati sintetici", "notifiche locali"): una volta per schermata.
struct NotaContesto: View {
    let testo: String
    init(_ testo: String) { self.testo = testo }
    var body: some View {
        Text(testo)
            .font(.footnote)
            .foregroundStyle(AidaColor.textTertiary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Coppia etichetta + valore, senza icone.
struct InfoRow: View {
    let title: String
    let value: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.footnote).foregroundStyle(AidaColor.textTertiary)
            Text(value).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Vuoto, errore

/// Stato vuoto: Aida a riposo e una frase che invita all'azione successiva.
struct StatoVuoto: View {
    let frase: String
    var dettaglio: String? = nil
    var azione: String? = nil
    var onAzione: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 14) {
            PresenzaAida(stato: .riposo, lato: 72)
                .frame(height: 104)
            Text(frase).font(AidaFont.frase).foregroundStyle(AidaColor.text).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            if let dettaglio {
                Text(dettaglio).font(.body).foregroundStyle(AidaColor.textSecondary).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }
            if let azione, let onAzione {
                Button(azione, action: onAzione).buttonStyle(AidaPrimaryButtonStyle()).padding(.top, 6)
            }
        }
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity)
    }
}

/// Errore: dice cosa è successo e cosa fare. Mai solo rosso.
struct RigaErrore: View {
    let messaggio: String
    var riprova: (() -> Void)? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(messaggio).font(.body).foregroundStyle(AidaColor.text).fixedSize(horizontal: false, vertical: true)
            if let riprova { Button("Riprova", action: riprova).buttonStyle(AidaTextButtonStyle()) }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AidaStatus.criticalSoft, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Marchio (immagini originali fornite, mai ridisegnate)

struct BrandLockup: View {
    var height: CGFloat = 32
    var body: some View {
        HStack(spacing: height * 0.25) {
            Image("AidaIcon").resizable().interpolation(.high).scaledToFit().frame(height: height)
            Image("AidaWordmark").resizable().interpolation(.high).scaledToFit().frame(height: height * 0.72)
        }
        .accessibilityElement()
        .accessibilityLabel("Aida")
    }
}

// MARK: - Conferma in basso

struct ConfirmationToast: View {
    let text: String
    var body: some View {
        HStack(spacing: 12) {
            SpuntaDisegnata(lato: 28)
            Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(AidaColor.text)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .background(AidaColor.surfaceRaised, in: RoundedRectangle(cornerRadius: AidaRadius.sheet, style: .continuous))
        .shadow(color: AidaBrand.tealInk.opacity(0.18), radius: 24, y: 10)
        .padding(.horizontal, 20)
        .onAppear { Haptics.success() }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(text)
    }
}

extension View {
    /// Mostra una conferma in basso per qualche secondo.
    func confirmationToast(_ text: Binding<String?>) -> some View {
        overlay(alignment: .bottom) {
            if let t = text.wrappedValue {
                ConfirmationToast(text: t)
                    .padding(.bottom, 12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: t) {
                        try? await Task.sleep(for: .seconds(2.6))
                        withAnimation(AidaMotion.morbida) { text.wrappedValue = nil }
                    }
            }
        }
        .animation(AidaMotion.morbida, value: text.wrappedValue)
    }
}
