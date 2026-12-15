/**
 * Typed API surface generated from the FastAPI OpenAPI schema.
 *
 * `@asset-track/api-client` exports the generated DTOs plus small endpoint
 * helpers built on the app's `apiClient` (bearer token, refresh-on-401,
 * `ApiError`). Screens import `api` instead of hand-writing response shapes;
 * run `npm run generate:api-client` from the repo root after changing the API.
 */

import { createApiClient } from "@asset-track/api-client";

import { apiClient } from "./api-client";

export const api = createApiClient(apiClient);

export type {
  ChangePasswordRequest,
  AssetCategoryCreateRequest,
  AssetCategoryResponse,
  AssetCategoryUpdateRequest,
  CompanyResponse,
  CompanyUpdateRequest,
  ForgotPasswordRequest,
  HealthComponents,
  HealthResponse,
  HealthStatus,
  InvitationAcceptRequest,
  InvitationAcceptResponse,
  InvitationCreateRequest,
  InvitationCreateResponse,
  LoginRequest,
  LoginResponse,
  MarkAllReadResponse,
  MeResponse,
  MessageResponse,
  NotificationListQuery,
  NotificationResponse,
  OfficeCreateRequest,
  OfficeQuotaResponse,
  OfficeResponse,
  OfficeSummary,
  OfficeUpdateRequest,
  PaginatedNotificationResponse,
  PaginatedUserSummary,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  TokenPair,
  UserListQuery,
  UserProfile,
  UserRole,
  UserRoleUpdateRequest,
  UnreadCountResponse,
  UserStatusUpdateRequest,
  UserSummary,
  VerifyEmailRequest,
} from "@asset-track/api-client";
