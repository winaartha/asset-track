/**
 * Public entrypoint for the generated AssetTrack API client.
 *
 * `src/generated/schema.d.ts` is produced by `npm run generate:api-client`
 * (task 3.3) from the FastAPI `/openapi.json` schema. This module re-exports
 * the generated DTOs and wraps them in a tiny, dependency-free endpoint client
 * so screens never hand-write response shapes.
 *
 * Usage from `apps/mobile`:
 *
 *   import { createApiClient } from "@asset-track/api-client";
 *   import { apiClient } from "@/lib/api-client";
 *
 *   const api = createApiClient(apiClient);
 *   const health = await api.health.get();
 *   await api.auth.login({ email, password });
 */

import type { components, operations, paths } from "./generated/schema";

export type { components, operations, paths };

/** Version prefix owned by the backend router and `apps/mobile`'s HTTP client. */
export const API_V1_PREFIX = "/api/v1" as const;

/**
 * Generated paths with the `/api/v1` prefix stripped.
 *
 * `apps/mobile`'s `HttpClient` already prepends the prefix, so its call sites
 * use these relative paths (`/health`, `/auth/login`, ...).
 */
export type ApiRoutes = {
  [Path in keyof paths as Path extends `${typeof API_V1_PREFIX}${infer Route}`
    ? Route
    : never]: paths[Path];
};

/** Relative endpoint paths, checked against the generated schema at compile time. */
export const API_ROUTES = {
  health: "/health",
  auth: {
    register: "/auth/register",
    login: "/auth/login",
    refresh: "/auth/refresh",
    logout: "/auth/logout",
    verifyEmail: "/auth/verify-email",
    forgotPassword: "/auth/forgot-password",
    resetPassword: "/auth/reset-password",
    changePassword: "/auth/change-password",
    me: "/auth/me",
  },
  users: "/users",
  invitations: {
    create: "/invitations",
    accept: "/invitations/accept",
  },
  offices: "/offices",
  notifications: {
    list: "/notifications",
    unreadCount: "/notifications/unread-count",
    readAll: "/notifications/read-all",
  },
  officeQuota: "/offices/quota",
  company: {
    profile: "/company",
    categories: "/company/categories",
  },
  subscriptions: {
    plans: "/subscriptions/plans",
    current: "/subscriptions/current",
    checkout: "/subscriptions/checkout",
    simulateCallback: "/subscriptions/simulate-callback",
    downgrade: "/subscriptions/downgrade",
    cancel: "/subscriptions/cancel",
    invoices: "/subscriptions/invoices",
  },
  superAdmin: {
    companies: "/super-admin/companies",
    plans: "/super-admin/plans",
  },
  assets: "/assets",
  depreciation: {
    summary: "/depreciation/summary",
  },
  borrowings: {
    list: "/borrowings",
    runLifecycle: "/borrowings/run-lifecycle",
  },
  dashboard: {
    office: "/dashboard/office",
    company: "/dashboard/company",
  },
  reports: "/reports",
} as const satisfies {
  health: keyof ApiRoutes;
  auth: Record<string, keyof ApiRoutes>;
  users: keyof ApiRoutes;
  invitations: Record<string, keyof ApiRoutes>;
  offices: keyof ApiRoutes;
  notifications: Record<string, keyof ApiRoutes>;
  officeQuota: keyof ApiRoutes;
  company: Record<string, keyof ApiRoutes>;
  subscriptions: Record<string, keyof ApiRoutes>;
  superAdmin: Record<string, keyof ApiRoutes>;
  assets: keyof ApiRoutes;
  depreciation: Record<string, keyof ApiRoutes>;
  borrowings: Record<string, keyof ApiRoutes>;
  dashboard: Record<string, keyof ApiRoutes>;
  reports: string;
};

type AuthRoutes = (typeof API_ROUTES)["auth"];
type InvitationRoutes = (typeof API_ROUTES)["invitations"];
type NotificationRoutes = (typeof API_ROUTES)["notifications"];
type CompanyRoutes = (typeof API_ROUTES)["company"];
type SubscriptionRoutes = (typeof API_ROUTES)["subscriptions"];
type SuperAdminRoutes = (typeof API_ROUTES)["superAdmin"];
type DepreciationRoutes = (typeof API_ROUTES)["depreciation"];
type BorrowingRoutes = (typeof API_ROUTES)["borrowings"];
type DashboardRoutes = (typeof API_ROUTES)["dashboard"];
export type ApiRoute =
  | (typeof API_ROUTES)["health"]
  | (typeof API_ROUTES)["users"]
  | (typeof API_ROUTES)["offices"]
  | (typeof API_ROUTES)["assets"]
  | AuthRoutes[keyof AuthRoutes]
  | InvitationRoutes[keyof InvitationRoutes]
  | NotificationRoutes[keyof NotificationRoutes]
  | (typeof API_ROUTES)["officeQuota"]
  | CompanyRoutes[keyof CompanyRoutes]
  | SubscriptionRoutes[keyof SubscriptionRoutes]
  | SuperAdminRoutes[keyof SuperAdminRoutes]
  | DepreciationRoutes[keyof DepreciationRoutes]
  | BorrowingRoutes[keyof BorrowingRoutes]
  | DashboardRoutes[keyof DashboardRoutes];

