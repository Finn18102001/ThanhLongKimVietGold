#!/usr/bin/env node
// START - ECO0692_ANHNT - ENG-QUALITY - 11/12/2026
/**
 * §32.1 — Fail if a migration CREATE TABLE public.* has no GRANT in the same file.
 * Backup schemas (tlkv_backup_*) are ignored.
 *
 * Usage:
 *   node scripts/check-data-api-grants.mjs
 *   node scripts/check-data-api-grants.mjs --baseline   # list only, exit 0
 *
 * Allowlist (legacy / intentional no Data API): one path per line in
 * scripts/check-data-api-grants.allowlist
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const allowlistPath = path.join(__dirname, "check-data-api-grants.allowlist");
const baselineOnly = process.argv.includes("--baseline");

const CREATE_PUBLIC =
  /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-zA-Z0-9_]+)/gi;
const GRANT_ANY = /\bgrant\b/i;

function loadAllowlist() {
  if (!fs.existsSync(allowlistPath)) return new Set();
  return new Set(
    fs
      .readFileSync(allowlistPath, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#")),
  );
}

function main() {
  const allow = loadAllowlist();
  if (!fs.existsSync(migrationsDir)) {
    console.error(`Missing migrations dir: ${migrationsDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const violations = [];

  for (const file of files) {
    const rel = path.join("supabase/migrations", file).replace(/\\/g, "/");
    if (allow.has(rel) || allow.has(file)) continue;

    const full = path.join(migrationsDir, file);
    const sql = fs.readFileSync(full, "utf8");
    const tables = [];
    let m;
    CREATE_PUBLIC.lastIndex = 0;
    while ((m = CREATE_PUBLIC.exec(sql)) !== null) {
      tables.push(m[1]);
    }
    if (tables.length === 0) continue;

    if (!GRANT_ANY.test(sql)) {
      violations.push({
        file: rel,
        tables: [...new Set(tables)],
        reason: "CREATE TABLE public.* without any GRANT in same file",
      });
    }
  }

  if (violations.length === 0) {
    console.log(
      `[grant-check] OK — scanned ${files.length} migrations, no public CREATE without GRANT.`,
    );
    process.exit(0);
  }

  console.log(
    `[grant-check] ${violations.length} migration(s) create public table(s) without GRANT:`,
  );
  for (const v of violations) {
    console.log(`  - ${v.file}`);
    console.log(`      tables: ${v.tables.join(", ")}`);
    console.log(`      ${v.reason}`);
  }

  if (baselineOnly) {
    console.log("[grant-check] --baseline: exit 0 (report only).");
    process.exit(0);
  }

  console.error(
    "\n[grant-check] FAIL — add GRANT (or intentional REVOKE + comment) in the same migration, or allowlist legacy file.",
  );
  process.exit(1);
}

main();
// END - ECO0692_ANHNT - ENG-QUALITY - 11/12/2026
