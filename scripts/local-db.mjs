// Mirrors the local Worker binding. Never reads hosted credentials or uses --remote.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const config = "dist/server/wrangler.json";
if (!existsSync(config)) throw new Error("先に pnpm build を実行してください。");

const { d1_databases: bindings } = JSON.parse(readFileSync(config, "utf8"));
const db = bindings.find(({ binding }) => binding === "DB");
if (!db) throw new Error("DB の設定を確認してください。");
const dir = ".wrangler";
mkdirSync(dir, { recursive: true });
const local = join(dir, "local-d1.json");
writeFileSync(
  local,
  JSON.stringify({
    name: "hodoki-local",
    compatibility_date: "2026-05-15",
    d1_databases: [{ ...db, remote: false, migrations_dir: "../drizzle" }],
  }),
);

const result = spawnSync(
  process.execPath,
  [
    "--import",
    "./scripts/sites-env.mjs",
    "./node_modules/wrangler/bin/wrangler.js",
    "d1",
    "migrations",
    "apply",
    "DB",
    "--local",
    "--config",
    local,
    "--persist-to",
    process.argv.includes("--test") ? ".wrangler/e2e" : ".wrangler/state",
  ],
  { stdio: ["ignore", "inherit", "inherit"] },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
