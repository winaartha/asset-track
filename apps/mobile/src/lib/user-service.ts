/**
 * Member-management API calls (task 3.3).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * paginated envelope out of the UI code.
 */

import { api } from "./api";
import type {
  InvitationAcceptRequest,
  InvitationCreateRequest,
  InvitationCreateResponse,
  OfficeSummary,
  PaginatedUserSummary,
  UserListQuery,
  UserRoleUpdateRequest,
  UserStatusUpdateRequest,
  UserSummary,
} from "./api";

export function listMembers(query: UserListQuery): Promise<PaginatedUserSummary> {
  return api.users.list(query);
}

export function updateMemberRole(
  userId: string,
  body: UserRoleUpdateRequest,
): Promise<UserSummary> {
  return api.users.updateRole(userId, body);
}

export function updateMemberStatus(
  userId: string,
  body: UserStatusUpdateRequest,
): Promise<UserSummary> {
  return api.users.updateStatus(userId, body);
}

export function inviteMember(
  body: InvitationCreateRequest,
): Promise<InvitationCreateResponse> {
  return api.invitations.create(body);
}

export function acceptInvitation(body: InvitationAcceptRequest) {
  return api.invitations.accept(body);
}

export function listOffices(): Promise<OfficeSummary[]> {
  return api.offices.list();
}
