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

test("the generated declaration includes every auth endpoint", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  for (const path of [
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/refresh",
    "/api/v1/auth/logout",
    "/api/v1/auth/verify-email",
    "/api/v1/auth/forgot-password",
    "/api/v1/auth/reset-password",
    "/api/v1/auth/change-password",
    "/api/v1/auth/me",
  ]) {
    assert.match(schema, new RegExp(`"${path}"`));
  }

  assert.match(schema, /LoginResponse: \{/);
  assert.match(schema, /RegisterRequest: \{/);
  assert.match(schema, /office_code: string/);
});

test("the generated declaration includes member management endpoints", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  for (const path of [
    "/api/v1/users",
    "/api/v1/users/{user_id}/role",
    "/api/v1/users/{user_id}/status",
    "/api/v1/invitations",
    "/api/v1/invitations/accept",
    "/api/v1/offices",
    "/api/v1/offices/quota",
    "/api/v1/offices/{office_id}",
    "/api/v1/company",
    "/api/v1/company/categories",
    "/api/v1/company/categories/{category_id}",
  ]) {
    assert.match(schema, new RegExp(`"${path}"`));
  }

  assert.match(schema, /PaginatedResponse_UserSummary_: \{/);
  assert.match(schema, /InvitationCreateRequest: \{/);
  assert.match(schema, /OfficeSummary: \{/);
  assert.match(schema, /CompanyResponse: \{/);
  assert.match(schema, /AssetCategoryResponse: \{/);
});

test("the generated declaration includes notification endpoints", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  for (const path of [
    "/api/v1/notifications",
    "/api/v1/notifications/unread-count",
    "/api/v1/notifications/read-all",
    "/api/v1/notifications/{notification_id}/read",
  ]) {
    assert.match(schema, new RegExp(`"${path}"`));
  }

  assert.match(schema, /NotificationResponse: \{/);
  assert.match(schema, /PaginatedResponse_NotificationResponse_: \{/);
  assert.match(schema, /UnreadCountResponse: \{/);
  assert.match(schema, /MarkAllReadResponse: \{/);
});

test("notifications helpers forward filters and use the authenticated transport", async () => {
  const calls: Array<{
    method: string;
    path: string;
    body?: unknown;
    options?: { query?: Record<string, unknown> };
  }> = [];
  const notification = {
    id: "notification-1",
    type: "borrowing_request",
    title: "Permintaan pinjam",
    body: "Kantor Bali mengajukan peminjaman.",
    reference_type: "borrowing_request",
    reference_id: "borrowing-1",
    is_read: false,
    read_at: null,
    created_at: "2026-12-15T00:00:00Z",
  };
  const http = {
    async get<T>(path: string, options?: { query?: Record<string, unknown> }): Promise<T> {
      calls.push({ method: "GET", path, options });
      if (path.endsWith("/unread-count")) return { unread_count: 2 } as T;
      return { items: [notification], total: 1, limit: 20, offset: 0 } as T;
    },
    async post<T>(
      path: string,
      body?: unknown,
      options?: { query?: Record<string, unknown> },
    ): Promise<T> {
      calls.push({ method: "POST", path, body, options });
      return { updated: 2 } as T;
    },
    async patch<T>(
      path: string,
      body?: unknown,
      options?: { query?: Record<string, unknown> },
    ): Promise<T> {
      calls.push({ method: "PATCH", path, body, options });
      return { ...notification, is_read: true, read_at: "2026-12-15T01:00:00Z" } as T;
    },
    async delete<T>(
      path: string,
      options?: { query?: Record<string, unknown> },
    ): Promise<T> {
      calls.push({ method: "DELETE", path, options });
      return { ...notification } as T;
    },
  };

  const api = createApiClient(http);
  await api.notifications.list({ is_read: false, limit: 10 });
  await api.notifications.unreadCount();
  await api.notifications.markRead("notification-1");
  await api.notifications.readAll();

  assert.deepEqual(calls, [
    {
      method: "GET",
      path: "/notifications",
      options: { query: { limit: 10, is_read: false } },
    },
    { method: "GET", path: "/notifications/unread-count", options: undefined },
    {
      method: "PATCH",
      path: "/notifications/notification-1/read",
      body: undefined,
      options: undefined,
    },
    {
      method: "POST",
      path: "/notifications/read-all",
      body: undefined,
      options: undefined,
    },
  ]);
});

test("auth.login() posts credentials to the public endpoint", async () => {
  const calls: Array<{ path: string; body: unknown; options?: unknown }> = [];
  const http = {
    async get<T>(): Promise<T> {
      throw new Error("unexpected GET");
    },
    async post<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ path, body, options });
      return {
        access_token: "access",
        refresh_token: "refresh",
        token_type: "bearer",
        expires_in: 900,
        user: {
          id: "user-1",
          name: "Owner",
          email: "owner@example.com",
          role: "company_owner",
          company_id: "company-1",
          office_id: null,
          is_email_verified: true,
        },
      } as T;
    },
    async patch<T>(): Promise<T> {
      throw new Error("unexpected PATCH");
    },
    async delete<T>(): Promise<T> {
      throw new Error("unexpected DELETE");
    },
  };

  const api = createApiClient(http);
  const result = await api.auth.login({
    email: "owner@example.com",
    password: "Rahasia123",
  });

  assert.equal(result.access_token, "access");
  assert.deepEqual(calls, [
    {
      path: "/auth/login",
      body: { email: "owner@example.com", password: "Rahasia123" },
      options: { auth: false },
    },
  ]);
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
    async post<T>(): Promise<T> {
      throw new Error("unexpected POST");
    },
    async patch<T>(): Promise<T> {
      throw new Error("unexpected PATCH");
    },
    async delete<T>(): Promise<T> {
      throw new Error("unexpected DELETE");
    },
  };

  const api = createApiClient(http);
  const health = await api.health.get();

  assert.deepEqual(calls, [{ path: "/health", options: { auth: false } }]);
  assert.equal(health.status, "ok");
  assert.deepEqual(health.components, { database: "ok", storage: "ok" });
});

test("transport errors bubble up untouched", async () => {
  const http = {
    async get<T>(): Promise<T> {
      throw new Error("NETWORK_ERROR");
    },
    async post<T>(): Promise<T> {
      throw new Error("NETWORK_ERROR");
    },
    async patch<T>(): Promise<T> {
      throw new Error("NETWORK_ERROR");
    },
    async delete<T>(): Promise<T> {
      throw new Error("NETWORK_ERROR");
    },
  };

  await assert.rejects(createApiClient(http).health.get(), /NETWORK_ERROR/);
});

test("users.list() forwards filters and members use PATCH", async () => {
  const calls: Array<{
    method: string;
    path: string;
    body?: unknown;
    options?: { auth?: boolean; query?: Record<string, unknown> };
  }> = [];
  const member = {
    id: "user-2",
    name: "Admin",
    email: "admin@example.com",
    role: "company_admin",
    company_id: "company-1",
    office_id: null,
    office_name: null,
    is_active: true,
    is_email_verified: true,
    last_login_at: null,
    created_at: "2026-12-08T00:00:00Z",
  };
  const http = {
    async get<T>(path: string, options?: { auth?: boolean; query?: Record<string, unknown> }) {
      calls.push({ method: "GET", path, options });
      return { items: [member], total: 1, limit: 20, offset: 0 } as T;
    },
    async post<T>(): Promise<T> {
      throw new Error("unexpected POST");
    },
    async patch<T>(path: string, body?: unknown, options?: { auth?: boolean }) {
      calls.push({ method: "PATCH", path, body, options });
      return member as T;
    },
    async delete<T>(): Promise<T> {
      throw new Error("unexpected DELETE");
    },
  };

  const api = createApiClient(http);
  await api.users.list({ search: "adm", is_active: true, limit: 20 });
  await api.users.updateRole("user-2", { role: "office_admin", office_id: "office-1" });
  await api.users.updateStatus("user-2", { is_active: false });

  assert.deepEqual(calls, [
    {
      method: "GET",
      path: "/users",
      options: { query: { limit: 20, search: "adm", is_active: true } },
    },
    {
      method: "PATCH",
      path: "/users/user-2/role",
      body: { role: "office_admin", office_id: "office-1" },
      options: undefined,
    },
    {
      method: "PATCH",
      path: "/users/user-2/status",
      body: { is_active: false },
      options: undefined,
    },
  ]);
});

test("invitations.accept() is public and offices.list() is authenticated", async () => {
  const calls: Array<{ method: string; path: string; options?: { auth?: boolean } }> = [];
  const http = {
    async get<T>(path: string, options?: { auth?: boolean }): Promise<T> {
      calls.push({ method: "GET", path, options });
      return [] as T;
    },
    async post<T>(path: string, _body?: unknown, options?: { auth?: boolean }): Promise<T> {
      calls.push({ method: "POST", path, options });
      return { message: "ok", user: { id: "user-3" } } as T;
    },
    async patch<T>(): Promise<T> {
      throw new Error("unexpected PATCH");
    },
    async delete<T>(): Promise<T> {
      throw new Error("unexpected DELETE");
    },
  };

  const api = createApiClient(http);
  await api.offices.list();
  await api.invitations.accept({
    token: "invite-token",
    name: "Anggota Baru",
    password: "Rahasia123",
  });

  assert.deepEqual(calls, [
    { method: "GET", path: "/offices", options: undefined },
    {
      method: "POST",
      path: "/invitations/accept",
      options: { auth: false },
    },
  ]);
});

test("office quota and management methods use the expected routes", async () => {
  const calls: Array<{
    method: string;
    path: string;
    body?: unknown;
  }> = [];
  const office = {
    id: "office-1",
    name: "Kantor Utama",
    code: "MAIN",
    address: "Jakarta",
    city: "Jakarta",
    is_primary: true,
    is_active: true,
    created_at: "2026-12-08T00:00:00Z",
    updated_at: "2026-12-08T00:00:00Z",
  };
  const quota = {
    plan_name: "Free",
    active_offices: 1,
    max_offices: 1,
    max_offices_unlimited: false,
    soft_locked: false,
  };
  const http = {
    async get<T>(path: string): Promise<T> {
      calls.push({ method: "GET", path });
      return (path.endsWith("/quota") ? quota : office) as T;
    },
    async post<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body });
      return office as T;
    },
    async patch<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ method: "PATCH", path, body });
      return office as T;
    },
    async delete<T>(path: string): Promise<T> {
      calls.push({ method: "DELETE", path });
      return office as T;
    },
  };

  const api = createApiClient(http);
  await api.offices.quota();
  await api.offices.get("office/1");
  await api.offices.create({
    name: office.name,
    code: office.code,
    address: office.address,
    city: office.city,
  });
  await api.offices.update("office/1", { name: "Kantor Pusat" });
  await api.offices.deactivate("office/1");

  assert.deepEqual(calls, [
    { method: "GET", path: "/offices/quota" },
    { method: "GET", path: "/offices/office%2F1" },
    {
      method: "POST",
      path: "/offices",
      body: {
        name: office.name,
        code: office.code,
        address: office.address,
        city: office.city,
      },
    },
    {
      method: "PATCH",
      path: "/offices/office%2F1",
      body: { name: "Kantor Pusat" },
    },
    { method: "DELETE", path: "/offices/office%2F1" },
  ]);
});

