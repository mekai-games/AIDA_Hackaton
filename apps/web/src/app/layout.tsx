import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Manrope } from "next/font/google";
import "@/styles/globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });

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
    <html lang="it" className={`${GeistSans.variable} ${GeistMono.variable} ${manrope.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('aida-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches&&location.pathname.startsWith('/control')))document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
