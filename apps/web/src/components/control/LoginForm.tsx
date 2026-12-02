"use client";
import { Building2, HeartHandshake, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

const DEMO = [
  { key: "operatore", title: "Centro Screening ASL Demo", who: "Chiara Bassi · operatrice", icon: Building2 },
  { key: "associazione", title: "Rete Salute Demo", who: "Paola Ferri · referente volontari", icon: HeartHandshake },
  { key: "admin", title: "Amministrazione", who: "Configurazioni e permessi", icon: ShieldCheck },
] as const;

export function LoginForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function go(payload: Record<string, string>, key: string) {
    setBusy(key);
    setError(null);
    try {
      const r = await api<{ user: { role: string } }>("/auth/session", { json: payload });
      router.replace(r.user.role === "association_operator" ? "/control/persone" : "/control");
      router.refresh();
    } catch (e) {
      setError((e as Error).message === "Accesso richiesto." ? "Email o password non corretti." : (e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="mt-8">
      {demo && (
        <div>
          <p className="mb-3 text-[13px] font-medium text-ink-2">Account dimostrativi</p>
          <div className="space-y-2">
            {DEMO.map((d) => (
              <button
                key={d.key}
                onClick={() => go({ account: d.key }, d.key)}
                disabled={busy !== null}
                className="group flex w-full items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-left transition hover:border-sage hover:bg-mint-mist disabled:opacity-60"
              >
                <span className="grid size-9 place-items-center rounded-md bg-accent-soft text-accent"><d.icon className="size-[18px]" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{d.title}</span>
                  <span className="block text-[12.5px] text-ink-3">{d.who}</span>
                </span>
                {busy === d.key && <Loader2 className="size-4 animate-spin text-ink-3" />}
              </button>
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-5 text-ink-3">L'accesso rapido usa account sintetici e non rappresenta una verifica istituzionale dell'identità.</p>
          <div className="my-7 flex items-center gap-3 text-[12px] text-ink-3"><span className="h-px flex-1 bg-line" />oppure<span className="h-px flex-1 bg-line" /></div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go({ email, password }, "form");
        }}
        className="space-y-3"
      >
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Email</span>
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-3 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-mint" />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-ink-2">Password</span>
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-3 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-mint" />
        </label>
        {error && <p role="alert" className="text-[13px] text-crit">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy !== null}>
          {busy === "form" && <Loader2 className="animate-spin" />}Accedi
        </Button>
      </form>
    </div>
  );
}
