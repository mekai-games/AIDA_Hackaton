import { claudeAvailable } from "@/server/claude";
import { withSystem } from "@/server/db";
import { env } from "@/server/env";
import { publicRoute } from "@/server/http";

export const GET = publicRoute(async () => {
  const n = await withSystem((q) => q.one<{ n: number }>("select count(*)::int n from citizens"));
  return {
    ok: true,
    citizens: n?.n ?? 0,
    integrations: {
      claude: claudeAvailable() ? "configurato" : "non configurato (fallback a regole)",
      telephony: env().channels.telephonyConfigured ? "configurata" : "simulata",
      sms: env().channels.telephonyConfigured ? "configurati" : "simulati",
      apns: env().push.apnsConfigured ? "configurato" : "non configurato (notifiche locali sull'app)",
    },
  };
});