export type HealthResponse = components["schemas"]["HealthResponse"];
export type HealthComponents = components["schemas"]["HealthComponents"];
export type HealthStatus = HealthResponse["status"];

export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type RegisterResponse = components["schemas"]["RegisterResponse"];
export type LoginRequest = components["schemas"]["LoginRequest"];
export type LoginResponse = components["schemas"]["LoginResponse"];
export type RefreshTokenRequest = components["schemas"]["RefreshTokenRequest"];
export type TokenPair = components["schemas"]["TokenPair"];
export type LogoutRequest = components["schemas"]["LogoutRequest"];
export type VerifyEmailRequest = components["schemas"]["VerifyEmailRequest"];
export type ForgotPasswordRequest = components["schemas"]["ForgotPasswordRequest"];
export type ResetPasswordRequest = components["schemas"]["ResetPasswordRequest"];
export type ChangePasswordRequest = components["schemas"]["ChangePasswordRequest"];
export type MessageResponse = components["schemas"]["MessageResponse"];
export type UserProfile = components["schemas"]["UserProfile"];
export type UserRole = components["schemas"]["UserRole"];
export type MeResponse = components["schemas"]["MeResponse"];
export type UserSummary = components["schemas"]["UserSummary"];
export type PaginatedUserSummary = components["schemas"]["PaginatedResponse_UserSummary_"];
export type UserRoleUpdateRequest = components["schemas"]["UserRoleUpdateRequest"];
export type UserStatusUpdateRequest = components["schemas"]["UserStatusUpdateRequest"];
export type InvitationCreateRequest = components["schemas"]["InvitationCreateRequest"];
export type InvitationCreateResponse = components["schemas"]["InvitationCreateResponse"];
export type InvitationAcceptRequest = components["schemas"]["InvitationAcceptRequest"];
export type InvitationAcceptResponse = components["schemas"]["InvitationAcceptResponse"];
export type OfficeSummary = components["schemas"]["OfficeSummary"];
export type NotificationResponse = components["schemas"]["NotificationResponse"];
export type PaginatedNotificationResponse =
  components["schemas"]["PaginatedResponse_NotificationResponse_"];
export type UnreadCountResponse = components["schemas"]["UnreadCountResponse"];
export type MarkAllReadResponse = components["schemas"]["MarkAllReadResponse"];

/** Filters accepted by `GET /notifications` (task 2.2). */
export type NotificationListQuery = {
  limit?: number;
  offset?: number;
  is_read?: boolean;
};
export type OfficeCreateRequest = components["schemas"]["OfficeCreateRequest"];
export type OfficeQuotaResponse = components["schemas"]["OfficeQuotaResponse"];
export type OfficeResponse = components["schemas"]["OfficeResponse"];
export type OfficeUpdateRequest = components["schemas"]["OfficeUpdateRequest"];
export type CompanyResponse = components["schemas"]["CompanyResponse"];
export type CompanyUpdateRequest = components["schemas"]["CompanyUpdateRequest"];
export type AssetCategoryResponse = components["schemas"]["AssetCategoryResponse"];
export type AssetCategoryCreateRequest = components["schemas"]["AssetCategoryCreateRequest"];
export type AssetCategoryUpdateRequest = components["schemas"]["AssetCategoryUpdateRequest"];
export type PlanResponse = components["schemas"]["PlanResponse"];
export type PlanSummary = components["schemas"]["PlanSummary"];
export type QuotaUsageResponse = components["schemas"]["QuotaUsageResponse"];
export type SubscriptionStateResponse = components["schemas"]["SubscriptionStateResponse"];
export type CheckoutRequest = components["schemas"]["CheckoutRequest"];
export type CheckoutResponse = components["schemas"]["CheckoutResponse"];
export type CheckoutSessionResponse = components["schemas"]["CheckoutSessionResponse"];
export type SimulateCallbackRequest = components["schemas"]["SimulateCallbackRequest"];
export type SimulateCallbackResponse = components["schemas"]["SimulateCallbackResponse"];
export type SyncPaymentResponse = components["schemas"]["SyncPaymentResponse"];
export type DowngradeRequest = components["schemas"]["DowngradeRequest"];
export type InvoiceResponse = components["schemas"]["InvoiceResponse"];
export type InvoiceListResponse = components["schemas"]["InvoiceListResponse"];
export type SuperAdminCompanySummary = components["schemas"]["SuperAdminCompanySummary"];
export type PaginatedSuperAdminCompanySummary =
  components["schemas"]["PaginatedResponse_SuperAdminCompanySummary_"];
export type SuperAdminCompanyDetailResponse =
  components["schemas"]["SuperAdminCompanyDetailResponse"];
export type SuperAdminCompanyStatusRequest =
  components["schemas"]["SuperAdminCompanyStatusRequest"];
export type SuperAdminSubscriptionOverrideRequest =
  components["schemas"]["SuperAdminSubscriptionOverrideRequest"];
export type SuperAdminBillingSimulationRequest =
  components["schemas"]["SuperAdminBillingSimulationRequest"];
