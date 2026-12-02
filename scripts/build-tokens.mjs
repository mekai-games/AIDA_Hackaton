#!/usr/bin/env node
// Genera i token del design system per web (CSS) e iOS (Swift) da assets/brand/tokens.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const t = JSON.parse(readFileSync(join(root, "assets/brand/tokens.json"), "utf8"));
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const banner = "Generato da scripts/build-tokens.mjs — non modificare a mano.";

// ---------- CSS ----------
const css = [];
css.push(`/* ${banner} */`);
css.push(":root {");
for (const [k, v] of Object.entries(t.color.brand)) css.push(`  --aida-${kebab(k)}: ${v};`);
for (const [k, v] of Object.entries(t.color.light)) css.push(`  --c-${kebab(k)}: ${v};`);
for (const [k, v] of Object.entries(t.color.status)) {
  css.push(`  --s-${kebab(k)}: ${v.light};`);
  css.push(`  --s-${kebab(k)}-soft: ${v.softLight};`);
}
t.color.chart.forEach((c, i) => css.push(`  --chart-${i + 1}: ${c};`));
for (const [k, v] of Object.entries(t.radius)) css.push(`  --r-${k}: ${v}px;`);
for (const [k, v] of Object.entries(t.shadow)) css.push(`  --sh-${k}: ${v};`);
for (const [k, v] of Object.entries(t.motion.duration)) css.push(`  --d-${k}: ${v}ms;`);
for (const [k, v] of Object.entries(t.motion.easing)) css.push(`  --e-${k}: cubic-bezier(${v.join(",")});`);
css.push("}");
css.push(".dark {");
for (const [k, v] of Object.entries(t.color.dark)) css.push(`  --c-${kebab(k)}: ${v};`);
for (const [k, v] of Object.entries(t.color.status)) {
  css.push(`  --s-${kebab(k)}: ${v.dark};`);
  css.push(`  --s-${kebab(k)}-soft: ${v.softDark};`);
}
css.push("  --sh-xs: 0 1px 2px rgba(0,0,0,0.3);");
css.push("  --sh-sm: 0 1px 2px rgba(0,0,0,0.3), 0 2px 8px -2px rgba(0,0,0,0.3);");
css.push("  --sh-md: 0 2px 4px rgba(0,0,0,0.25), 0 8px 24px -8px rgba(0,0,0,0.45);");
css.push("  --sh-lg: 0 4px 8px rgba(0,0,0,0.25), 0 24px 56px -20px rgba(0,0,0,0.6);");
css.push("}");
const cssPath = join(root, "apps/web/src/styles/tokens.css");
mkdirSync(dirname(cssPath), { recursive: true });
writeFileSync(cssPath, css.join("\n") + "\n");

// ---------- Swift ----------
const hex = (h) => {
  const n = parseInt(h.replace("#", ""), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
};
const rgb = (h) => {
  const c = hex(h);
  return `red: ${c.r.toFixed(4)}, green: ${c.g.toFixed(4)}, blue: ${c.b.toFixed(4)}`;
};
const sw = [];
sw.push(`// ${banner}`);
sw.push("import SwiftUI");
sw.push("import UIKit");
sw.push("");
sw.push("private func dynamic(_ light: UIColor, _ dark: UIColor) -> Color {");
sw.push("    Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })");
sw.push("}");
sw.push("private func ui(_ r: Double, _ g: Double, _ b: Double) -> UIColor { UIColor(red: r, green: g, blue: b, alpha: 1) }");
sw.push("");
sw.push("/// Palette del marchio (non varia con la modalità scura).");
sw.push("enum AidaBrand {");
for (const [k, v] of Object.entries(t.color.brand)) sw.push(`    static let ${k} = Color(${rgb(v)})`);
sw.push("}");
sw.push("");
sw.push("/// Colori semantici: chiaro / scuro.");
sw.push("enum AidaColor {");
const tuple = (h) => { const c = hex(h); return `ui(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
for (const k of Object.keys(t.color.light)) sw.push(`    static let ${k} = dynamic(${tuple(t.color.light[k])}, ${tuple(t.color.dark[k])})`);
sw.push("}");
sw.push("");
sw.push("/// Stati operativi (appuntamenti, richieste, agenti). Il corallo resta umano, mai errore.");
sw.push("enum AidaStatus {");
for (const [k, v] of Object.entries(t.color.status)) {
  sw.push(`    static let ${k} = dynamic(${tuple(v.light)}, ${tuple(v.dark)})`);
  sw.push(`    static let ${k}Soft = dynamic(${tuple(v.softLight)}, ${tuple(v.softDark)})`);
}
sw.push("}");
sw.push("");
sw.push("enum AidaSpace {");
for (const [k, v] of Object.entries(t.space)) sw.push(`    static let s${k}: CGFloat = ${v}`);
sw.push("}");
sw.push("");
sw.push("enum AidaRadius {");
for (const [k, v] of Object.entries(t.radius)) sw.push(`    static let ${k === "2xl" ? "xxl" : k}: CGFloat = ${v}`);
sw.push("}");
sw.push("");
sw.push("enum AidaMotion {");
for (const [k, v] of Object.entries(t.motion.duration)) sw.push(`    static let ${k}: Double = ${(v / 1000).toFixed(3)}`);
sw.push(`    static let spring = Animation.spring(response: ${t.motion.spring.iosResponse}, dampingFraction: ${t.motion.spring.iosDamping})`);
sw.push(`    static let gentleSpring = Animation.spring(response: 0.6, dampingFraction: 0.82)`);
for (const [k, v] of Object.entries(t.motion.springs ?? {})) sw.push(`    static let ${k} = Animation.spring(response: ${v.iosResponse}, dampingFraction: ${v.iosDamping})`);
sw.push("}");
const swiftPath = join(root, "apps/ios/AidaPersonal/DesignSystem/AidaTokens.swift");
mkdirSync(dirname(swiftPath), { recursive: true });
writeFileSync(swiftPath, sw.join("\n") + "\n");
console.log("Token generati:\n -", cssPath.replace(root + "/", ""), "\n -", swiftPath.replace(root + "/", ""));
