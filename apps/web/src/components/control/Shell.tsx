"use client";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ArrowLeft, BarChart3, ChevronsLeft, ChevronsRight, LogOut, MapPin, Megaphone, Moon, Orbit, Search, Settings, Sun, Sunrise, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { FiloStato } from "@/components/aida/Filo";
import { D, E } from "@/components/aida/motion";
import { PresenzaAida } from "@/components/aida/PresenzaAida";
import { AidaIcon, AidaWordmark } from "@/components/brand/Logo";
import { api } from "@/lib/api";
import { useNow } from "@/lib/clock";
import { fmtAgo, fmtDuration } from "@/lib/format";
import { LiveProvider } from "@/lib/live";
import { PresenceProvider, usePresence } from "@/lib/presence";
import { cn } from "@/lib/utils";

const STAFF = ["institutional_operator", "administrator"];
const NAV = [
  { group: "lavoro", href: "/control", label: "Oggi", icon: Sunrise, roles: STAFF },
  { group: "lavoro", href: "/control/persone", label: "Casi", icon: Users, roles: [...STAFF, "association_operator"] },
  { group: "lavoro", href: "/control/eventi", label: "Eventi", icon: MapPin, roles: [...STAFF, "association_operator"] },
  { group: "lavoro", href: "/control/campagne", label: "Campagne", icon: Megaphone, roles: STAFF },
  { group: "aida", href: "/control/dal-vivo", label: "Dal vivo", icon: Orbit, roles: [...STAFF, "association_operator"] },
  { group: "aida", href: "/control/analisi", label: "Analisi", icon: BarChart3, roles: STAFF },
];
const ROLE_LABEL: Record<string, string> = { institutional_operator: "ASL Demo", association_operator: "Rete Salute Demo", administrator: "Amministrazione" };

const UserCtx = createContext<{ name: string; role: string; email: string } | null>(null);
export const useUser = () => useContext(UserCtx)!;

export function Shell({ user, children }: { user: { name: string; role: string; email: string }; children: React.ReactNode }) {
  const staff = STAFF.includes(user.role);
  return (
    <UserCtx.Provider value={user}>
    <LiveProvider>
      <PresenceProvider enabled={staff}>
        <Frame user={user} staff={staff}>
          {children}
        </Frame>
      </PresenceProvider>
    </LiveProvider>
    </UserCtx.Provider>
  );
}

