#!/usr/bin/env node
// Aggiunge componenti React Bits (https://reactbits.dev) dal registro ufficiale, variante TypeScript + Tailwind.
// Uso: node scripts/reactbits-add.mjs CountUp BlurText ...
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "apps/web/src/components/reactbits");
const deps = new Set();
for (const name of process.argv.slice(2)) {
  const res = await fetch(`https://reactbits.dev/r/${name}-TS-TW.json`);
  if (!res.ok) { console.error(`✗ ${name}: HTTP ${res.status}`); process.exitCode = 1; continue; }
  const item = await res.json();
  for (const d of item.dependencies ?? []) deps.add(d.replace(/@\^?[\d.]+$/, ""));
  for (const f of item.files ?? []) {
    const file = join(out, f.path.split("/").pop());
    mkdirSync(dirname(file), { recursive: true });
    const header = `/*\n * ${item.title} — da React Bits (https://reactbits.dev), variante TS + Tailwind, dal registro ufficiale.\n * Copyright (c) David Haz. Licenza MIT + Commons Clause: vedi ./LICENSE.md\n */\n`;
    writeFileSync(file, header + f.content);
    console.log(`✓ ${name} → ${file.replace(root + "/", "")}`);
  }
}
console.log("Dipendenze richieste:", [...deps].join(" ") || "nessuna");
