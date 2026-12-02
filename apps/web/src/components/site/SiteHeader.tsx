"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AidaLogo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "#come-funziona", label: "Come funziona" },
  { href: "#istituzioni", label: "Per le istituzioni" },
  { href: "#cittadini", label: "Per i cittadini" },
  { href: "#ecosistema", label: "Ecosistema" },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    const first = requestAnimationFrame(onScroll);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color] duration-200", open ? "border-line bg-ivory" : scrolled ? "border-line bg-ivory/90 backdrop-blur-md" : "border-transparent")}>
      <div className="site-wrap flex h-16 items-center gap-8">
        <Link href="/" aria-label="Aida, pagina iniziale" className="shrink-0">
          <AidaLogo height={30} priority />
        </Link>
        <nav className="ml-auto hidden items-center gap-7 md:flex" aria-label="Sezioni">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="text-[14.5px] text-ink-2 transition-colors hover:text-ink">
              {n.label}
            </a>
          ))}
        </nav>
        <Link href="/accesso" className="ml-auto inline-flex h-10 items-center rounded-control bg-teal px-4 text-[14.5px] font-medium text-white transition-colors hover:bg-teal-deep md:ml-0">
          Accedi
        </Link>
        <button className="grid size-10 place-items-center rounded-control text-ink md:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="menu-sito" aria-label={open ? "Chiudi il menu" : "Apri il menu"}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <nav id="menu-sito" className="site-wrap border-t border-line pb-4 pt-2 md:hidden" aria-label="Sezioni">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="block border-b border-line py-3.5 text-[17px] text-ink last:border-0">
              {n.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
