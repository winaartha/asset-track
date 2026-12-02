import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";

import { ApiError } from "../src/lib/api-error.ts";
import { buildUrl, createHttpClient, type HttpClientConfig } from "../src/lib/http.ts";

let server: Server;
let baseUrl = "";
const refreshCalls: string[] = [];

before(async () => {
  server = createServer((request, response) => {
    let rawBody = "";
    request.on("data", (chunk) => {
      rawBody += chunk;
    });
    request.on("end", () => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const json = (status: number, payload: unknown) => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(payload));
      };

      switch (url.pathname) {
        case "/api/v1/echo":
          return json(200, {
            authorization: request.headers.authorization ?? null,
            method: request.method,
            body: rawBody ? JSON.parse(rawBody) : null,
            query: Object.fromEntries(url.searchParams.entries()),
          });
        case "/api/v1/unauthorized":
          return json(401, {
            error: { code: "UNAUTHORIZED", message: "Autentikasi diperlukan.", details: null },
          });
        case "/api/v1/expired":
          refreshCalls.push(request.headers.authorization ?? "none");
          if (request.headers.authorization === "Bearer fresh") return json(200, { ok: true });
          return json(401, {
            error: { code: "TOKEN_EXPIRED", message: "Token kedaluwarsa." },
          });
        case "/api/v1/server-error":
          return json(500, {
            error: { code: "INTERNAL_ERROR", message: "Terjadi kesalahan pada server." },
          });
        case "/api/v1/no-content":
          response.writeHead(204);
          return response.end();
        case "/api/v1/plain":
          response.writeHead(200, { "content-type": "text/plain" });
          return response.end("pong");
        case "/api/v1/html-error":
          response.writeHead(502, { "content-type": "text/html" });
          return response.end("<html>bad gateway</html>");
        default:
          return json(404, { error: { code: "NOT_FOUND", message: "Tidak ditemukan." } });
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function client(overrides: Partial<HttpClientConfig> = {}) {
  return createHttpClient({ baseUrl, apiPrefix: "/api/v1", ...overrides });
}

test("attaches the bearer token, serialises the body and the query", async () => {
  const http = client({ getAccessToken: () => "access-token" });

  const result = await http.post<{
    authorization: string;
    body: unknown;
    query: Record<string, string>;
  }>("/echo", { hello: "world" }, { query: { page: 2, skipped: undefined } });

  assert.equal(result.authorization, "Bearer access-token");
  assert.deepEqual(result.body, { hello: "world" });
  assert.deepEqual(result.query, { page: "2" });
});

test("omits the token for public endpoints", async () => {
  const http = client({ getAccessToken: () => "access-token" });

  const result = await http.get<{ authorization: string | null }>("/echo", { auth: false });

  assert.equal(result.authorization, null);
});

test("maps the error envelope onto ApiError", async () => {
  const http = client();

  await assert.rejects(http.get("/unauthorized"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 401);
    assert.equal(error.code, "UNAUTHORIZED");
    assert.equal(error.message, "Autentikasi diperlukan.");
    return true;
  });
});

test("refreshes once on 401 and retries the request", async () => {
  let refreshed = 0;
  const http = client({
    getAccessToken: () => "expired",
    refreshAccessToken: async () => {
      refreshed += 1;
      return "fresh";
    },
  });

  const result = await http.get<{ ok: boolean }>("/expired");

  assert.deepEqual(result, { ok: true });
  assert.equal(refreshed, 1);
});

test("signs out when the refresh attempt fails", async () => {
  let signedOut = 0;
  const http = client({
    getAccessToken: () => "expired",
    refreshAccessToken: () => null,
    onUnauthorized: () => {
      signedOut += 1;
    },
  });

  await assert.rejects(http.get("/expired"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "TOKEN_EXPIRED");
    return true;
  });
  assert.equal(signedOut, 1);
});

test("does not attempt a refresh for public endpoints", async () => {
  let refreshed = 0;
  const http = client({
    refreshAccessToken: () => {
      refreshed += 1;
      return "fresh";
    },
  });

  await assert.rejects(http.get("/unauthorized", { auth: false }), ApiError);

  assert.equal(refreshed, 0);
});

test("returns undefined for 204 responses", async () => {
  const http = client();
  assert.equal(await http.delete("/no-content"), undefined);
});

test("returns text for non-JSON responses", async () => {
  const http = client();
  assert.equal(await http.get<string>("/plain"), "pong");
});

test("falls back when an error body is not JSON", async () => {
  const http = client();

  await assert.rejects(http.get("/html-error"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 502);
    assert.equal(error.code, "HTTP_502");
    return true;
  });
});

test("maps transport failures to NETWORK_ERROR", async () => {
  const http = createHttpClient({ baseUrl: "http://127.0.0.1:1", apiPrefix: "/api/v1" });

  await assert.rejects(http.get("/anything"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 0);
    assert.equal(error.code, "NETWORK_ERROR");
    return true;
  });
});

test("buildUrl joins the base, prefix and query", () => {
  assert.equal(
    buildUrl("http://api.test/", "/api/v1", "health", { limit: 10, skip: null }),
    "http://api.test/api/v1/health?limit=10",
  );
  assert.equal(buildUrl("http://api.test", "", "/x"), "http://api.test/x");
});