function Frame({ user, staff, children }: { user: { name: string; role: string }; staff: boolean; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { now } = usePresence();

  useEffect(() => {
    // Preferenze salvate solo nel browser: lette dopo l'idratazione.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(localStorage.getItem("aida-nav") === "1");
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  useEffect(() => {
    if (!staff) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [staff]);

  const toggleNav = () =>
    setCollapsed((c) => {
      localStorage.setItem("aida-nav", c ? "0" : "1");
      return !c;
    });
  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("aida-theme", next ? "dark" : "light");
  };
  const logout = async () => {
    await api("/auth/session", { method: "DELETE" });
    router.replace("/accesso");
  };
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const isActive = (href: string) => (href === "/control" ? pathname === "/control" : pathname.startsWith(href));

  return (
    <div className="flex min-h-dvh bg-bg text-ink">
      <aside className={cn("sticky top-0 z-30 flex h-dvh shrink-0 flex-col border-r border-line bg-bg transition-[width] duration-300 ease-arrivo", collapsed ? "w-16" : "w-[236px]")}>
        <div className={cn("flex h-16 items-center px-5", collapsed && "justify-center px-0")}>
          <Link href={items[0]?.href ?? "/control"} className="flex items-center gap-2" aria-label="Aida Control Center">
            <AidaIcon size={26} priority />
            {!collapsed && <AidaWordmark height={17} priority />}
          </Link>
        </div>

        {staff && (
          <div className={cn("px-3", collapsed && "px-2")}>
            <button
              onClick={() => setSearch(true)}
              className={cn("flex h-10 w-full items-center gap-2.5 rounded-control bg-surface px-3 text-[13.5px] text-ink-3 shadow-xs transition hover:text-ink", collapsed && "justify-center px-0")}
              aria-label="Cerca una persona"
            >
              <Search className="size-4 shrink-0" />
              {!collapsed && (
                <>
                  <span className="flex-1 whitespace-nowrap text-left">Cerca una persona</span>
                  <kbd className="rounded bg-sunken px-1.5 py-0.5 font-sans text-[11px] text-ink-3">⌘K</kbd>
                </>
              )}
            </button>
          </div>
        )}

        <nav className="mt-4 flex-1 overflow-y-auto px-3" aria-label="Navigazione principale">
          {(["lavoro", "aida"] as const).map((g) => {
            const group = items.filter((n) => n.group === g);
            if (!group.length) return null;
            return (
              <div key={g} className={cn(g === "aida" && "mt-6")}>
                {g === "aida" && !collapsed && <p className="mb-1 px-3 text-[12px] text-ink-3">Aida</p>}
                {g === "aida" && collapsed && <div className="mx-auto mb-2 h-px w-6 bg-line" />}
                <ul className="space-y-0.5">
                  {group.map((n) => {
                    const active = isActive(n.href);
                    const badge = n.href === "/control" && staff ? now?.needsYou ?? 0 : 0;
                    return (
                      <li key={n.href}>
                        <Link
                          href={n.href}
                          title={collapsed ? n.label : undefined}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "relative flex h-10 items-center gap-3 rounded-control px-3 text-[14.5px] transition-colors duration-150",
                            active ? "font-semibold text-ink" : "text-ink-2 hover:bg-calm hover:text-ink",
                            collapsed && "justify-center px-0",
                          )}
                        >
                          {active && <motion.span layoutId="nav-filo" className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                          {collapsed ? <n.icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.75} /> : <span className="flex-1">{n.label}</span>}
                          {badge > 0 && (
                            <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-persona px-1.5 text-[11.5px] font-semibold text-teal-ink", collapsed && "absolute right-1.5 top-1 h-4 min-w-4 px-1 text-[10px]")} aria-label={`${badge} richieste per te`}>
                              {badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className={cn("px-3 pb-2", collapsed && "px-2")}>
          <Link
            href="/"
            title={collapsed ? "Torna al sito" : undefined}
            aria-label={collapsed ? "Torna al sito" : undefined}
            className={cn("group flex h-10 items-center gap-2.5 rounded-control px-3 text-[13.5px] text-ink-3 transition-colors hover:bg-calm hover:text-ink", collapsed && "justify-center px-0")}
          >
            <ArrowLeft className="size-4 shrink-0 transition-transform duration-200 group-hover:-translate-x-0.5" />
            {!collapsed && <span className="whitespace-nowrap">Torna al sito</span>}
          </Link>
        </div>

        <PresenzaLaterale collapsed={collapsed} staff={staff} />

        <div className={cn("flex items-center gap-2 border-t border-line px-3 py-3", collapsed && "flex-col px-0")}>
          <Menu.Root>
            <Menu.Trigger className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-control p-1.5 text-left outline-none hover:bg-calm", collapsed && "flex-none")} aria-label="Menu utente">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-persona-soft text-[12px] font-semibold text-persona-text">{user.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{user.name}</span>
                  <span className="block truncate text-[11.5px] text-ink-3">{ROLE_LABEL[user.role]}</span>
                </span>
              )}
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Content side="top" align="start" sideOffset={8} className="z-50 w-56 rounded-sheet bg-surface p-1.5 text-[13.5px] shadow-sopra outline-none">
                <Menu.Item asChild>
                  <Link href="/control/impostazioni" className="flex h-9 items-center gap-2.5 rounded-control px-2.5 outline-none data-[highlighted]:bg-calm"><Settings className="size-4 text-ink-3" />Impostazioni</Link>
                </Menu.Item>
                <Menu.Item onSelect={toggleTheme} className="flex h-9 cursor-default items-center gap-2.5 rounded-control px-2.5 outline-none data-[highlighted]:bg-calm">
                  {dark ? <Sun className="size-4 text-ink-3" /> : <Moon className="size-4 text-ink-3" />}
                  {dark ? "Tema chiaro" : "Tema scuro"}
                </Menu.Item>
                <Menu.Separator className="my-1 h-px bg-line" />
                <Menu.Item onSelect={logout} className="flex h-9 cursor-default items-center gap-2.5 rounded-control px-2.5 outline-none data-[highlighted]:bg-calm"><LogOut className="size-4 text-ink-3" />Esci</Menu.Item>
              </Menu.Content>
            </Menu.Portal>
          </Menu.Root>
          <button onClick={toggleNav} className="grid size-8 shrink-0 place-items-center rounded-control text-ink-3 hover:bg-calm hover:text-ink" aria-label={collapsed ? "Espandi la barra laterale" : "Riduci la barra laterale"}>
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">{children}</div>
      <AnimatePresence>{search && <Ricerca onClose={() => setSearch(false)} />}</AnimatePresence>
    </div>
  );
}

/** Aida sempre visibile: cosa sta facendo adesso. Un clic apre "Dal vivo". */
function PresenzaLaterale({ collapsed, staff }: { collapsed: boolean; staff: boolean }) {
  const { now, state, sentence } = usePresence();
  const t = useNow();
  const sub = !staff
    ? "Aida"
    : now?.since && state === "comunicazione"
      ? fmtDuration(Math.max(0, Math.round((t - new Date(now.since).getTime()) / 1000)))
      : now?.lastAt
        ? `ultima attività ${fmtAgo(now.lastAt)}`
        : "pronta";
  return (
    <Link
      href="/control/dal-vivo"
      className={cn("mx-3 mb-3 flex items-center gap-3 rounded-sheet bg-surface p-2.5 shadow-xs transition hover:shadow-sm", collapsed && "mx-2 justify-center p-1.5")}
      aria-label={`Aida: ${sentence}. Apri Dal vivo`}
    >
      <PresenzaAida state={state} size={collapsed ? 24 : 28} />
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] font-medium">{sentence}</span>
          <span className="block truncate text-[11.5px] text-ink-3 tabular">{sub}</span>
        </span>
      )}
    </Link>
  );
}

interface Hit { id: string; citizenId: string; name: string; age: number; district: string; status: string }

/** Ricerca globale: una persona da qualunque pagina, senza passare dagli elenchi. */
function Ricerca({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => {
      api<{ items: Hit[] }>(`/invitations?q=${encodeURIComponent(q.trim())}&pageSize=10`).then((r) => {
        setHits(r.items.slice(0, 6));
        setSel(0);
      });
    }, 160);
    return () => clearTimeout(t);
  }, [q]);
  const shown = q.trim().length < 2 ? [] : hits;
  const pages = NAV.filter((n) => n.roles.includes("institutional_operator") && (q.trim().length < 2 || n.label.toLowerCase().includes(q.trim().toLowerCase())));
  const total = shown.length + pages.length;
  const go = (i: number) => {
    if (i < shown.length) router.push(`/control/persone?persona=${shown[i].citizenId}`);
    else router.push(pages[i - shown.length].href);
    onClose();
  };
  return (
    <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-teal-ink/25 pt-[14vh] backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: D.breve }} onMouseDown={onClose}>
      <motion.div
        role="dialog"
        aria-label="Cerca"
        className="w-[min(560px,92vw)] overflow-hidden rounded-sheet bg-surface shadow-sopra"
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: D.media, ease: E.arrivo }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(total - 1, s + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === "Enter" && total > 0) go(sel);
        }}
      >
        <div className="flex h-14 items-center gap-3 border-b border-line px-4">
          <Search className="size-[18px] text-ink-3" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome di una persona, o una pagina" className="h-full flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3" />
          <kbd className="rounded bg-sunken px-1.5 py-0.5 text-[11px] text-ink-3">esc</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-1.5">
          {shown.map((h, i) => (
            <li key={h.id}>
              <button onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={cn("flex h-14 w-full items-center gap-3 rounded-control px-3 text-left", sel === i && "bg-calm")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{h.name}</span>
                  <span className="block text-[12.5px] text-ink-3">{h.age} anni · {h.district}</span>
                </span>
                <FiloStato status={h.status} width={96} />
              </button>
            </li>
          ))}
          {q.trim().length >= 2 && shown.length === 0 && <li className="px-3 py-4 text-[13.5px] text-ink-3">Nessuna persona con questo nome.</li>}
          {pages.length > 0 && <li className="px-3 pb-1 pt-2 text-[12px] text-ink-3">Vai a</li>}
          {pages.map((p, j) => {
            const i = shown.length + j;
            return (
              <li key={p.href}>
                <button onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={cn("flex h-10 w-full items-center gap-3 rounded-control px-3 text-left text-[14px]", sel === i && "bg-calm")}>
                  <p.icon className="size-4 text-ink-3" />
                  {p.label}
                </button>
              </li>
            );
          })}
        </ul>
      </motion.div>
    </motion.div>
  );
}

/** Cornice di pagina: un titolo, eventuali azioni, il contenuto, e una sola nota di contesto in fondo. */
export function Pagina({ title, actions, children, wide = false, bare = false }: { title: string; actions?: React.ReactNode; children: React.ReactNode; wide?: boolean; bare?: boolean }) {
  return (
    <div className={cn("mx-auto flex min-h-dvh w-full flex-col", bare ? "" : "px-10 pb-8 pt-9", wide ? "max-w-none" : "max-w-[1180px]")}>
      {!bare && (
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-[28px] font-semibold tracking-[-0.03em]">{title}</h1>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="flex-1">{children}</div>
      {!bare && <NotaContesto />}
    </div>
  );
}

export function NotaContesto({ className }: { className?: string }) {
  return <p className={cn("mt-14 text-[12px] text-ink-3", className)}>Dati sintetici dimostrativi · telefonate e SMS simulati, nessun contatto reale</p>;
}

/** Compatibilità con le pagine non ancora ridisegnate. */
export function PageHeader({ title, actions, children }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="px-10 pb-2 pt-9">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-[28px] font-semibold tracking-[-0.03em]">{title}</h1>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  );
}
