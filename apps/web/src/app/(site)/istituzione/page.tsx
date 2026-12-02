import type { Metadata } from "next";
import { Organizza } from "@/components/site/Organizza";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

export const metadata: Metadata = {
  title: { absolute: "Aida · Per le istituzioni" },
  description: "Il gestionale di Aida per ASL e Regioni: chi è stato raggiunto e chi no. Prototipo dimostrativo con dati sintetici.",
};

/** Per chi usa il gestionale: il blocco di accesso al Control Center. */
export default function IstituzionePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Organizza principale />
      </main>
      <SiteFooter />
    </>
  );
}
