import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { Atkinson_Hyperlegible_Next, Fraunces } from "next/font/google";
import { SenzaBadgeSviluppo } from "@/components/SenzaBadgeSviluppo";
import "@/styles/globals.css";

/**
 * Caratteri di tutto il prodotto (sito, gestionale, accesso).
 * Titoli e cifre in Fraunces, un serif morbido e caldo: cura, non tecnologia.
 * Testo e interfaccia in Atkinson Hyperlegible Next, disegnato dal Braille Institute per chi vede meno bene.
 * Geist Mono resta per codici e orari tecnici.
 */
const titoli = Fraunces({ subsets: ["latin"], axes: ["opsz", "SOFT"], variable: "--font-titoli", display: "swap" });
const testo = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-testo", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Aida · La prevenzione che fa il primo passo", template: "%s · Aida" },
  description: "Aida connette persone, istituzioni e associazioni in un ecosistema intelligente per la prevenzione. Prototipo con dati sintetici.",
  applicationName: "Aida",
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F5F7F2" }, { media: "(prefers-color-scheme: dark)", color: "#0C1615" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${titoli.variable} ${testo.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('aida-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches&&location.pathname.startsWith('/control')))document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans">
        {children}
        {process.env.NODE_ENV === "development" && <SenzaBadgeSviluppo />}
      </body>
    </html>
  );
}
