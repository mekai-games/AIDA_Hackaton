// Generato da scripts/build-tokens.mjs — non modificare a mano.
import SwiftUI
import UIKit

private func dynamic(_ light: UIColor, _ dark: UIColor) -> Color {
    Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
}
private func ui(_ r: Double, _ g: Double, _ b: Double) -> UIColor { UIColor(red: r, green: g, blue: b, alpha: 1) }

/// Palette del marchio (non varia con la modalità scura).
enum AidaBrand {
    static let teal = Color(red: 0.1294, green: 0.3059, blue: 0.2941)
    static let tealDeep = Color(red: 0.0941, green: 0.2314, blue: 0.2235)
    static let tealInk = Color(red: 0.0627, green: 0.1608, blue: 0.1529)
    static let sage = Color(red: 0.3843, green: 0.6157, blue: 0.5490)
    static let sageStrong = Color(red: 0.2980, green: 0.5216, blue: 0.4549)
    static let mint = Color(red: 0.7216, green: 0.8471, blue: 0.7725)
    static let mintSoft = Color(red: 0.8627, green: 0.9294, blue: 0.8902)
    static let mintMist = Color(red: 0.9333, green: 0.9647, blue: 0.9451)
    static let coral = Color(red: 0.9373, green: 0.6118, blue: 0.5373)
    static let coralStrong = Color(red: 0.8510, green: 0.4667, blue: 0.3725)
    static let coralSoft = Color(red: 0.9843, green: 0.8980, blue: 0.8706)
    static let ivory = Color(red: 0.9608, green: 0.9686, blue: 0.9490)
    static let white = Color(red: 1.0000, green: 1.0000, blue: 1.0000)
}

/// Colori semantici: chiaro / scuro.
enum AidaColor {
    static let bg = dynamic(ui(0.9608, 0.9686, 0.9490), ui(0.0471, 0.0863, 0.0824))
    static let surface = dynamic(ui(1.0000, 1.0000, 1.0000), ui(0.0706, 0.1294, 0.1255))
    static let surfaceRaised = dynamic(ui(1.0000, 1.0000, 1.0000), ui(0.0941, 0.1686, 0.1608))
    static let surfaceSunken = dynamic(ui(0.9333, 0.9490, 0.9255), ui(0.0392, 0.0745, 0.0706))
    static let line = dynamic(ui(0.8863, 0.9098, 0.8824), ui(0.1333, 0.2196, 0.2078))
    static let lineStrong = dynamic(ui(0.7961, 0.8392, 0.8078), ui(0.1843, 0.2902, 0.2745))
    static let text = dynamic(ui(0.0627, 0.1608, 0.1529), ui(0.9020, 0.9373, 0.9216))
    static let textSecondary = dynamic(ui(0.2627, 0.3451, 0.3333), ui(0.6588, 0.7373, 0.7098))
    static let textTertiary = dynamic(ui(0.4510, 0.5176, 0.4980), ui(0.4706, 0.5647, 0.5412))
    static let accent = dynamic(ui(0.1294, 0.3059, 0.2941), ui(0.5490, 0.7961, 0.7137))
    static let accentContrast = dynamic(ui(1.0000, 1.0000, 1.0000), ui(0.0471, 0.0863, 0.0824))
    static let accentSoft = dynamic(ui(0.8627, 0.9294, 0.8902), ui(0.1137, 0.2118, 0.1961))
    static let companion = dynamic(ui(0.3843, 0.6157, 0.5490), ui(0.4902, 0.7333, 0.6549))
    static let human = dynamic(ui(0.9373, 0.6118, 0.5373), ui(0.9490, 0.6627, 0.5882))
    static let humanSoft = dynamic(ui(0.9843, 0.8980, 0.8706), ui(0.2275, 0.1529, 0.1333))
    static let focus = dynamic(ui(0.3843, 0.6157, 0.5490), ui(0.5490, 0.7961, 0.7137))
    static let night = dynamic(ui(0.0549, 0.1412, 0.1333), ui(0.0314, 0.0784, 0.0745))
    static let calm = dynamic(ui(0.9176, 0.9529, 0.9255), ui(0.0863, 0.1686, 0.1569))
    static let humanText = dynamic(ui(0.7098, 0.3412, 0.2471), ui(0.9490, 0.6627, 0.5882))
    static let thread = dynamic(ui(0.3843, 0.6157, 0.5490), ui(0.4902, 0.7333, 0.6549))
    static let aida = dynamic(ui(0.7216, 0.8471, 0.7725), ui(0.5490, 0.7961, 0.7137))
}

