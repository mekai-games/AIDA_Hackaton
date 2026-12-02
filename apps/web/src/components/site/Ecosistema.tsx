import Link from "next/link";
import { EcosystemScene } from "./EcosystemScene";

/**
 * L'ecosistema: l'organismo di Aida, in tono chiaro, appoggiato allo sfondo unico della pagina.
 * Titolo e collegamento sulla stessa riga: la sezione sta tutta in uno schermo.
 */
export function Ecosistema() {
  return (
    <section id="ecosistema" className="site-anchor py-10 md:py-12" aria-label="L'ecosistema di Aida">
      <div className="site-wrap">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h2 className="site-title text-[34px] text-teal-ink md:text-[48px]">Nove moduli. Un solo organismo.</h2>
          <Link href="/accesso" className="mb-1.5 text-[16px] font-medium text-teal underline decoration-thread decoration-[1.5px] underline-offset-[6px] transition-colors hover:decoration-teal">
            Guardalo dal vivo
          </Link>
        </div>
        <div className="mt-4 md:mt-5">
          <EcosystemScene />
        </div>
      </div>
    </section>
  );
}
