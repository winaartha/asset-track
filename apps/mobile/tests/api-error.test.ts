import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, parseErrorEnvelope, statusFallbackCode } from "../src/lib/api-error.ts";

test("parseErrorEnvelope reads the canonical backend envelope", () => {
  const parsed = parseErrorEnvelope({
    error: { code: "VALIDATION_ERROR", message: "Data tidak valid.", details: { fields: [] } },
  });
  assert.deepEqual(parsed, {
    code: "VALIDATION_ERROR",
    message: "Data tidak valid.",
    details: { fields: [] },
  });
});

test("parseErrorEnvelope rejects bodies without the envelope", () => {
  assert.equal(parseErrorEnvelope(null), null);
  assert.equal(parseErrorEnvelope("nope"), null);
  assert.equal(parseErrorEnvelope({ detail: "Not Found" }), null);
  assert.equal(parseErrorEnvelope({ error: { message: "tanpa kode" } }), null);
  assert.equal(parseErrorEnvelope({ error: { code: "X", message: "" } }), null);
});

test("ApiError.fromResponse prefers the envelope", () => {
  const error = ApiError.fromResponse(422, {
    error: { code: "VALIDATION_ERROR", message: "Data tidak valid.", details: { fields: ["n"] } },
  });
  assert.equal(error.status, 422);
  assert.equal(error.code, "VALIDATION_ERROR");
  assert.equal(error.message, "Data tidak valid.");
  assert.deepEqual(error.details, { fields: ["n"] });
});

test("ApiError.fromResponse falls back for non-envelope bodies", () => {
  const error = ApiError.fromResponse(502, "<html>bad gateway</html>");
  assert.equal(error.status, 502);
  assert.equal(error.code, "HTTP_502");
  assert.equal(error.message, "Server tidak dapat dijangkau.");
});

test("ApiError.network uses status 0", () => {
  const error = ApiError.network(new Error("ECONNREFUSED"));
  assert.equal(error.status, 0);
  assert.equal(error.code, "NETWORK_ERROR");
  assert.match(error.message, /terhubung/);
});

test("statusFallbackCode", () => {
  assert.equal(statusFallbackCode(0), "NETWORK_ERROR");
  assert.equal(statusFallbackCode(418), "HTTP_418");
});
