import Link from "next/link";
import { EcosystemScene } from "@/components/site/EcosystemScene";
import { Fiducia } from "@/components/site/Fiducia";
import { FiloConduttore } from "@/components/site/FiloConduttore";
import { Hero } from "@/components/site/Hero";
import { Organizza } from "@/components/site/Organizza";
import { Persone } from "@/components/site/Persone";
import { Problema } from "@/components/site/Problema";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { StoriaMaria } from "@/components/site/StoriaMaria";
import { Visione } from "@/components/site/Visione";

/** Margine sinistro lungo cui corre il filo conduttore (stesso valore per il tratto e per l'arrivo nella visione). */
const GUTTER = "clamp(14px, 2.4vw, 40px)";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="relative">
        <Hero />
        <FiloConduttore gutter={GUTTER}>
          <Problema />
          <StoriaMaria />
          <Organizza />
          <section id="ecosistema" className="site-anchor site-night bg-night py-24 text-white md:py-36" aria-label="L'ecosistema di Aida">
            <div className="site-wrap">
              <h2 className="site-title text-[40px] md:text-[64px]">Nove moduli. Un solo organismo.</h2>
              <div className="mt-12">
                <EcosystemScene />
              </div>
              <Link href="/accesso" className="mt-7 inline-block text-[16px] font-medium text-white underline decoration-[#8CCBB6] decoration-[1.5px] underline-offset-[6px]">
                Aprilo dal vivo nel Control Center
              </Link>
            </div>
          </section>
          <Persone />
          <Fiducia />
        </FiloConduttore>
        <Visione gutter={GUTTER} />
      </main>
      <SiteFooter />
    </>
  );
}
