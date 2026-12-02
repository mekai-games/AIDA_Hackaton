import SwiftUI

// Campagne attive delle associazioni del territorio: righe, non schede.
// Il nome dell'associazione è in corallo perché dietro ci sono persone (volontari).

/// Gruppo «Campagne attive» nella scheda Associazione. Si vede anche senza associazione collegata.
struct GruppoCampagne: View {
    let campagne: [AssociationCampaign]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            TitoloGruppo("Campagne attive")
            ForEach(Array(campagne.enumerated()), id: \.element.id) { i, c in
                if i > 0 { Linea() }
                NavigationLink { CampagnaView(campagna: c) } label: { RigaCampagna(campagna: c) }
                    .buttonStyle(.plain)
            }
        }
    }
}

private struct RigaCampagna: View {
    let campagna: AssociationCampaign

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(campagna.isLinked ? "\(campagna.association.name) · la tua" : campagna.association.name)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(AidaColor.humanText)
                    .fixedSize(horizontal: false, vertical: true)
                Text(campagna.title)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(AidaColor.text)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Text(campagna.summary)
                    .font(.subheadline)
                    .foregroundStyle(AidaColor.textSecondary)
                    .multilineTextAlignment(.leading)
                    .lineLimit(2)
                Text(campagna.periodLabel)
                    .font(.footnote)
                    .foregroundStyle(AidaColor.textTertiary)
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(AidaColor.textTertiary)
                .accessibilityHidden(true)
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Apre la campagna")
    }
}

/// Dettaglio di una campagna: cosa offre, dove, fino a quando, come partecipare, a chi rivolgersi.
struct CampagnaView: View {
    let campagna: AssociationCampaign

    var body: some View {
        ZStack {
            AidaBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(campagna.association.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AidaColor.humanText)
                        Text(campagna.title)
                            .font(AidaFont.titolo)
                            .foregroundStyle(AidaColor.text)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        Text(campagna.summary)
                            .font(.body)
                            .foregroundStyle(AidaColor.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .passo(0)

                    VStack(alignment: .leading, spacing: 14) {
                        InfoRow(title: "Quando", value: campagna.periodLabel)
                        InfoRow(title: "Dove", value: campagna.area)
                    }
                    .passo(1)

                    Text(campagna.body)
                        .font(.body)
                        .foregroundStyle(AidaColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .passo(2)

                    VStack(alignment: .leading, spacing: 8) {
                        TitoloGruppo("Come partecipare")
                        Text(campagna.howToJoin)
                            .font(.body)
                            .foregroundStyle(AidaColor.text)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .passo(3)

                    contatti.passo(4)

                    NotaContesto("Associazione e campagna di prova. Per domande sulla salute chiedi al medico.")
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle("Campagna")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(AidaColor.bg, for: .navigationBar)
    }

    @ViewBuilder private var contatti: some View {
        let ente = campagna.association
        VStack(alignment: .leading, spacing: 0) {
            Linea()
            RigaPersona(titolo: ente.referent ?? ente.name, sottotitolo: ente.referent == nil ? nil : ente.name, azione: ente.phone == nil ? nil : "Chiama") {
                Avatar(name: ente.referent ?? ente.name, size: 48)
            } onTap: {
                Directions.call(ente.phone)
            }
            if let indirizzo = ente.address {
                Linea()
                RigaPersona(titolo: "Indicazioni", sottotitolo: indirizzo) {
                    SimboloTondo(simbolo: "arrow.triangle.turn.up.right.diamond")
                } onTap: {
                    Directions.open(name: ente.name, address: indirizzo, lat: nil, lng: nil)
                }
            }
            Linea()
        }
    }
}
