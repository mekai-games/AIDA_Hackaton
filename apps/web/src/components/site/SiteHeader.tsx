"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AidaLogo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

/** La home è per le persone; chi usa il gestionale va su "Istituzione". */
const NAV = [{ href: "/istituzione", label: "Istituzione" }];

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    const first = requestAnimationFrame(onScroll);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color] duration-200", scrolled ? "border-line bg-ivory/90 backdrop-blur-md" : "border-transparent")}>
      <div className="site-wrap flex h-16 items-center gap-5 md:gap-8">
        <Link href="/" aria-label="Aida, pagina iniziale" className="shrink-0">
          <AidaLogo height={30} priority />
        </Link>
        <nav className="ml-auto flex items-center gap-7" aria-label="Pagine">
          {NAV.map((n) => {
            const qui = pathname === n.href;
            return (
              <Link key={n.href} href={n.href} aria-current={qui ? "page" : undefined} className={cn("relative text-[15px] transition-colors", qui ? "font-medium text-ink" : "text-ink-2 hover:text-ink")}>
                {n.label}
                {qui && <span className="absolute inset-x-0 -bottom-[7px] h-[2px] rounded-full bg-thread" aria-hidden />}
              </Link>
            );
          })}
        </nav>
        <Link href="/accesso" className="inline-flex h-10 items-center rounded-control bg-teal px-4 text-[14.5px] font-medium text-white transition-colors hover:bg-teal-deep">
          Accedi
        </Link>
      </div>
    </header>
  );
}
