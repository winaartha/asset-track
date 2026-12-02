#!/usr/bin/env node
/**
 * Placeholder for the OpenAPI -> TypeScript code generation pipeline.
 *
 * Full implementation lands in task 3.3 (`apps/mobile` & `packages/api-client`).
 * Planned flow: fetch the running FastAPI `/openapi.json`, then run
 * `openapi-typescript` (or `orval` for TanStack Query hooks) into
 * `packages/api-client/src/generated/`.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

const API_URL = process.env.API_URL ?? "http://localhost:8000";
const outputDir = join(process.cwd(), "packages", "api-client", "src", "generated");

console.log("[generate:api-client] Placeholder script — not implemented yet.");
console.log(`[generate:api-client] Target OpenAPI schema: ${API_URL}/openapi.json`);
console.log(`[generate:api-client] Output directory: ${outputDir}`);
console.log(
  `[generate:api-client] Output directory exists: ${existsSync(outputDir) ? "yes" : "no"}`,
);
console.log("[generate:api-client] See task 3.3 in openspec/changes/01-platform-foundation/tasks.md");
process.exit(0);
