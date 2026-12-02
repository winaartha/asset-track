#!/usr/bin/env node
/**
 * Root entrypoint for OpenAPI -> TypeScript code generation.
 *
 * The implementation lives in `packages/api-client/scripts/generate.mjs` so
 * `openapi-typescript` resolves from the workspace that declares it. Kept here
 * because the documented command is `npm run generate:api-client` from the repo
 * root.
 */
import { runCli } from "../packages/api-client/scripts/generate.mjs";

process.exitCode = await runCli(process.argv.slice(2));
