#!/usr/bin/env node
// START - ECO0692_ANHNT - ENG-QUALITY - 11/12/2026
/**
 * Report-only: count cross-module imports under src/modules and src/shared.
 * Does not fail the process (Phase 1 boundary is report-only).
 *
 * Usage: node scripts/report-module-imports.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const modulesRoot = path.join(root, "src", "modules");
const sharedRoot = path.join(root, "src", "shared");

const IMPORT_RE =
  /from\s+["']@\/modules\/([a-z0-9-]+)(?:\/[^"']*)?["']/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules" || ent.name === ".next") continue;
      walk(p, out);
    } else if (/\.(ts|tsx|mts|cts)$/.test(ent.name) && !ent.name.endsWith(".d.ts")) {
      out.push(p);
    }
  }
  return out;
}

function moduleOfFile(filePath) {
  const norm = filePath.replace(/\\/g, "/");
  const marker = "/src/modules/";
  const i = norm.indexOf(marker);
  if (i >= 0) {
    const rest = norm.slice(i + marker.length);
    return rest.split("/")[0] || null;
  }
  if (norm.includes("/src/shared/")) return "shared";
  return null;
}

function main() {
  const files = [...walk(modulesRoot), ...walk(sharedRoot)];
  /** @type {Map<string, number>} */
  const edgeCounts = new Map();
  let crossTotal = 0;
  let selfTotal = 0;
  const samples = [];

  for (const file of files) {
    const fromMod = moduleOfFile(file);
    if (!fromMod) continue;
    const text = fs.readFileSync(file, "utf8");
    IMPORT_RE.lastIndex = 0;
    let m;
    while ((m = IMPORT_RE.exec(text)) !== null) {
      const toMod = m[1];
      if (toMod === fromMod) {
        selfTotal += 1;
        continue;
      }
      crossTotal += 1;
      const key = `${fromMod} -> ${toMod}`;
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
      if (samples.length < 15) {
        samples.push({
          edge: key,
          file: path.relative(root, file).replace(/\\/g, "/"),
        });
      }
    }
  }

  const edges = [...edgeCounts.entries()].sort((a, b) => b[1] - a[1]);

  console.log("[module-imports] report-only (does not fail)");
  console.log(`  files scanned: ${files.length}`);
  console.log(`  self-module imports: ${selfTotal}`);
  console.log(`  cross-module imports: ${crossTotal}`);
  console.log(`  distinct edges: ${edges.length}`);
  console.log("  top edges:");
  for (const [edge, n] of edges.slice(0, 20)) {
    console.log(`    ${n}\t${edge}`);
  }
  if (samples.length) {
    console.log("  sample files:");
    for (const s of samples.slice(0, 8)) {
      console.log(`    ${s.edge}  ←  ${s.file}`);
    }
  }
  process.exit(0);
}

main();
// END - ECO0692_ANHNT - ENG-QUALITY - 11/12/2026
