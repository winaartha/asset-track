/**
 * Inter-office borrowing API calls (module 08, tasks 3.1–3.3).
 *
 * Keeps generated DTOs and pagination details inside the service layer so
 * hooks and screens only handle typed data and `ApiError`.
 */

import { api } from "./api";
import type {
  BorrowingApproveRequest,
  BorrowingCreateRequest,
  BorrowingDetailResponse,
  BorrowingExtensionCreateRequest,
  BorrowingExtensionDecisionRequest,
  BorrowingHandoverRequest,
  BorrowingListQuery,
  BorrowingReasonRequest,
  BorrowingReceiveRequest,
  BorrowingReturnConfirmRequest,
  BorrowingReturnRequest,
  PaginatedBorrowingSummary,
} from "./api";

export function listBorrowings(
  query: BorrowingListQuery,
): Promise<PaginatedBorrowingSummary> {
  return api.borrowings.list(query);
}

export function getBorrowing(
  borrowingId: string,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.get(borrowingId);
}

export function createBorrowing(
  body: BorrowingCreateRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.create(body);
}

export function approveBorrowing(
  borrowingId: string,
  body?: BorrowingApproveRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.approve(borrowingId, body);
}

export function rejectBorrowing(
  borrowingId: string,
  body: BorrowingReasonRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.reject(borrowingId, body);
}

export function cancelBorrowing(
  borrowingId: string,
  body: BorrowingReasonRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.cancel(borrowingId, body);
}

export function markBorrowingReady(
  borrowingId: string,
  body?: BorrowingHandoverRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.markReady(borrowingId, body);
}

export function confirmBorrowingReceive(
  borrowingId: string,
  body?: BorrowingReceiveRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.confirmReceive(borrowingId, body);
}

export function requestBorrowingExtension(
  borrowingId: string,
  body: BorrowingExtensionCreateRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.requestExtension(borrowingId, body);
}

export function approveBorrowingExtension(
  borrowingId: string,
  body: BorrowingExtensionDecisionRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.approveExtension(borrowingId, body);
}

export function requestBorrowingReturn(
  borrowingId: string,
  body: BorrowingReturnRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.requestReturn(borrowingId, body);
}

export function confirmBorrowingReturn(
  borrowingId: string,
  body: BorrowingReturnConfirmRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.confirmReturn(borrowingId, body);
}
