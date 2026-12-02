import Link from "next/link";
import { AidaLogo } from "@/components/brand/Logo";

export function SiteFooter() {
  return (
    <footer className="bg-ivory">
      <div className="site-wrap flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between">
        <AidaLogo height={26} />
        <p className="max-w-[40rem] text-[13px] leading-[1.5] text-ink-3">
          Prototipo dimostrativo con dati sintetici: nessun dato sanitario reale, nessuna conformità normativa dichiarata. Codice con licenza non commerciale.
        </p>
        <nav className="flex gap-6 text-[14px] text-ink-2" aria-label="Collegamenti">
          <Link href="/accesso" className="hover:text-ink">Accedi</Link>
          <Link href="/gestionale-simulato" className="hover:text-ink">Gestionale simulato</Link>
        </nav>
      </div>
    </footer>
  );
}
