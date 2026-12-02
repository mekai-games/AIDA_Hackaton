import { Ecosistema } from "@/components/site/Ecosistema";
import { FiloConduttore } from "@/components/site/FiloConduttore";
import { Hero } from "@/components/site/Hero";
import { Persone } from "@/components/site/Persone";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

/** Margine sinistro lungo cui corre il filo conduttore. */
const GUTTER = "clamp(14px, 2.4vw, 40px)";

/** La home è per le persone: tre blocchi (hero, app, organismo). Chi usa il gestionale ha la sua pagina, /istituzione. */
export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="relative">
        <Hero />
        <FiloConduttore gutter={GUTTER}>
          <Persone />
          <Ecosistema />
        </FiloConduttore>
      </main>
      <SiteFooter />
    </>
  );
}
