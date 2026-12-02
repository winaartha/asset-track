#!/usr/bin/env node
/**
 * End-to-end readiness verification for the module 01 foundation (task 4.2).
 *
 * Checks, in order:
 *   1. every long-running `docker-compose.yml` service is running & healthy,
 *      and the one-shot `minio-init` job exited successfully;
 *   2. `GET /api/v1/health` returns `200 OK` with database & storage `ok`;
 *   3. an unknown route returns the standard `{ "error": { code, message,
 *      details } }` envelope;
 *   4. the pagination/validation contract tests pass (`limit > 100` -> 422),
 *      via `pytest tests/test_errors_pagination.py`.
 *
 * Usage (from the repo root):
 *
 *   npm run verify:foundation
 *   npm run verify:foundation -- --api-url=http://localhost:8000
 *   npm run verify:foundation -- --skip-docker   # Docker not installed
 *   npm run verify:foundation -- --skip-tests    # only live HTTP checks
 *
 * Exit code 0 means every enabled check passed. The script never starts or
 * stops containers; run `docker compose up -d --wait` and the API first.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(import.meta.dirname, "..");
const apiDir = join(repoRoot, "apps", "api");

// --- CLI -------------------------------------------------------------------

const argv = process.argv.slice(2);
const options = { apiUrl: undefined, skipDocker: false, skipTests: false, timeout: 10 };

for (let index = 0; index < argv.length; index += 1) {
  const arg = argv[index];
  if (arg === "--help" || arg === "-h") {
    console.log(
      [
        "Usage: npm run verify:foundation -- [options]",
        "",
        "Options:",
        "  --api-url <url>   Base URL of the running API (default: APP_BASE_URL/.env)",
        "  --skip-docker     Skip the Docker Compose container health check",
        "  --skip-tests      Skip the pytest pagination/validation contract check",
        "  --timeout <sec>   Per-request timeout in seconds (default: 10)",
      ].join("\n"),
    );
    process.exit(0);
  } else if (arg === "--skip-docker") {
    options.skipDocker = true;
  } else if (arg === "--skip-tests") {
    options.skipTests = true;
  } else if (arg === "--api-url") {
    options.apiUrl = argv[index + 1];
    index += 1;
  } else if (arg.startsWith("--api-url=")) {
    options.apiUrl = arg.slice("--api-url=".length);
  } else if (arg === "--timeout") {
    options.timeout = Number(argv[index + 1]);
    index += 1;
  } else if (arg.startsWith("--timeout=")) {
    options.timeout = Number(arg.slice("--timeout=".length));
  } else {
    console.error(`[verify:foundation] Argumen tidak dikenal: ${arg}`);
    process.exit(2);
  }
}

if (!Number.isFinite(options.timeout) || options.timeout <= 0) {
  console.error("[verify:foundation] --timeout harus berupa angka > 0.");
  process.exit(2);
}

// --- Helpers ---------------------------------------------------------------

/** Read one key from the repo-root `.env` (no dependency on dotenv). */
function readDotEnv(key) {
  const envPath = join(repoRoot, ".env");
  if (!existsSync(envPath)) return undefined;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && match[1] === key) {
      return match[2].replace(/^['"]|['"]$/g, "").trim();
    }
  }
  return undefined;
}

const apiUrl = (
  options.apiUrl ??
  process.env.API_URL ??
  readDotEnv("APP_BASE_URL") ??
  "http://localhost:8000"
).replace(/\/+$/, "");

const timeoutMs = options.timeout * 1000;

/** Resolve the project virtualenv Python, mirroring scripts/run-api.mjs. */
function resolvePython() {
  const candidates =
    process.platform === "win32"
      ? [join(apiDir, ".venv", "Scripts", "python.exe")]
      : [join(apiDir, ".venv", "bin", "python"), join(apiDir, ".venv", "bin", "python3")];
  const python = candidates.find((candidate) => existsSync(candidate));
  if (!python) {
    throw new Error(
      "Virtualenv Python tidak ditemukan. Buat dulu: cd apps/api && py -3.12 -m venv .venv && .venv\\Scripts\\pip install -e \".[dev]\"",
    );
  }
  return python;
}

/** GET a JSON endpoint with a hard timeout; returns status + parsed body. */
async function getJson(path) {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { status: response.status, body, text };
}

/** Parse `docker compose ps --format json` (array or newline-delimited JSON). */
function parseComposeRows(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) return JSON.parse(trimmed);
  return trimmed
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

// --- Checks ----------------------------------------------------------------

