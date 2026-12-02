"use client";
import { useEffect } from "react";

/**
 * Solo in sviluppo: nasconde la pillola «Issues» che Next.js mostra in basso a sinistra.
 * `devIndicators: false` toglie il logo ma non la pillola. Gli errori restano nella console del browser
 * e nel terminale, e l'avviso di un errore di compilazione si apre comunque da solo.
 */
export function SenzaBadgeSviluppo() {
  useEffect(() => {
    const applica = () => {
      for (const el of document.querySelectorAll("nextjs-portal")) {
        const root = el.shadowRoot;
        if (!root || root.querySelector("style[data-aida-senza-badge]")) continue;
        const s = document.createElement("style");
        s.setAttribute("data-aida-senza-badge", "");
        s.textContent = "[data-issues]{display:none !important}";
        root.appendChild(s);
      }
    };
    applica();
    // Next crea il suo contenitore dopo il primo render e può ricrearlo dopo un aggiornamento a caldo.
    const t = setInterval(applica, 1500);
    return () => clearInterval(t);
  }, []);
  return null;
}
