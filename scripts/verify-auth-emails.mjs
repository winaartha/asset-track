#!/usr/bin/env node
/**
 * End-to-end verification of the module 02 authentication emails (task 4.2).
 *
 * Unlike the pytest suites, which replace the SMTP adapter with an in-memory
 * fake, this script talks to a *running* API plus the real Mailpit SMTP/API and
 * PostgreSQL from `docker-compose.yml`. It proves the transactional emails are
 * actually delivered and that their one-shot tokens work through the public
 * endpoints.
 *
 * Checks, in order:
 *   1. the API is reachable with a healthy database and Mailpit's HTTP API is
 *      reachable;
 *   2. register -> verification email in Mailpit -> verify token -> login;
 *   3. forgot password -> reset email in Mailpit -> reset token -> the old
 *      refresh token is rejected (`401`) -> login with the new password;
 *   4. invite a member -> invitation email in Mailpit -> accept the invitation
 *      with the emailed token -> the invited user can login.
 *
 * Usage (from the repo root):
 *
 *   docker compose up -d --wait
 *   npm run dev:api
 *   npm run verify:auth-emails
 *
 *   npm run verify:auth-emails -- --api-url=http://localhost:8000
 *   npm run verify:auth-emails -- --mailpit-url=http://localhost:8025
 *
 * Exit code 0 means every scenario passed. The script creates one throwaway
 * company per run (unique email addresses), so it never touches existing data.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const repoRoot = resolve(import.meta.dirname, "..");

// --- CLI -------------------------------------------------------------------

const argv = process.argv.slice(2);
const options = {
  apiUrl: undefined,
  mailpitUrl: undefined,
  timeout: 10,
  wait: 30,
};

for (let index = 0; index < argv.length; index += 1) {
  const arg = argv[index];
  if (arg === "--help" || arg === "-h") {
    console.log(
      [
        "Usage: npm run verify:auth-emails -- [options]",
        "",
        "Options:",
        "  --api-url <url>      Base URL of the running API (default: APP_BASE_URL/.env)",
        "  --mailpit-url <url>  Base URL of the Mailpit HTTP API (default: MAILPIT_URL/.env)",
        "  --timeout <sec>      Per-request timeout in seconds (default: 10)",
        "  --wait <sec>         How long to wait for an email to arrive (default: 30)",
      ].join("\n"),
    );
    process.exit(0);
  } else if (arg === "--api-url") {
    options.apiUrl = argv[index + 1];
    index += 1;
  } else if (arg.startsWith("--api-url=")) {
    options.apiUrl = arg.slice("--api-url=".length);
  } else if (arg === "--mailpit-url") {
    options.mailpitUrl = argv[index + 1];
    index += 1;
  } else if (arg.startsWith("--mailpit-url=")) {
    options.mailpitUrl = arg.slice("--mailpit-url=".length);
  } else if (arg === "--timeout") {
    options.timeout = Number(argv[index + 1]);
    index += 1;
  } else if (arg.startsWith("--timeout=")) {
    options.timeout = Number(arg.slice("--timeout=".length));
  } else if (arg === "--wait") {
    options.wait = Number(argv[index + 1]);
    index += 1;
  } else if (arg.startsWith("--wait=")) {
    options.wait = Number(arg.slice("--wait=".length));
  } else {
    console.error(`[verify:auth-emails] Argumen tidak dikenal: ${arg}`);
    process.exit(2);
  }
}

for (const [name, value] of [
  ["--timeout", options.timeout],
  ["--wait", options.wait],
]) {
  if (!Number.isFinite(value) || value <= 0) {
    console.error(`[verify:auth-emails] ${name} harus berupa angka > 0.`);
    process.exit(2);
  }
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

const mailpitUrl = (
  options.mailpitUrl ??
  process.env.MAILPIT_URL ??
  readDotEnv("MAILPIT_URL") ??
  "http://localhost:8025"
).replace(/\/+$/, "");

const timeoutMs = options.timeout * 1000;
const mailWaitMs = options.wait * 1000;

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

/** Perform an HTTP request and return `{ status, body, text }`. */
async function requestJson(url, { method = "GET", body, token } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await response.text();
  let parsed;
  try {
    parsed = text === "" ? undefined : JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  return { status: response.status, body: parsed, text };
}

function api(path, init) {
  return requestJson(`${apiUrl}${path}`, init);
}

function mailpit(path) {
  return requestJson(`${mailpitUrl}${path}`);
}

function describeResponse(response) {
  const code = response.body?.error?.code;
  const message = response.body?.error?.message;
  if (code || message) return `${code ?? "ERROR"}: ${message ?? "(tanpa pesan)"}`;
  return response.text.slice(0, 300) || "(body kosong)";
}

function expectStatus(response, expected, label) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(response.status)) {
    throw new Error(
      `${label}: HTTP ${response.status} (diharapkan ${allowed.join("/")}) - ` +
        describeResponse(response),
    );
  }
  return response.body;
}