async function checkDocker() {
  // On Windows `docker` is a .cmd shim, so it must run through the shell; the
  // command is a fixed string (no user input) to avoid Node's DEP0190 warning.
  const composeArgs = ["compose", "ps", "--all", "--format", "json"];
  const result =
    process.platform === "win32"
      ? spawnSync(`docker ${composeArgs.join(" ")}`, {
          cwd: repoRoot,
          encoding: "utf8",
          shell: true,
        })
      : spawnSync("docker", composeArgs, { cwd: repoRoot, encoding: "utf8" });

  const detail = (result.stderr || result.stdout || "").trim();
  if (
    result.error?.code === "ENOENT" ||
    (result.status !== 0 && /not recognized|command not found|No such file/i.test(detail))
  ) {
    throw new Error(
      "Docker CLI tidak ditemukan. Jalankan dengan --skip-docker bila Docker tidak tersedia di mesin ini.",
    );
  }
  if (result.status !== 0) {
    throw new Error(`\`docker compose ps\` gagal (exit ${result.status}). ${detail}`);
  }

  const rows = parseComposeRows(result.stdout);
  if (rows.length === 0) {
    throw new Error(
      "Tidak ada container Compose yang berjalan. Jalankan `docker compose up -d --wait` lebih dulu.",
    );
  }

  const byService = new Map(rows.map((row) => [row.Service, row]));
  const problems = [];

  for (const service of ["postgres", "minio", "mailpit", "redis"]) {
    const row = byService.get(service);
    if (!row) {
      problems.push(`${service}: container tidak ditemukan`);
    } else if (row.State !== "running") {
      problems.push(`${service}: state=${row.State}`);
    } else if (row.Health && row.Health !== "healthy") {
      problems.push(`${service}: health=${row.Health}`);
    }
  }

  const init = byService.get("minio-init");
  if (!init) {
    problems.push("minio-init: container tidak ditemukan (bucket belum dibuat?)");
  } else if (init.State !== "exited" || String(init.ExitCode ?? "") !== "0") {
    problems.push(`minio-init: state=${init.State} exit=${init.ExitCode}`);
  }

  if (problems.length > 0) {
    throw new Error(problems.join("; "));
  }

  const healthy = ["postgres", "minio", "mailpit", "redis"]
    .map((service) => `${service} (${byService.get(service).Health ?? "running"})`)
    .join(", ");
  return `${healthy}, minio-init exit 0`;
}

async function checkHealth() {
  const { status, body, text } = await getJson("/api/v1/health");

  if (status !== 200) {
    const detail = body ? JSON.stringify(body) : text.slice(0, 300);
    throw new Error(`HTTP ${status} (diharapkan 200): ${detail}`);
  }
  if (body?.status !== "ok") {
    throw new Error(`status="${body?.status}" (diharapkan "ok")`);
  }
  if (body?.components?.database !== "ok") {
    throw new Error(`components.database="${body?.components?.database}" (diharapkan "ok")`);
  }
  if (body?.components?.storage !== "ok") {
    throw new Error(`components.storage="${body?.components?.storage}" (diharapkan "ok")`);
  }

  return `200 OK, database=ok, storage=ok (v${body.version}, ${body.environment})`;
}

async function checkErrorEnvelope() {
  const { status, body, text } = await getJson("/api/v1/__verification_missing__");

  if (status !== 404) {
    throw new Error(`HTTP ${status} (diharapkan 404): ${text.slice(0, 300)}`);
  }
  if (!body || Object.keys(body).join(",") !== "error") {
    throw new Error(`body tidak memakai envelope baku: ${text.slice(0, 300)}`);
  }

  const allowed = new Set(["code", "message", "details"]);
  const unknown = Object.keys(body.error ?? {}).filter((key) => !allowed.has(key));
  if (unknown.length > 0) {
    throw new Error(`field tak dikenal di error: ${unknown.join(", ")}`);
  }
  if (body.error?.code !== "NOT_FOUND") {
    throw new Error(`error.code="${body.error?.code}" (diharapkan "NOT_FOUND")`);
  }
  if (typeof body.error?.message !== "string" || body.error.message.trim() === "") {
    throw new Error("error.message kosong");
  }

  return `404 NOT_FOUND + {code, message, details}`;
}

async function checkPaginationContract() {
  const python = resolvePython();
  const result = spawnSync(
    python,
    ["-m", "pytest", "tests/test_errors_pagination.py", "-q"],
    { cwd: apiDir, encoding: "utf8" },
  );

  if (result.status !== 0) {
    const detail = (result.stdout || result.stderr || "").trim().split(/\r?\n/).slice(-8).join("\n");
    throw new Error(`pytest gagal (exit ${result.status}):\n${detail}`);
  }

  const summary = (result.stdout || "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .at(-1);
  return `pytest tests/test_errors_pagination.py lulus${summary ? ` (${summary})` : ""}`;
}

// --- Runner ----------------------------------------------------------------

const checks = [];
if (!options.skipDocker) checks.push(["Docker Compose sehat", checkDocker]);
checks.push(["GET /api/v1/health", checkHealth]);
checks.push(["Error envelope (404)", checkErrorEnvelope]);
if (!options.skipTests) {
  checks.push(["Validasi & pagination (limit > 100)", checkPaginationContract]);
}

console.log(`[verify:foundation] Target API: ${apiUrl}`);
if (options.skipDocker) console.log("[verify:foundation] Docker check dilewati (--skip-docker)");
if (options.skipTests) console.log("[verify:foundation] pytest check dilewati (--skip-tests)");
console.log("");

let failures = 0;
for (const [name, run] of checks) {
  try {
    const detail = await run();
    console.log(`PASS  ${name}`);
    if (detail) console.log(`      ${detail}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${name}`);
    const message = error instanceof Error ? error.message : String(error);
    for (const line of message.split(/\r?\n/)) console.log(`      ${line}`);
  }
}

console.log("");
if (failures > 0) {
  console.log(`[verify:foundation] ${failures} dari ${checks.length} pemeriksaan GAGAL.`);
  process.exit(1);
}
console.log(`[verify:foundation] ${checks.length}/${checks.length} pemeriksaan LULUS.`);