test("company profile and asset category methods use the expected routes", async () => {
  const calls: Array<{
    method: string;
    path: string;
    body?: unknown;
    options?: unknown;
  }> = [];
  const company = {
    id: "company-1",
    name: "PT AssetTrack",
    email: "owner@example.com",
    phone: "021-555-0101",
    address: "Jakarta",
    status: "active",
  };
  const category = {
    id: "category-1",
    name: "Furnitur",
    description: "Meja dan kursi",
    is_active: true,
    created_at: "2026-12-08T00:00:00Z",
    updated_at: "2026-12-08T00:00:00Z",
  };
  const http = {
    async get<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "GET", path, options });
      return (path.endsWith("/categories") ? [category] : company) as T;
    },
    async post<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body, options });
      return category as T;
    },
    async patch<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "PATCH", path, body, options });
      return (path.includes("/categories/") ? category : company) as T;
    },
    async delete<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "DELETE", path, options });
      return { ...category, is_active: false } as T;
    },
  };

  const api = createApiClient(http);
  await api.company.getProfile();
  await api.company.updateProfile({ name: company.name, address: company.address });
  await api.company.categories.list();
  await api.company.categories.create({ name: category.name });
  await api.company.categories.update("category/1", { name: category.name });
  await api.company.categories.delete("category/1");

  assert.deepEqual(
    calls.map(({ method, path, body }) => ({ method, path, body })),
    [
      { method: "GET", path: "/company", body: undefined },
      {
        method: "PATCH",
        path: "/company",
        body: { name: company.name, address: company.address },
      },
      { method: "GET", path: "/company/categories", body: undefined },
      {
        method: "POST",
        path: "/company/categories",
        body: { name: category.name },
      },
      {
        method: "PATCH",
        path: "/company/categories/category%2F1",
        body: { name: category.name },
      },
      {
        method: "DELETE",
        path: "/company/categories/category%2F1",
        body: undefined,
      },
    ],
  );
});