function expectErrorCode(response, status, code, label) {
  expectStatus(response, status, label);
  const actual = response.body?.error?.code;
  if (actual !== code) {
    throw new Error(
      `${label}: error.code="${actual}" (diharapkan "${code}") - ` +
        describeResponse(response),
    );
  }
}

/**
 * Poll Mailpit until a message to `to` with `subject` arrives, then return its
 * full detail (including the plain-text body used to extract the token).
 */
async function waitForEmail({ to, subject }) {
  const deadline = Date.now() + mailWaitMs;
  const recipient = to.toLowerCase();
  let lastError = "belum ada pesan";

  while (Date.now() < deadline) {
    try {
      const listing = await mailpit("/api/v1/messages?limit=200");
      if (listing.status !== 200) {
        lastError = `Mailpit GET /api/v1/messages -> HTTP ${listing.status}`;
      } else {
        const message = (listing.body?.messages ?? []).find(
          (candidate) =>
            (candidate.To ?? []).some(
              (address) => String(address.Address ?? "").toLowerCase() === recipient,
            ) && (!subject || candidate.Subject === subject),
        );
        if (message) {
          const detail = await mailpit(
            `/api/v1/message/${encodeURIComponent(message.ID)}`,
          );
          if (detail.status === 200 && detail.body) return detail.body;
          lastError =
            `Mailpit GET /api/v1/message/${message.ID} -> HTTP ${detail.status}`;
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(500);
  }

  throw new Error(
    `Email "${subject ?? "(subjek apa pun)"}" untuk ${to} tidak diterima ` +
      `dalam ${options.wait} detik. ${lastError}`,
  );
}

/** Extract the ``Token: ...`` line that every auth email includes. */
function extractToken(message, label) {
  const match = /^Token:\s*(\S+)\s*$/m.exec(message.Text ?? "");
  if (!match) {
    throw new Error(
      `${label}: baris "Token:" tidak ditemukan di body email. ` +
        `Snippet: ${String(message.Text ?? "").slice(0, 200)}`,
    );
  }
  return match[1];
}

// --- Scenarios -------------------------------------------------------------

const runId = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
const password = "Rahasia123";
const newPassword = "Rahasia456";
const inviteePassword = "Rahasia789";
const ownerEmail = `e2e-owner-${runId}@example.com`;
const inviteeEmail = `e2e-invitee-${runId}@example.com`;
const companyName = `E2E ${runId}`;

async function checkApiHealth() {
  const response = await api("/api/v1/health");
  if (![200, 503].includes(response.status)) {
    throw new Error(
      `GET /api/v1/health: HTTP ${response.status} - ${describeResponse(response)}`,
    );
  }
  const body = response.body;
  // The auth flows only need PostgreSQL; object storage may be intentionally
  // absent in a local setup, so a degraded health response is still usable.
  if (body?.components?.database !== "ok") {
    throw new Error(
      `GET /api/v1/health: database="${body?.components?.database}" ` +
        '(diharapkan "ok")',
    );
  }
  return (
    `HTTP ${response.status}, database=${body.components.database}, ` +
    `storage=${body.components.storage}`
  );
}

async function checkMailpit() {
  const response = await mailpit("/api/v1/messages?limit=1");
  const body = expectStatus(response, 200, "GET Mailpit /api/v1/messages");
  return `${mailpitUrl}/api/v1/messages (${body?.total ?? 0} pesan tersimpan)`;
}

async function verifyRegistrationAndEmailVerification() {
  const register = await api("/api/v1/auth/register", {
    method: "POST",
    body: {
      name: "E2E Owner",
      email: ownerEmail,
      password,
      company_name: companyName,
      office_name: "Kantor E2E",
      office_code: "MAIN",
    },
  });
  const body = expectStatus(register, 201, "POST /auth/register");
  if (body?.user?.is_email_verified !== false) {
    throw new Error(
      `POST /auth/register: is_email_verified=${body?.user?.is_email_verified} ` +
        "(diharapkan false sebelum verifikasi)",
    );
  }

  const message = await waitForEmail({
    to: ownerEmail,
    subject: "Verifikasi email AssetTrack",
  });
  const token = extractToken(message, "Email verifikasi");

  const verified = await api("/api/v1/auth/verify-email", {
    method: "POST",
    body: { token },
  });
  expectStatus(verified, 200, "POST /auth/verify-email");

  const login = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email: ownerEmail, password },
  });
  const session = expectStatus(login, 200, "POST /auth/login setelah verifikasi");
  if (!session?.access_token || !session?.refresh_token) {
    throw new Error("POST /auth/login: access_token/refresh_token kosong");
  }
  if (session.user?.is_email_verified !== true) {
    throw new Error("POST /auth/login: user masih is_email_verified=false");
  }

  return {
    detail: `email diterima, token diverifikasi, login sebagai ${session.user.role}`,
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
  };
}

