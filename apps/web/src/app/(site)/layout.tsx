import type { Metadata } from "next";
import "@/components/site/site.css";

export const metadata: Metadata = {
  title: { absolute: "Aida · La prevenzione che fa il primo passo" },
  description:
    "Aida connette persone, istituzioni e associazioni attraverso un ecosistema intelligente che rende la prevenzione più accessibile. Prototipo dimostrativo con dati sintetici.",
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className="site-root min-h-dvh bg-ivory text-ink">{children}</div>;
}
