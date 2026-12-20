/**
 * Inter-office borrowing API calls (module 08, tasks 3.1–3.2).
 *
 * Keeps generated DTOs and pagination details inside the service layer so
 * hooks and screens only handle typed data and `ApiError`.
 */

import { api } from "./api";
import type {
  BorrowingCreateRequest,
  BorrowingDetailResponse,
  BorrowingListQuery,
  PaginatedBorrowingSummary,
} from "./api";

export function listBorrowings(
  query: BorrowingListQuery,
): Promise<PaginatedBorrowingSummary> {
  return api.borrowings.list(query);
}

export function createBorrowing(
  body: BorrowingCreateRequest,
): Promise<BorrowingDetailResponse> {
  return api.borrowings.create(body);
}
