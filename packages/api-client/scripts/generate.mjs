#!/usr/bin/env node
/**
 * Generate TypeScript types from the FastAPI OpenAPI schema.
 *
 * Default flow (no arguments):
 *   1. ask the FastAPI app for its schema via `apps/api/scripts/export_openapi.py`
 *      (no server, database or Docker required — the schema is built from the
 *      route definitions);
 *   2. feed it to `openapi-typescript`;
 *   3. write `src/generated/schema.d.ts`, which `src/index.ts` re-exports.
 *
 * Alternatives:
 *   npm run generate:api-client -- --input openapi.json
 *   npm run generate:api-client -- --url http://localhost:8000/openapi.json
 *   npm run generate:api-client -- --check           # fail if output is stale
 *
 * `--python <exe>` overrides interpreter discovery; otherwise the local
 * `apps/api/.venv` is preferred, then `PYTHON`, then `python3`/`python`.
 *
 * The generated file is committed so `npm run typecheck` and app builds work
 * without a Python toolchain; re-run this script whenever the API schema
 * changes (the script verifies `GET /api/v1/health` is present).
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import openapiTS, { astToString } from "openapi-typescript";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(HERE, "..");
const REPO_ROOT = resolve(PACKAGE_ROOT, "..", "..");
const API_ROOT = join(REPO_ROOT, "apps", "api");
const EXPORT_SCRIPT = join(API_ROOT, "scripts", "export_openapi.py");
const DEFAULT_OUTPUT = join(PACKAGE_ROOT, "src", "generated", "schema.d.ts");

/** Path documented by the backend; the generated types must include it. */
const REQUIRED_HEALTH_PATH = "/api/v1/health";

const BANNER = `/**
 * AUTO-GENERATED FILE - DO NOT EDIT.
 *
 * Source: FastAPI OpenAPI schema (\`GET /openapi.json\`, \`apps/api\`).
 * Regenerate with: npm run generate:api-client
 */
`;

const USAGE = `Usage: npm run generate:api-client -- [options]

Options:
  -i, --input <file>    read the schema from a JSON file instead of FastAPI
  -u, --url <url>       read the schema from a URL (e.g. /openapi.json)
  -o, --output <file>   destination (default: packages/api-client/src/generated/schema.d.ts)
  -p, --python <exe>    Python interpreter used to export the schema
      --check           do not write; exit 1 when the output is out of date
  -h, --help            show this help`;

function log(message) {
  console.log(`[generate:api-client] ${message}`);
}

function parseArgs(argv) {
  const options = { output: DEFAULT_OUTPUT, input: null, url: null, python: null, check: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new Error(`${arg} requires a value`);
      }
      index += 1;
      return value;
    };

    switch (arg) {
      case "-i":
      case "--input":
        options.input = next();
        break;
      case "-u":
      case "--url":
        options.url = next();
        break;
      case "-o":
      case "--output":
        options.output = resolve(process.cwd(), next());
        break;
      case "-p":
      case "--python":
        options.python = next();
        break;
      case "--check":
        options.check = true;
        break;
      case "-h":
      case "--help":
        options.help = true;
        break;
      default:
        throw new Error(`unknown option: ${arg}`);
    }
  }

  if (options.input && options.url) {
    throw new Error("use either --input or --url, not both");
  }
  return options;
}

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.error) throw result.error;
  return result;
}

/** Return the first interpreter that can run Python. */
function resolvePython(explicit) {
  const localVenv =
    process.platform === "win32"
      ? join(API_ROOT, ".venv", "Scripts", "python.exe")
      : join(API_ROOT, ".venv", "bin", "python");

  const candidates = [
    explicit,
    process.env.PYTHON,
    existsSync(localVenv) ? localVenv : null,
    ...(process.platform === "win32" ? ["py", "python"] : ["python3", "python"]),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate.includes("\\") || candidate.includes("/")) {
      if (existsSync(candidate)) return candidate;
      continue;
    }
    const probe = run(candidate, ["--version"]);
    if (probe.status === 0) return candidate;
  }

  throw new Error(
    "no Python interpreter found; create apps/api/.venv or pass --python <exe>",
  );
}

function exportSchemaFromFastApi(python) {
  if (!existsSync(EXPORT_SCRIPT)) {
    throw new Error(`missing FastAPI export script: ${EXPORT_SCRIPT}`);
  }

  const workDir = mkdtempSync(join(tmpdir(), "assettrack-openapi-"));
  const schemaPath = join(workDir, "openapi.json");
  try {
    const result = run(python, [EXPORT_SCRIPT, "--output", schemaPath], { cwd: API_ROOT });
    if (result.status !== 0) {
      throw new Error(`FastAPI schema export failed:\n${result.stderr || result.stdout}`);
    }
    log(`exported schema with ${python}`);
    return JSON.parse(readFileSync(schemaPath, "utf8"));
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function loadSchema(options) {
  if (options.url) {
    log(`fetching ${options.url}`);
    const response = await fetch(options.url, { headers: { accept: "application/json" } });
    if (!response.ok) {
      throw new Error(`could not fetch ${options.url}: HTTP ${response.status}`);
    }
    return response.json();
  }

  if (options.input) {
    const inputPath = resolve(process.cwd(), options.input);
    log(`reading ${inputPath}`);
    return JSON.parse(readFileSync(inputPath, "utf8"));
  }

  return exportSchemaFromFastApi(resolvePython(options.python));
}

function assertSchema(schema) {
  if (!schema || typeof schema !== "object" || typeof schema.paths !== "object" || !schema.paths) {
    throw new Error("schema is not an OpenAPI document (missing `paths`)");
  }
  if (!(REQUIRED_HEALTH_PATH in schema.paths)) {
    throw new Error(`schema is missing ${REQUIRED_HEALTH_PATH}; check the FastAPI routers`);
  }
}

async function render(schema) {
  const ast = await openapiTS(schema);
  return `${BANNER}\n${astToString(ast)}\n`;
}

function describe(schema) {
  const paths = Object.keys(schema.paths ?? {}).length;
  const schemas = Object.keys(schema.components?.schemas ?? {}).length;
  return `${paths} path(s), ${schemas} schema(s)`;
}

export async function runCli(argv = []) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`[generate:api-client] ${error.message}\n\n${USAGE}`);
    return 1;
  }

  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  try {
    const schema = await loadSchema(options);
    assertSchema(schema);

    const contents = await render(schema);

    if (options.check) {
      if (!existsSync(options.output)) {
        throw new Error(`generated file is missing: ${options.output}; run without --check`);
      }
      const current = readFileSync(options.output, "utf8");
      // Git may check the generated file out with CRLF on Windows; compare
      // content, not the working-tree line endings.
      const normalize = (text) => text.replace(/\r\n/g, "\n");
      if (normalize(current) !== normalize(contents)) {
        throw new Error(`generated file is out of date: ${options.output}`);
      }
      log(`up to date (${describe(schema)})`);
      return 0;
    }

    mkdirSync(dirname(options.output), { recursive: true });
    writeFileSync(options.output, contents, "utf8");
    log(`wrote ${options.output} (${describe(schema)})`);
    log(`verified typed health endpoint: ${REQUIRED_HEALTH_PATH}`);
    return 0;
  } catch (error) {
    console.error(`[generate:api-client] ${error.message}`);
    return 1;
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  process.exitCode = await runCli(process.argv.slice(2));
}