test("auth.changePassword() keeps the authenticated transport and returns a fresh token pair", async () => {
  const calls: Array<{ path: string; body: unknown; options?: unknown }> = [];
  const http = {
    async get<T>(): Promise<T> {
      throw new Error("unexpected GET");
    },
    async post<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ path, body, options });
      return {
        access_token: "access-2",
        refresh_token: "refresh-2",
        token_type: "bearer",
        expires_in: 900,
        user: {
          id: "user-1",
          name: "Owner",
          email: "owner@example.com",
          role: "company_owner",
          company_id: "company-1",
          office_id: null,
          is_email_verified: true,
        },
      } as T;
    },
    async patch<T>(): Promise<T> {
      throw new Error("unexpected PATCH");
    },
    async delete<T>(): Promise<T> {
      throw new Error("unexpected DELETE");
    },
  };

  const api = createApiClient(http);
  const result = await api.auth.changePassword({
    current_password: "Rahasia123",
    new_password: "KataSandiBaru456",
  });

  assert.equal(result.access_token, "access-2");
  assert.deepEqual(calls, [
    {
      path: "/auth/change-password",
      body: { current_password: "Rahasia123", new_password: "KataSandiBaru456" },
      options: undefined,
    },
  ]);
});

test("the generated declaration includes Wave 2 super-admin, assets, and depreciation endpoints", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  for (const path of [
    "/api/v1/super-admin/companies",
    "/api/v1/super-admin/companies/{company_id}",
    "/api/v1/super-admin/companies/{company_id}/status",
    "/api/v1/super-admin/companies/{company_id}/subscription",
    "/api/v1/super-admin/companies/{company_id}/simulate-billing",
    "/api/v1/super-admin/plans",
    "/api/v1/super-admin/plans/{plan_id}",
    "/api/v1/assets",
    "/api/v1/assets/by-qr/{payload}",
    "/api/v1/assets/{asset_id}",
    "/api/v1/assets/{asset_id}/activity-logs",
    "/api/v1/assets/{asset_id}/photos",
    "/api/v1/assets/{asset_id}/photos/{photo_id}",
    "/api/v1/depreciation/summary",
  ]) {
    assert.match(schema, new RegExp(`"${path}"`));
  }

  assert.match(schema, /AssetDetailResponse: \{/);
  assert.match(schema, /DepreciationSummaryResponse: \{/);
  assert.match(schema, /SuperAdminCompanyDetailResponse: \{/);
});

test("assets, depreciation, and super-admin helpers hit the expected routes", async () => {
  const calls: Array<{ method: string; path: string; body?: unknown; options?: unknown }> = [];
  const http = {
    async get<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "GET", path, options });
      return {} as T;
    },
    async post<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body, options });
      return {} as T;
    },
    async patch<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "PATCH", path, body, options });
      return {} as T;
    },
    async delete<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "DELETE", path, options });
      return {} as T;
    },
  };

  const api = createApiClient(http);
  await api.assets.list({ search: "MacBook", condition: "good", limit: 20, offset: 0 });
  await api.assets.byQr("assettrack://assets/123");
  await api.depreciation.summary({ office_id: "office-1" });
  await api.subscriptions.current();
  await api.superAdmin.listCompanies({ plan_code: "pro" });

  assert.deepEqual(
    calls.map((c) => [c.method, c.path]),
    [
      ["GET", "/assets"],
      ["GET", "/assets/by-qr/assettrack%3A%2F%2Fassets%2F123"],
      ["GET", "/depreciation/summary"],
      ["GET", "/subscriptions/current"],
      ["GET", "/super-admin/companies"],
    ],
  );
});

