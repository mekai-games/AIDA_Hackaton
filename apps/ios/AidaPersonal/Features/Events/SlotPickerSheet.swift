import SwiftUI

// Prenotazione di un orario: giorno → orario → conferma esplicita (come lo spostamento di un appuntamento).

struct SlotPickerSheet: View {
    let event: PreventionEvent
    let days: [EventSlotDay]
    var onBooked: (BookingResponse) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(SessionStore.self) private var session
    @State private var day: EventSlotDay?
    @State private var slots: [EventSlot] = []
    @State private var slot: EventSlot?
    @State private var loading = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(event.title).font(AidaFont.gruppo).foregroundStyle(AidaColor.text)
                        Text(event.place.name).font(.subheadline).foregroundStyle(AidaColor.textSecondary)
                    }
                    TitoloGruppo("Giorno")
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            ForEach(days) { d in
                                scelta(titolo: d.label.capFirst, dettaglio: "\(d.free) liberi", attiva: day == d) {
                                    day = d
                                    slot = nil
                                    Task { await caricaOrari(d) }
                                }
                            }
                        }
                        .padding(.horizontal, 20)
                    }
                    .padding(.horizontal, -20)
                    if day != nil {
                        TitoloGruppo("Orario")
                        if loading {
                            FiloCaricamento(righe: 2)
                        } else if slots.isEmpty {
                            NotaContesto("In questo giorno non ci sono più orari liberi.")
                        } else {
                            LazyVGrid(columns: [GridItem(.adaptive(minimum: 92), spacing: 10)], spacing: 10) {
                                ForEach(slots) { s in
                                    scelta(titolo: s.label, dettaglio: nil, attiva: slot == s) { slot = s }
                                }
                            }
                        }
                    }
                    if let error { RigaErrore(messaggio: error) }
                }
                .padding(20)
            }
            .background(AidaBackground())
            .navigationTitle("Scegli quando")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
            }
            .safeAreaInset(edge: .bottom) {
                if let slot, let day {
                    VStack(spacing: 8) {
                        Text("\(day.label.capFirst) alle \(slot.label) · \(event.place.name)").font(.subheadline).foregroundStyle(AidaColor.text).multilineTextAlignment(.center)
                        Button {
                            Task { await prenota(slot) }
                        } label: {
                            HStack { if busy { ProgressView().tint(AidaColor.accentContrast) }; Text("Conferma la prenotazione") }
                        }
                        .buttonStyle(AidaPrimaryButtonStyle())
                        .disabled(busy)
                    }
                    .padding(20)
                    .background(.bar)
                }
            }
            .task { if day == nil, let first = days.first { day = first; await caricaOrari(first) } }
        }
    }

    private func scelta(titolo: String, dettaglio: String?, attiva: Bool, azione: @escaping () -> Void) -> some View {
        Button { Haptics.selection(); azione() } label: {
            VStack(spacing: 2) {
                Text(titolo).font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
                if let dettaglio { Text(dettaglio).font(.caption).opacity(0.8) }
            }
            .foregroundStyle(attiva ? AidaColor.accentContrast : AidaColor.text)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 48)
            .frame(maxWidth: dettaglio == nil ? .infinity : nil)
            .background(attiva ? AidaColor.accent : AidaColor.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(attiva ? Color.clear : AidaColor.line))
        }
        .buttonStyle(PressioneStyle())
        .accessibilityAddTraits(attiva ? [.isSelected] : [])
    }

    private func caricaOrari(_ d: EventSlotDay) async {
        loading = true
        defer { loading = false }
        do {
            slots = try await EventsModel.slots(event.id, day: d.day, subject: session.subjectHeader)
            error = nil
        } catch { self.error = (error as? LocalizedError)?.errorDescription }
    }

    private func prenota(_ s: EventSlot) async {
        busy = true
        defer { busy = false }
        do {
            let r = try await EventsModel.book(event.id, slotId: s.slotId, subject: session.subjectHeader)
            Haptics.success()
            onBooked(r)
            dismiss()
        } catch {
            Haptics.error()
            self.error = (error as? LocalizedError)?.errorDescription ?? "Non sono riuscita a prenotare. Riprova."
            if let d = day { await caricaOrari(d) }
            slot = nil
        }
    }
}