export type SuperAdminPlanUpdateRequest = components["schemas"]["SuperAdminPlanUpdateRequest"];
export type AssetCondition = components["schemas"]["AssetCondition"];
export type AssetOperationalStatus = components["schemas"]["AssetOperationalStatus"];
export type AssetDepreciationResponse = components["schemas"]["AssetDepreciationResponse"];
export type AssetPhotoResponse = components["schemas"]["AssetPhotoResponse"];
export type AssetActivityLogResponse = components["schemas"]["AssetActivityLogResponse"];
export type AssetSummaryResponse = components["schemas"]["AssetSummaryResponse"];
export type PaginatedAssetSummary = components["schemas"]["PaginatedResponse_AssetSummaryResponse_"];
export type PaginatedAssetActivityLog =
  components["schemas"]["PaginatedResponse_AssetActivityLogResponse_"];
export type AssetDetailResponse = components["schemas"]["AssetDetailResponse"];
export type AssetCreateRequest = components["schemas"]["AssetCreateRequest"];
export type AssetUpdateRequest = components["schemas"]["AssetUpdateRequest"];
export type OfficeDepreciationSummary = components["schemas"]["OfficeDepreciationSummary"];
export type AssetDepreciationItem = components["schemas"]["AssetDepreciationItem"];
export type DepreciationSummaryResponse = components["schemas"]["DepreciationSummaryResponse"];
export type BorrowingRequestStatus = components["schemas"]["BorrowingRequestStatus"];
export type BorrowingItemStatus = components["schemas"]["BorrowingItemStatus"];
export type BorrowingReturnCondition = components["schemas"]["BorrowingReturnCondition"];
export type BorrowingExtensionStatus = components["schemas"]["BorrowingExtensionStatus"];
export type BorrowingItemResponse = components["schemas"]["BorrowingItemResponse"];
export type BorrowingExtensionResponse = components["schemas"]["BorrowingExtensionResponse"];
export type BorrowingSummaryResponse = components["schemas"]["BorrowingSummaryResponse"];
export type PaginatedBorrowingSummary =
  components["schemas"]["PaginatedResponse_BorrowingSummaryResponse_"];
export type BorrowingDetailResponse = components["schemas"]["BorrowingDetailResponse"];
export type BorrowingCreateRequest = components["schemas"]["BorrowingCreateRequest"];
export type BorrowingApproveRequest = components["schemas"]["BorrowingApproveRequest"];
export type BorrowingReasonRequest = components["schemas"]["BorrowingReasonRequest"];
export type BorrowingHandoverRequest = components["schemas"]["BorrowingHandoverRequest"];
export type BorrowingReceiveRequest = components["schemas"]["BorrowingReceiveRequest"];
export type BorrowingExtensionCreateRequest =
  components["schemas"]["BorrowingExtensionCreateRequest"];
export type BorrowingExtensionDecisionRequest =
  components["schemas"]["BorrowingExtensionDecisionRequest"];
export type BorrowingReturnRequest = components["schemas"]["BorrowingReturnRequest"];
export type BorrowingReturnInspectionItem = components["schemas"]["BorrowingReturnInspectionItem"];
export type BorrowingReturnConfirmRequest = components["schemas"]["BorrowingReturnConfirmRequest"];
export type BorrowingLifecycleJobResponse = components["schemas"]["BorrowingLifecycleJobResponse"];
export type DashboardCountBucket = components["schemas"]["DashboardCountBucket"];
export type OfficeDashboardResponse = components["schemas"]["OfficeDashboardResponse"];
export type CompanyOfficeAssetBreakdown = components["schemas"]["CompanyOfficeAssetBreakdown"];
export type DashboardQuotaSummary = components["schemas"]["DashboardQuotaSummary"];
export type CompanyDashboardResponse = components["schemas"]["CompanyDashboardResponse"];
export type ReportType = components["schemas"]["ReportType"];
export type ReportFormat = components["schemas"]["ReportFormat"];
export type ReportColumn = components["schemas"]["ReportColumn"];
export type ReportSummaryMetric = components["schemas"]["ReportSummaryMetric"];
export type ReportPreviewResponse = components["schemas"]["ReportPreviewResponse"];

export type PaginationQuery = {
  limit?: number;
  offset?: number;
};

export type BorrowingListQuery = PaginationQuery & {
  direction?: "incoming" | "outgoing" | "all";
  status?: BorrowingRequestStatus;
  office_id?: string;
  q?: string;
};

export type OfficeDashboardQuery = {
  office_id?: string;
};

export type ReportQuery = PaginationQuery & {
  format?: ReportFormat;
  office_id?: string;
  category_id?: string;
  condition?: AssetCondition;
  operational_status?: AssetOperationalStatus;
  borrowing_status?: BorrowingRequestStatus;
  return_condition?: BorrowingReturnCondition;
  date_from?: string;
  date_to?: string;
  as_of_date?: string;
};

export type SuperAdminCompanyListQuery = PaginationQuery & {
  search?: string;
  status?: "active" | "suspended";
  plan_code?: string;
};

export type AssetListQuery = PaginationQuery & {
  search?: string;
  home_office_id?: string;
  current_office_id?: string;
  category_id?: string;
  condition?: AssetCondition;
  operational_status?: AssetOperationalStatus;
  include_archived?: boolean;
};