test("the generated declaration includes Wave 3 borrowings, dashboard, and reports endpoints", () => {
  const schema = readFileSync(new URL("../src/generated/schema.d.ts", import.meta.url), "utf8");

  for (const path of [
    "/api/v1/borrowings",
    "/api/v1/borrowings/run-lifecycle",
    "/api/v1/borrowings/{borrowing_id}",
    "/api/v1/borrowings/{borrowing_id}/approve",
    "/api/v1/borrowings/{borrowing_id}/reject",
    "/api/v1/borrowings/{borrowing_id}/cancel",
    "/api/v1/borrowings/{borrowing_id}/mark-ready",
    "/api/v1/borrowings/{borrowing_id}/confirm-receive",
    "/api/v1/borrowings/{borrowing_id}/request-extension",
    "/api/v1/borrowings/{borrowing_id}/approve-extension",
    "/api/v1/borrowings/{borrowing_id}/request-return",
    "/api/v1/borrowings/{borrowing_id}/confirm-return",
    "/api/v1/dashboard/office",
    "/api/v1/dashboard/company",
    "/api/v1/reports/{report_type}",
  ]) {
    assert.match(schema, new RegExp(`"${path}"`));
  }

  assert.match(schema, /BorrowingDetailResponse: \{/);
  assert.match(schema, /OfficeDashboardResponse: \{/);
  assert.match(schema, /CompanyDashboardResponse: \{/);
  assert.match(schema, /ReportPreviewResponse: \{/);
});

test("borrowings, dashboard, and reports helpers hit the expected routes", async () => {
  const calls: Array<{ method: string; path: string; body?: unknown; options?: unknown }> = [];
  const http = {
    async get<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "GET", path, options });
      return {} as T;
    },
    async post<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body, options });
      return {} as T;
    },
    async patch<T>(path: string, body?: unknown, options?: unknown): Promise<T> {
      calls.push({ method: "PATCH", path, body, options });
      return {} as T;
    },
    async delete<T>(path: string, options?: unknown): Promise<T> {
      calls.push({ method: "DELETE", path, options });
      return {} as T;
    },
  };

  const api = createApiClient(http);
  await api.borrowings.list({ direction: "incoming", limit: 20, offset: 0 });
  await api.borrowings.approve("req-1", { notes: "OK" });
  await api.borrowings.confirmReturn("req-1", {
    items: [{ borrowing_item_id: "item-1", condition: "good" }],
  });
  await api.dashboard.office({ office_id: "office-1" });
  await api.dashboard.company();
  await api.reports.preview("depreciation", { office_id: "office-1" });

  assert.deepEqual(
    calls.map((c) => [c.method, c.path]),
    [
      ["GET", "/borrowings"],
      ["POST", "/borrowings/req-1/approve"],
      ["POST", "/borrowings/req-1/confirm-return"],
      ["GET", "/dashboard/office"],
      ["GET", "/dashboard/company"],
      ["GET", "/reports/depreciation"],
    ],
  );
});
