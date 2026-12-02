import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AidaLogo } from "@/components/brand/Logo";
import { LoginForm } from "@/components/control/LoginForm";
import { currentUser } from "@/server/auth";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "Accesso alla piattaforma" };

export default async function AccessoPage() {
  const user = await currentUser();
  if (user) redirect(user.role === "association_operator" ? "/control/persone" : "/control");
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-teal text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Link href="/" className="inline-flex w-fit rounded-xl bg-white/95 px-3 py-2"><AidaLogo height={30} priority /></Link>
        <div className="max-w-md">
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.03em]">Control Center</h1>
          <p className="mt-4 text-[17px] leading-7 text-mint">Campagne, inviti, appuntamenti e attività degli agenti in un unico stato condiviso con l'app dei cittadini e la rete delle associazioni.</p>
        </div>
        <ul className="space-y-2 text-[13px] text-mint/90">
          <li>Dati sintetici dimostrativi: nessun dato sanitario reale.</li>
          <li>Chiamate e SMS simulati: nessun contatto reale viene effettuato.</li>
          <li>Il Guardian applica controlli deterministici lato server su ogni operazione.</li>
        </ul>
      </section>
      <section className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-10 inline-flex lg:hidden"><AidaLogo height={30} /></Link>
          <h2 className="text-2xl font-semibold tracking-[-0.02em]">Accedi</h2>
          <p className="mt-1.5 text-sm text-ink-3">Per enti sanitari e associazioni autorizzate. I cittadini usano l'app Aida Personal.</p>
          <LoginForm demo={env().demoMode} />
        </div>
      </section>
    </main>
  );
}
