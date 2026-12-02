import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  // React Bits: componenti di terze parti copiati senza modifiche dal registro ufficiale.
  { ignores: [".next/**", ".data/**", "node_modules/**", "next-env.d.ts", "src/components/reactbits/**"] },
  {
    rules: {
      "react/no-unescaped-entities": "off",
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];
export default config;
