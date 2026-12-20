/**
 * Inter-office borrowing API calls (module 08, tasks 3.1–3.3).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * paginated envelope out of the UI code.
 */

import { api } from "./api";
import type {
  BorrowingCreateRequest,
  BorrowingDetailResponse,
  BorrowingExtensionCreateRequest,
  BorrowingExtensionDecisionRequest,
  BorrowingListQuery,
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

/**
 * Atomic approval; the API locks assets and auto-rejects competing items.
 */
export function approveBorrowing(
  borrowingId: string,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.approve(borrowingId);
}

export function rejectBorrowing(
  borrowingId: string,
  reason: string,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.reject(borrowingId, { reason });
}

export function cancelBorrowing(
  borrowingId: string,
  reason: string,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.cancel(borrowingId, { reason });
}

export function markBorrowingReady(
  borrowingId: string,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.markReady(borrowingId);
}

/**
 * Moves `current_office_id` to the borrower; `scanned_asset_ids` is optional proof.
 */
export function confirmBorrowingReceive(
  borrowingId: string,
  body: BorrowingReceiveRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.confirmReceive(borrowingId, body);
}

export function requestBorrowingExtension(
  borrowingId: string,
  body: BorrowingExtensionCreateRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.requestExtension(borrowingId, body);
}

export function decideBorrowingExtension(
  borrowingId: string,
  body: BorrowingExtensionDecisionRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.approveExtension(borrowingId, body);
}

/**
 * Full or partial return: only the selected line items are sent back.
 */
export function requestBorrowingReturn(
  borrowingId: string,
  body: BorrowingReturnRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.requestReturn(borrowingId, body);
}

/**
 * Owner-office inspection (`good` / `damaged` / `lost`) per returned item.
 */
export function confirmBorrowingReturn(
  borrowingId: string,
  body: BorrowingReturnConfirmRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.confirmReturn(borrowingId, body);
}
