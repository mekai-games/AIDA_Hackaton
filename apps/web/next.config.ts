import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Driver del database: PGlite carica file WASM a runtime, pg ha moduli nativi opzionali. Restano fuori dal bundle.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: { "/**": ["../../supabase/migrations/**/*"] },
  transpilePackages: ["@aida/contracts"],
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
