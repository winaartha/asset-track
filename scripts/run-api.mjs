#!/usr/bin/env node
/**
 * Cross-platform launcher for the FastAPI dev server (`npm run dev:api`).
 *
 * Resolves the project virtualenv Python regardless of OS:
 *   - Windows: <api>/.venv/Scripts/python.exe
 *   - POSIX:   <api>/.venv/bin/python
 *
 * The virtualenv itself is created in task 2.1 (`apps/api/pyproject.toml` +
 * dependency install). Until then this script fails with actionable guidance
 * instead of a cryptic "uvicorn is not recognized" error.
 *
 * Extra CLI args are forwarded to uvicorn, e.g. `npm run dev:api -- --port 8001`.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "..");
const apiDir = join(repoRoot, "apps", "api");

const venvCandidates =
  process.platform === "win32"
    ? [join(apiDir, ".venv", "Scripts", "python.exe")]
    : [
        join(apiDir, ".venv", "bin", "python"),
        join(apiDir, ".venv", "bin", "python3"),
      ];

const python = venvCandidates.find((candidate) => existsSync(candidate));

if (!python) {
  console.error("[dev:api] Virtualenv Python tidak ditemukan.");
  console.error(`[dev:api] Lokasi yang dicek:\n${venvCandidates.map((p) => `  - ${p}`).join("\n")}`);
  console.error("");
  console.error("[dev:api] Buat virtualenv terlebih dahulu (task 2.1 di");
  console.error("         openspec/changes/01-platform-foundation/tasks.md):");
  console.error("");
  console.error("  cd apps/api");
  if (process.platform === "win32") {
    console.error("  py -3.12 -m venv .venv");
    console.error("  .venv\\Scripts\\python -m pip install -e .");
  } else {
    console.error("  python3.12 -m venv .venv");
    console.error("  .venv/bin/python -m pip install -e .");
  }
  process.exit(1);
}

if (!existsSync(join(apiDir, "app", "main.py"))) {
  console.error("[dev:api] apps/api/app/main.py belum ada — kerangka FastAPI dibuat pada task 2.1.");
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
const hasHostArg = extraArgs.some((arg) => arg === "--host" || arg.startsWith("--host="));
const uvicornArgs = [
  "-m",
  "uvicorn",
  "app.main:app",
  "--reload",
  ...(hasHostArg ? [] : ["--host", "0.0.0.0"]),
  "--app-dir",
  apiDir,
  ...extraArgs,
];

const result = spawnSync(python, uvicornArgs, { stdio: "inherit", cwd: repoRoot });

if (result.error) {
  console.error(`[dev:api] Gagal menjalankan Python: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
