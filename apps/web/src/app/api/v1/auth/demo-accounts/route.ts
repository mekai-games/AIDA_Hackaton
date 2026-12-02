import { env } from "@/server/env";
import { publicRoute } from "@/server/http";
import { DEMO_ACCOUNTS } from "@/server/seed";

export const GET = publicRoute(async () => ({
  enabled: env().demoMode,
  notice: "Account dimostrativi con dati sintetici. L'accesso rapido non è una verifica istituzionale dell'identità.",
  accounts: env().demoMode ? DEMO_ACCOUNTS.map((a) => ({ key: a.key, name: a.name, label: a.label, role: a.role })) : [],
}));