/// Stati operativi (appuntamenti, richieste, agenti). Il corallo resta umano, mai errore.
enum AidaStatus {
    static let confirmed = dynamic(ui(0.1725, 0.4784, 0.3569), ui(0.4235, 0.7804, 0.6196))
    static let confirmedSoft = dynamic(ui(0.8824, 0.9451, 0.9098), ui(0.0941, 0.1961, 0.1608))
    static let pending = dynamic(ui(0.6588, 0.4627, 0.1216), ui(0.8784, 0.7098, 0.3843))
    static let pendingSoft = dynamic(ui(0.9686, 0.9333, 0.8588), ui(0.2000, 0.1569, 0.0863))
    static let moved = dynamic(ui(0.2314, 0.4235, 0.6000), ui(0.5529, 0.7137, 0.8667))
    static let movedSoft = dynamic(ui(0.8863, 0.9255, 0.9608), ui(0.0941, 0.1529, 0.2275))
    static let cancelled = dynamic(ui(0.4510, 0.5176, 0.4980), ui(0.5765, 0.6510, 0.6275))
    static let cancelledSoft = dynamic(ui(0.9255, 0.9373, 0.9255), ui(0.1176, 0.1686, 0.1608))
    static let completed = dynamic(ui(0.1294, 0.3059, 0.2941), ui(0.5490, 0.7961, 0.7137))
    static let completedSoft = dynamic(ui(0.8627, 0.9294, 0.8902), ui(0.1137, 0.2118, 0.1961))
    static let critical = dynamic(ui(0.7255, 0.2627, 0.2275), ui(0.9412, 0.5412, 0.5020))
    static let criticalSoft = dynamic(ui(0.9725, 0.8902, 0.8784), ui(0.2275, 0.1137, 0.1020))
    static let human = dynamic(ui(0.7804, 0.4157, 0.3255), ui(0.9490, 0.6627, 0.5882))
    static let humanSoft = dynamic(ui(0.9843, 0.8980, 0.8706), ui(0.2275, 0.1529, 0.1333))
    static let agent = dynamic(ui(0.2980, 0.5216, 0.4549), ui(0.4902, 0.7333, 0.6549))
    static let agentSoft = dynamic(ui(0.8941, 0.9412, 0.9176), ui(0.1020, 0.1882, 0.1686))
}

enum AidaSpace {
    static let s0: CGFloat = 0
    static let s1: CGFloat = 4
    static let s2: CGFloat = 8
    static let s3: CGFloat = 12
    static let s4: CGFloat = 16
    static let s5: CGFloat = 20
    static let s6: CGFloat = 24
    static let s8: CGFloat = 32
    static let s10: CGFloat = 40
    static let s12: CGFloat = 48
    static let s16: CGFloat = 64
    static let s20: CGFloat = 80
    static let s24: CGFloat = 96
}

enum AidaRadius {
    static let xs: CGFloat = 6
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let xl: CGFloat = 22
    static let xxl: CGFloat = 28
    static let pill: CGFloat = 999
    static let control: CGFloat = 10
    static let sheet: CGFloat = 16
    static let field: CGFloat = 28
}

enum AidaMotion {
    static let instant: Double = 0.090
    static let fast: Double = 0.150
    static let base: Double = 0.220
    static let slow: Double = 0.360
    static let gentle: Double = 0.640
    static let tocco: Double = 0.090
    static let breve: Double = 0.180
    static let media: Double = 0.320
    static let ampia: Double = 0.520
    static let impulso: Double = 0.900
    static let spring = Animation.spring(response: 0.42, dampingFraction: 0.86)
    static let gentleSpring = Animation.spring(response: 0.6, dampingFraction: 0.82)
    static let morbida = Animation.spring(response: 0.45, dampingFraction: 0.82)
    static let viva = Animation.spring(response: 0.32, dampingFraction: 0.62)
}
