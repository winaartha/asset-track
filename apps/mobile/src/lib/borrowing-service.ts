/**
 * Inter-office borrowing API calls (module 08, task 3.1).
 *
 * Keeps generated DTOs and pagination details inside the service layer so
 * hooks and screens only handle typed data and `ApiError`.
 */

import { api } from "./api";
import type { BorrowingListQuery, PaginatedBorrowingSummary } from "./api";

export function listBorrowings(
  query: BorrowingListQuery,
): Promise<PaginatedBorrowingSummary> {
  return api.borrowings.list(query);
}