async function resetPasswordAndRevokeSessions({ refreshToken }) {
  const forgot = await api("/api/v1/auth/forgot-password", {
    method: "POST",
    body: { email: ownerEmail },
  });
  expectStatus(forgot, 202, "POST /auth/forgot-password");

  const message = await waitForEmail({
    to: ownerEmail,
    subject: "Reset kata sandi AssetTrack",
  });
  const token = extractToken(message, "Email reset kata sandi");

  const reset = await api("/api/v1/auth/reset-password", {
    method: "POST",
    body: { token, new_password: newPassword },
  });
  expectStatus(reset, 200, "POST /auth/reset-password");

  // The refresh token issued before the reset must be dead immediately.
  const staleRefresh = await api("/api/v1/auth/refresh", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
  expectStatus(staleRefresh, 401, "POST /auth/refresh dengan token lama");

  const oldPasswordLogin = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email: ownerEmail, password },
  });
  expectErrorCode(
    oldPasswordLogin,
    401,
    "INVALID_CREDENTIALS",
    "POST /auth/login dengan kata sandi lama",
  );

  const login = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email: ownerEmail, password: newPassword },
  });
  const session = expectStatus(login, 200, "POST /auth/login dengan kata sandi baru");
  if (!session?.access_token) {
    throw new Error("POST /auth/login baru: access_token kosong");
  }

  return {
    detail:
      "token reset diterima, sesi lama 401, kata sandi lama 401, " +
      "kata sandi baru berhasil login",
    accessToken: session.access_token,
  };
}

async function inviteAndAcceptMember({ accessToken }) {
  const invite = await api("/api/v1/invitations", {
    method: "POST",
    token: accessToken,
    body: { email: inviteeEmail, role: "company_admin" },
  });
  const invitation = expectStatus(invite, 201, "POST /invitations");

  const message = await waitForEmail({
    to: inviteeEmail,
    subject: "Undangan bergabung dengan AssetTrack",
  });
  if (!String(message.Text ?? "").includes(companyName)) {
    throw new Error("Email undangan tidak memuat nama perusahaan");
  }
  const token = extractToken(message, "Email undangan");

  const accept = await api("/api/v1/invitations/accept", {
    method: "POST",
    body: {
      token,
      name: "E2E Invitee",
      password: inviteePassword,
    },
  });
  const accepted = expectStatus(accept, 200, "POST /invitations/accept");
  if (accepted?.user?.email?.toLowerCase() !== inviteeEmail) {
    throw new Error(
      `POST /invitations/accept: email="${accepted?.user?.email}" ` +
        `(diharapkan "${inviteeEmail}")`,
    );
  }

  const login = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email: inviteeEmail, password: inviteePassword },
  });
  const session = expectStatus(login, 200, "POST /auth/login anggota baru");
  if (session.user?.role !== "company_admin") {
    throw new Error(
      `POST /auth/login anggota baru: role="${session.user?.role}" ` +
        '(diharapkan "company_admin")',
    );
  }

  return {
    detail:
      `undangan "${invitation?.invitation?.email ?? inviteeEmail}" diterima, ` +
      "akun aktif dan login berhasil",
  };
}

// --- Runner ----------------------------------------------------------------

console.log(`[verify:auth-emails] Target API: ${apiUrl}`);
console.log(`[verify:auth-emails] Mailpit: ${mailpitUrl}`);
console.log(`[verify:auth-emails] Run ID: ${runId}`);
console.log("");

try {
  const health = await checkApiHealth();
  const mailpit = await checkMailpit();
  console.log("PASS  API health & Mailpit");
  console.log(`      API: ${health}`);
  console.log(`      Mailpit: ${mailpit}`);

  const verification = await verifyRegistrationAndEmailVerification();
  console.log("PASS  Registrasi -> verifikasi email -> login");
  console.log(`      ${ownerEmail}: ${verification.detail}`);

  const reset = await resetPasswordAndRevokeSessions(verification);
  console.log("PASS  Forgot password -> reset -> sesi lama dicabut");
  console.log(`      ${reset.detail}`);

  const invitation = await inviteAndAcceptMember(reset);
  console.log("PASS  Undangan via email -> accept invitation -> login");
  console.log(`      ${invitation.detail}`);

  console.log("");
  console.log("[verify:auth-emails] 4/4 pemeriksaan LULUS.");
} catch (error) {
  console.log("");
  console.log("[verify:auth-emails] VERIFIKASI GAGAL.");
  const message = error instanceof Error ? error.message : String(error);
  for (const line of message.split(/\r?\n/)) console.log(`      ${line}`);
  process.exit(1);
}