export type DepreciationSummaryQuery = {
  office_id?: string;
  as_of_date?: string;
};

/** Filters accepted by `GET /users` (task 2.3). */
export type UserListQuery = {
  limit?: number;
  offset?: number;
  role?: UserRole;
  office_id?: string;
  is_active?: boolean;
  search?: string;
};

/** Per-call overrides (public endpoint, cancellation, query string). */
export type ApiRequestOptions = {
  /** Set `false` for public endpoints (login, register, health). */
  auth?: boolean;
  signal?: AbortSignal;
  /** Query parameters serialised by the transport (`limit`, `search`, ...). */
  query?: Record<string, string | number | boolean | null | undefined>;
};

/**
 * Minimal HTTP surface this client needs. `apps/mobile`'s `HttpClient`
 * (bearer token, refresh-on-401, `ApiError`) satisfies it as-is.
 */
export type ApiTransport = {
  get<T>(path: string, options?: ApiRequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: ApiRequestOptions): Promise<T>;
  delete<T>(path: string, options?: ApiRequestOptions): Promise<T>;
};

export type ApiClient = {
  health: {
    /** `GET /api/v1/health` — public readiness probe. */
    get(options?: ApiRequestOptions): Promise<HealthResponse>;
  };
  auth: {
    /** `POST /api/v1/auth/register` — bootstrap company + owner. */
    register(body: RegisterRequest, options?: ApiRequestOptions): Promise<RegisterResponse>;
    /** `POST /api/v1/auth/login` — issue an access/refresh token pair. */
    login(body: LoginRequest, options?: ApiRequestOptions): Promise<LoginResponse>;
    /** `POST /api/v1/auth/refresh` — rotate a one-shot refresh token. */
    refresh(body: RefreshTokenRequest, options?: ApiRequestOptions): Promise<TokenPair>;
    /** `POST /api/v1/auth/logout` — revoke the refresh token family. */
    logout(body: LogoutRequest, options?: ApiRequestOptions): Promise<void>;
    /** `POST /api/v1/auth/verify-email` — consume the verification token. */
    verifyEmail(
      body: VerifyEmailRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `POST /api/v1/auth/forgot-password` — request a reset link. */
    forgotPassword(
      body: ForgotPasswordRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `POST /api/v1/auth/reset-password` — set a new password with the token. */
    resetPassword(
      body: ResetPasswordRequest,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
    /** `POST /api/v1/auth/change-password` — rotate the current user's password. */
    changePassword(
      body: ChangePasswordRequest,
      options?: ApiRequestOptions,
    ): Promise<LoginResponse>;
    /** `GET /api/v1/auth/me` — current user plus company/office metadata. */
    me(options?: ApiRequestOptions): Promise<MeResponse>;
  };
  users: {
    /** `GET /api/v1/users` — company/office members with pagination + filters. */
    list(query?: UserListQuery, options?: ApiRequestOptions): Promise<PaginatedUserSummary>;
    /** `PATCH /api/v1/users/{id}/role` — change role and office scope. */
    updateRole(
      userId: string,
      body: UserRoleUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<UserSummary>;
    /** `PATCH /api/v1/users/{id}/status` — activate/deactivate a member. */
    updateStatus(
      userId: string,
      body: UserStatusUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<UserSummary>;
  };
  invitations: {
    /** `POST /api/v1/invitations` — email a one-shot invitation token. */
    create(
      body: InvitationCreateRequest,
      options?: ApiRequestOptions,
    ): Promise<InvitationCreateResponse>;
    /** `POST /api/v1/invitations/accept` — public activation of an invited account. */
    accept(
      body: InvitationAcceptRequest,
      options?: ApiRequestOptions,
    ): Promise<InvitationAcceptResponse>;
  };
  offices: {
    /** `GET /api/v1/offices` — offices visible to the actor (invite picker). */
    list(options?: ApiRequestOptions): Promise<OfficeSummary[]>;
    /** `GET /api/v1/offices/quota` — company plan limit and current active usage. */
    quota(options?: ApiRequestOptions): Promise<OfficeQuotaResponse>;
    /** `GET /api/v1/offices/{id}` — full office details in the actor's scope. */
    get(officeId: string, options?: ApiRequestOptions): Promise<OfficeResponse>;
    /** `POST /api/v1/offices` — add a branch office. */
    create(body: OfficeCreateRequest, options?: ApiRequestOptions): Promise<OfficeResponse>;
    /** `PATCH /api/v1/offices/{id}` — update permitted office fields. */
    update(
      officeId: string,
      body: OfficeUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<OfficeResponse>;
    /** `DELETE /api/v1/offices/{id}` — soft-deactivate a branch office. */
    deactivate(officeId: string, options?: ApiRequestOptions): Promise<OfficeResponse>;
  };
  notifications: {
    /** `GET /api/v1/notifications` - the current user's inbox (newest first). */
    list(
      query?: NotificationListQuery,
      options?: ApiRequestOptions,
    ): Promise<PaginatedNotificationResponse>;
    /** `GET /api/v1/notifications/unread-count` - unread badge counter. */
    unreadCount(options?: ApiRequestOptions): Promise<UnreadCountResponse>;
    /** `PATCH /api/v1/notifications/{id}/read` - mark one notification as read. */
    markRead(notificationId: string, options?: ApiRequestOptions): Promise<NotificationResponse>;
    /** `POST /api/v1/notifications/read-all` - clear every unread notification. */
    readAll(options?: ApiRequestOptions): Promise<MarkAllReadResponse>;
  };
  company: {
    /** `GET /api/v1/company` — authenticated company profile. */
    getProfile(options?: ApiRequestOptions): Promise<CompanyResponse>;
    /** `PATCH /api/v1/company` — update company profile. */
    updateProfile(
      body: CompanyUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<CompanyResponse>;
    categories: {
      /** `GET /api/v1/company/categories` — categories for the current company. */
      list(options?: ApiRequestOptions): Promise<AssetCategoryResponse[]>;
      /** `POST /api/v1/company/categories` — add a company asset category. */
      create(
        body: AssetCategoryCreateRequest,
        options?: ApiRequestOptions,
      ): Promise<AssetCategoryResponse>;
      /** `PATCH /api/v1/company/categories/{id}` — edit or reactivate a category. */
      update(
        categoryId: string,
        body: AssetCategoryUpdateRequest,
        options?: ApiRequestOptions,
      ): Promise<AssetCategoryResponse>;
      /** `DELETE /api/v1/company/categories/{id}` — soft-deactivate a category. */
      delete(
        categoryId: string,
        options?: ApiRequestOptions,
      ): Promise<AssetCategoryResponse>;
    };
  };
  subscriptions: {
    /** `GET /api/v1/subscriptions/plans` — available plans. */
    listPlans(options?: ApiRequestOptions): Promise<PlanResponse[]>;
    /** `GET /api/v1/subscriptions/current` — active subscription and quota meter. */
    current(options?: ApiRequestOptions): Promise<SubscriptionStateResponse>;
    /** `POST /api/v1/subscriptions/checkout` — start an upgrade checkout. */
    checkout(body: CheckoutRequest, options?: ApiRequestOptions): Promise<CheckoutResponse>;
    /** `POST /api/v1/subscriptions/simulate-callback` — simulate billing callback. */
    simulateCallback(
      body: SimulateCallbackRequest,
      options?: ApiRequestOptions,
    ): Promise<SimulateCallbackResponse>;
    /** `POST /api/v1/subscriptions/invoices/{invoice_id}/sync-payment` — sync Midtrans transaction status. */
    syncPayment(
      invoiceId: string,
      options?: ApiRequestOptions,
    ): Promise<SyncPaymentResponse>;
    /** `POST /api/v1/subscriptions/downgrade` — schedule end-of-period downgrade. */
    downgrade(
      body: DowngradeRequest,
      options?: ApiRequestOptions,
    ): Promise<SubscriptionStateResponse>;
    /** `POST /api/v1/subscriptions/cancel` — cancel auto-renewal. */
    cancel(options?: ApiRequestOptions): Promise<SubscriptionStateResponse>;
    /** `GET /api/v1/subscriptions/invoices` — paginated billing history. */
    listInvoices(query?: PaginationQuery, options?: ApiRequestOptions): Promise<InvoiceListResponse>;
  };
  superAdmin: {
    /** `GET /api/v1/super-admin/companies` — paginated tenant companies. */
    listCompanies(
      query?: SuperAdminCompanyListQuery,
      options?: ApiRequestOptions,
    ): Promise<PaginatedSuperAdminCompanySummary>;
    /** `GET /api/v1/super-admin/companies/{id}` — tenant subscription detail. */
    getCompany(
      companyId: string,
      options?: ApiRequestOptions,
    ): Promise<SuperAdminCompanyDetailResponse>;
    /** `PATCH /api/v1/super-admin/companies/{id}/status` — activate/suspend tenant. */
    updateCompanyStatus(
      companyId: string,
      body: SuperAdminCompanyStatusRequest,
      options?: ApiRequestOptions,
    ): Promise<SuperAdminCompanySummary>;
    /** `PATCH /api/v1/super-admin/companies/{id}/subscription` — override plan/status. */
    overrideSubscription(
      companyId: string,
      body: SuperAdminSubscriptionOverrideRequest,
      options?: ApiRequestOptions,
    ): Promise<SuperAdminCompanyDetailResponse>;
    /** `POST /api/v1/super-admin/companies/{id}/simulate-billing` — test time accelerator. */
    simulateBilling(
      companyId: string,
      body: SuperAdminBillingSimulationRequest,
      options?: ApiRequestOptions,
    ): Promise<SuperAdminCompanyDetailResponse>;
    /** `GET /api/v1/super-admin/plans` — all subscription plans. */
    listPlans(options?: ApiRequestOptions): Promise<PlanResponse[]>;
    /** `PATCH /api/v1/super-admin/plans/{id}` — edit plan limits/features. */
    updatePlan(
      planId: string,
      body: SuperAdminPlanUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<PlanResponse>;
  };
  assets: {
    /** `GET /api/v1/assets` — paginated & filtered asset registry. */
    list(query?: AssetListQuery, options?: ApiRequestOptions): Promise<PaginatedAssetSummary>;
    /** `GET /api/v1/assets/by-qr/{payload}` — tenant-isolated QR lookup. */
    byQr(payload: string, options?: ApiRequestOptions): Promise<AssetDetailResponse>;
    /** `POST /api/v1/assets` — register a new fixed asset. */
    create(body: AssetCreateRequest, options?: ApiRequestOptions): Promise<AssetDetailResponse>;
    /** `GET /api/v1/assets/{id}` — full asset detail + photos + depreciation. */
    get(assetId: string, options?: ApiRequestOptions): Promise<AssetDetailResponse>;
    /** `PATCH /api/v1/assets/{id}` — update asset attributes, condition, or status. */
    update(
      assetId: string,
      body: AssetUpdateRequest,
      options?: ApiRequestOptions,
    ): Promise<AssetDetailResponse>;
    /** `DELETE /api/v1/assets/{id}` — soft-archive an asset. */
    archive(assetId: string, options?: ApiRequestOptions): Promise<AssetDetailResponse>;
    /** `GET /api/v1/assets/{id}/activity-logs` — append-only activity log. */
    listActivityLogs(
      assetId: string,
      query?: PaginationQuery,
      options?: ApiRequestOptions,
    ): Promise<PaginatedAssetActivityLog>;
    /** `POST /api/v1/assets/{id}/photos` — upload multipart image file. */
    uploadPhoto(
      assetId: string,
      formData: FormData,
      options?: ApiRequestOptions,
    ): Promise<AssetPhotoResponse>;
    /** `DELETE /api/v1/assets/{id}/photos/{photo_id}` — remove an asset photo. */
    deletePhoto(
      assetId: string,
      photoId: string,
      options?: ApiRequestOptions,
    ): Promise<MessageResponse>;
  };
  depreciation: {
    /** `GET /api/v1/depreciation/summary` — company/office depreciation overview. */
    summary(
      query?: DepreciationSummaryQuery,
      options?: ApiRequestOptions,
    ): Promise<DepreciationSummaryResponse>;
  };
  borrowings: {
    /** `GET /api/v1/borrowings` — paginated incoming/outgoing borrowing requests. */
    list(
      query?: BorrowingListQuery,
      options?: ApiRequestOptions,
    ): Promise<PaginatedBorrowingSummary>;
    /** `POST /api/v1/borrowings` — submit multi-asset inter-office borrowing request. */
    create(body: BorrowingCreateRequest, options?: ApiRequestOptions): Promise<BorrowingDetailResponse>;
    /** `GET /api/v1/borrowings/{id}` — full borrowing detail with items & extensions. */
    get(borrowingId: string, options?: ApiRequestOptions): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/approve` — atomic approval + competitor auto-reject. */
    approve(
      borrowingId: string,
      body?: BorrowingApproveRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/reject` — reject a pending request. */
    reject(
      borrowingId: string,
      body: BorrowingReasonRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/cancel` — cancel before handover. */
    cancel(
      borrowingId: string,
      body: BorrowingReasonRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/mark-ready` — mark approved assets ready for handover. */
    markReady(
      borrowingId: string,
      body?: BorrowingHandoverRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/confirm-receive` — confirm receipt at borrower office. */
    confirmReceive(
      borrowingId: string,
      body?: BorrowingReceiveRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/request-extension` — request return due-date extension. */
    requestExtension(
      borrowingId: string,
      body: BorrowingExtensionCreateRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/approve-extension` — approve/reject due-date extension. */
    approveExtension(
      borrowingId: string,
      body: BorrowingExtensionDecisionRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/request-return` — initiate full or partial return. */
    requestReturn(
      borrowingId: string,
      body: BorrowingReturnRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/{id}/confirm-return` — inspect returned items (good/damaged/lost). */
    confirmReturn(
      borrowingId: string,
      body: BorrowingReturnConfirmRequest,
      options?: ApiRequestOptions,
    ): Promise<BorrowingDetailResponse>;
    /** `POST /api/v1/borrowings/run-lifecycle` — trigger expired/overdue evaluation. */
    runLifecycle(
      query?: { as_of_date?: string },
      options?: ApiRequestOptions,
    ): Promise<BorrowingLifecycleJobResponse>;
  };
  dashboard: {
    /** `GET /api/v1/dashboard/office` — single-office metrics and recent activities. */
    office(
      query?: OfficeDashboardQuery,
      options?: ApiRequestOptions,
    ): Promise<OfficeDashboardResponse>;
    /** `GET /api/v1/dashboard/company` — cross-office metrics, book value, and quota. */
    company(options?: ApiRequestOptions): Promise<CompanyDashboardResponse>;
  };
  reports: {
    /** `GET /api/v1/reports/{report_type}` — paginated JSON report preview. */
    preview(
      reportType: ReportType,
      query?: Omit<ReportQuery, "format">,
      options?: ApiRequestOptions,
    ): Promise<ReportPreviewResponse>;
  };
};

export function createApiClient(http: ApiTransport): ApiClient {
  return {
    health: {
      get: (options) => http.get<HealthResponse>(API_ROUTES.health, { ...options, auth: false }),
    },
    auth: {
      register: (body, options) =>
        http.post<RegisterResponse>(API_ROUTES.auth.register, body, { ...options, auth: false }),
      login: (body, options) =>
        http.post<LoginResponse>(API_ROUTES.auth.login, body, { ...options, auth: false }),
      refresh: (body, options) =>
        http.post<TokenPair>(API_ROUTES.auth.refresh, body, { ...options, auth: false }),
      logout: (body, options) =>
        http.post<void>(API_ROUTES.auth.logout, body, { ...options, auth: false }),
      verifyEmail: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.verifyEmail, body, { ...options, auth: false }),
      forgotPassword: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.forgotPassword, body, {
          ...options,
          auth: false,
        }),
      resetPassword: (body, options) =>
        http.post<MessageResponse>(API_ROUTES.auth.resetPassword, body, {
          ...options,
          auth: false,
        }),
      changePassword: (body, options) =>
        http.post<LoginResponse>(API_ROUTES.auth.changePassword, body, options),
      me: (options) => http.get<MeResponse>(API_ROUTES.auth.me, { ...options, auth: true }),
    },
    users: {
      list: (query, options) =>
        http.get<PaginatedUserSummary>(API_ROUTES.users, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      updateRole: (userId, body, options) =>
        http.patch<UserSummary>(
          `${API_ROUTES.users}/${encodeURIComponent(userId)}/role`,
          body,
          options,
        ),
      updateStatus: (userId, body, options) =>
        http.patch<UserSummary>(
          `${API_ROUTES.users}/${encodeURIComponent(userId)}/status`,
          body,
          options,
        ),
    },
    invitations: {
      create: (body, options) =>
        http.post<InvitationCreateResponse>(API_ROUTES.invitations.create, body, options),
      accept: (body, options) =>
        http.post<InvitationAcceptResponse>(API_ROUTES.invitations.accept, body, {
          ...options,
          auth: false,
        }),
    },
    offices: {
      list: (options) => http.get<OfficeSummary[]>(API_ROUTES.offices, options),
      quota: (options) => http.get<OfficeQuotaResponse>(API_ROUTES.officeQuota, options),
      get: (officeId, options) =>
        http.get<OfficeResponse>(
          `${API_ROUTES.offices}/${encodeURIComponent(officeId)}`,
          options,
        ),
      create: (body, options) =>
        http.post<OfficeResponse>(API_ROUTES.offices, body, options),
      update: (officeId, body, options) =>
        http.patch<OfficeResponse>(
          `${API_ROUTES.offices}/${encodeURIComponent(officeId)}`,
          body,
          options,
        ),
      deactivate: (officeId, options) =>
        http.delete<OfficeResponse>(
          `${API_ROUTES.offices}/${encodeURIComponent(officeId)}`,
          options,
        ),
    },
    notifications: {
      list: (query, options) =>
        http.get<PaginatedNotificationResponse>(API_ROUTES.notifications.list, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      unreadCount: (options) =>
        http.get<UnreadCountResponse>(API_ROUTES.notifications.unreadCount, options),
      markRead: (notificationId, options) =>
        http.patch<NotificationResponse>(
          `${API_ROUTES.notifications.list}/${encodeURIComponent(notificationId)}/read`,
          undefined,
          options,
        ),
      readAll: (options) =>
        http.post<MarkAllReadResponse>(API_ROUTES.notifications.readAll, undefined, options),
    },
    company: {
      getProfile: (options) => http.get<CompanyResponse>(API_ROUTES.company.profile, options),
      updateProfile: (body, options) =>
        http.patch<CompanyResponse>(API_ROUTES.company.profile, body, options),
      categories: {
        list: (options) =>
          http.get<AssetCategoryResponse[]>(API_ROUTES.company.categories, options),
        create: (body, options) =>
          http.post<AssetCategoryResponse>(API_ROUTES.company.categories, body, options),
        update: (categoryId, body, options) =>
          http.patch<AssetCategoryResponse>(
            `${API_ROUTES.company.categories}/${encodeURIComponent(categoryId)}`,
            body,
            options,
          ),
        delete: (categoryId, options) =>
          http.delete<AssetCategoryResponse>(
            `${API_ROUTES.company.categories}/${encodeURIComponent(categoryId)}`,
            options,
          ),
      },
    },
    subscriptions: {
      listPlans: (options) => http.get<PlanResponse[]>(API_ROUTES.subscriptions.plans, options),
      current: (options) =>
        http.get<SubscriptionStateResponse>(API_ROUTES.subscriptions.current, options),
      checkout: (body, options) =>
        http.post<CheckoutResponse>(API_ROUTES.subscriptions.checkout, body, options),
      simulateCallback: (body, options) =>
        http.post<SimulateCallbackResponse>(
          API_ROUTES.subscriptions.simulateCallback,
          body,
          options,
        ),
      syncPayment: (invoiceId, options) =>
        http.post<SyncPaymentResponse>(
          `${API_ROUTES.subscriptions.invoices}/${encodeURIComponent(invoiceId)}/sync-payment`,
          undefined,
          options,
        ),
      downgrade: (body, options) =>
        http.post<SubscriptionStateResponse>(API_ROUTES.subscriptions.downgrade, body, options),
      cancel: (options) =>
        http.post<SubscriptionStateResponse>(API_ROUTES.subscriptions.cancel, undefined, options),
      listInvoices: (query, options) =>
        http.get<InvoiceListResponse>(API_ROUTES.subscriptions.invoices, {
          ...options,
          query: { ...options?.query, ...query },
        }),
    },
    superAdmin: {
      listCompanies: (query, options) =>
        http.get<PaginatedSuperAdminCompanySummary>(API_ROUTES.superAdmin.companies, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      getCompany: (companyId, options) =>
        http.get<SuperAdminCompanyDetailResponse>(
          `${API_ROUTES.superAdmin.companies}/${encodeURIComponent(companyId)}`,
          options,
        ),
      updateCompanyStatus: (companyId, body, options) =>
        http.patch<SuperAdminCompanySummary>(
          `${API_ROUTES.superAdmin.companies}/${encodeURIComponent(companyId)}/status`,
          body,
          options,
        ),
      overrideSubscription: (companyId, body, options) =>
        http.patch<SuperAdminCompanyDetailResponse>(
          `${API_ROUTES.superAdmin.companies}/${encodeURIComponent(companyId)}/subscription`,
          body,
          options,
        ),
      simulateBilling: (companyId, body, options) =>
        http.post<SuperAdminCompanyDetailResponse>(
          `${API_ROUTES.superAdmin.companies}/${encodeURIComponent(companyId)}/simulate-billing`,
          body,
          options,
        ),
      listPlans: (options) => http.get<PlanResponse[]>(API_ROUTES.superAdmin.plans, options),
      updatePlan: (planId, body, options) =>
        http.patch<PlanResponse>(
          `${API_ROUTES.superAdmin.plans}/${encodeURIComponent(planId)}`,
          body,
          options,
        ),
    },
    assets: {
      list: (query, options) =>
        http.get<PaginatedAssetSummary>(API_ROUTES.assets, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      byQr: (payload, options) =>
        http.get<AssetDetailResponse>(
          `${API_ROUTES.assets}/by-qr/${encodeURIComponent(payload)}`,
          options,
        ),
      create: (body, options) => http.post<AssetDetailResponse>(API_ROUTES.assets, body, options),
      get: (assetId, options) =>
        http.get<AssetDetailResponse>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}`,
          options,
        ),
      update: (assetId, body, options) =>
        http.patch<AssetDetailResponse>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}`,
          body,
          options,
        ),
      archive: (assetId, options) =>
        http.delete<AssetDetailResponse>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}`,
          options,
        ),
      listActivityLogs: (assetId, query, options) =>
        http.get<PaginatedAssetActivityLog>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}/activity-logs`,
          { ...options, query: { ...options?.query, ...query } },
        ),
      uploadPhoto: (assetId, formData, options) =>
        http.post<AssetPhotoResponse>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}/photos`,
          formData,
          options,
        ),
      deletePhoto: (assetId, photoId, options) =>
        http.delete<MessageResponse>(
          `${API_ROUTES.assets}/${encodeURIComponent(assetId)}/photos/${encodeURIComponent(photoId)}`,
          options,
        ),
    },
    depreciation: {
      summary: (query, options) =>
        http.get<DepreciationSummaryResponse>(API_ROUTES.depreciation.summary, {
          ...options,
          query: { ...options?.query, ...query },
        }),
    },
    borrowings: {
      list: (query, options) =>
        http.get<PaginatedBorrowingSummary>(API_ROUTES.borrowings.list, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      create: (body, options) =>
        http.post<BorrowingDetailResponse>(API_ROUTES.borrowings.list, body, options),
      get: (borrowingId, options) =>
        http.get<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}`,
          options,
        ),
      approve: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/approve`,
          body,
          options,
        ),
      reject: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/reject`,
          body,
          options,
        ),
      cancel: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/cancel`,
          body,
          options,
        ),
      markReady: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/mark-ready`,
          body,
          options,
        ),
      confirmReceive: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/confirm-receive`,
          body,
          options,
        ),
      requestExtension: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/request-extension`,
          body,
          options,
        ),
      approveExtension: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/approve-extension`,
          body,
          options,
        ),
      requestReturn: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/request-return`,
          body,
          options,
        ),
      confirmReturn: (borrowingId, body, options) =>
        http.post<BorrowingDetailResponse>(
          `${API_ROUTES.borrowings.list}/${encodeURIComponent(borrowingId)}/confirm-return`,
          body,
          options,
        ),
      runLifecycle: (query, options) =>
        http.post<BorrowingLifecycleJobResponse>(
          API_ROUTES.borrowings.runLifecycle,
          undefined,
          { ...options, query: { ...options?.query, ...query } },
        ),
    },
    dashboard: {
      office: (query, options) =>
        http.get<OfficeDashboardResponse>(API_ROUTES.dashboard.office, {
          ...options,
          query: { ...options?.query, ...query },
        }),
      company: (options) => http.get<CompanyDashboardResponse>(API_ROUTES.dashboard.company, options),
    },
    reports: {
      preview: (reportType, query, options) =>
        http.get<ReportPreviewResponse>(
          `${API_ROUTES.reports}/${encodeURIComponent(reportType)}`,
          { ...options, query: { ...options?.query, ...query, format: "json" } },
        ),
    },
  };
}
