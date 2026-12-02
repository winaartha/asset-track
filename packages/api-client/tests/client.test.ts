import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { API_ROUTES, API_V1_PREFIX, createApiClient } from "../src/index.ts";
import type { ApiRoutes, HealthResponse } from "../src/index.ts";

// Compile-time contract: the generated schema must expose `GET /api/v1/health`
// and the DTO must keep the response fields the mobile app renders.
const healthRoute: keyof ApiRoutes = "/health";
const healthStatus: HealthResponse["status"] = "ok";

test("relative routes match the generated schema", () => {
  assert.equal(API_V1_PREFIX, "/api/v1");
  assert.equal(API_ROUTES.health, healthRoute);
  assert.equal(healthStatus, "ok");
});

test("the generated declaration includes the health endpoint and DTO", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  assert.match(schema, /"\/api\/v1\/health"/);
  assert.match(schema, /HealthResponse: \{/);
  assert.match(schema, /status: "ok" \| "degraded"/);
  assert.match(schema, /database: "ok" \| "down"/);
  assert.match(schema, /storage: "ok" \| "down"/);
});

test("health().get() calls the public endpoint through the transport", async () => {
  const calls: Array<{ path: string; options?: { auth?: boolean } }> = [];
  const http = {
    async get<T>(path: string, options?: { auth?: boolean }): Promise<T> {
      calls.push({ path, options });
      return {
        status: "ok",
        environment: "test",
        version: "0.1.0",
        components: { database: "ok", storage: "ok" },
      } as T;
    },
  };

  const api = createApiClient(http);
  const health = await api.health.get();

  assert.deepEqual(calls, [{ path: "/health", options: { auth: false, signal: undefined } }]);
  assert.equal(health.status, "ok");
  assert.deepEqual(health.components, { database: "ok", storage: "ok" });
});

test("transport errors bubble up untouched", async () => {
  const http = {
    async get<T>(): Promise<T> {
      throw new Error("NETWORK_ERROR");
    },
  };

  await assert.rejects(createApiClient(http).health.get(), /NETWORK_ERROR/);
});
