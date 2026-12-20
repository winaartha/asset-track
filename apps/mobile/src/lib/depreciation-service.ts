/**
 * Depreciation API calls (module 07, task 2.2).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * pagination plumbing out of the UI code.
 */

import { api } from "./api";
import type { DepreciationSummaryResponse } from "./api";

export type DepreciationSummaryParams = {
  limit: number;
  offset: number;
  /** Omit for the whole company; office-scoped roles are limited server-side. */
  officeId?: string | null;
};

/**
 * `GET /api/v1/depreciation/summary` evaluated today (UTC) by the server.
 *
 * `limit` / `offset` page the per-asset rows only; the totals and `by_office`
 * always cover every asset in scope. They travel as request query options
 * because the generated `DepreciationSummaryQuery` lists only the filters.
 */
export function getDepreciationSummary({
  limit,
  offset,
  officeId,
}: DepreciationSummaryParams): Promise<DepreciationSummaryResponse> {
  return api.depreciation.summary(
    officeId ? { office_id: officeId } : undefined,
    {
      query: { limit, offset },
    },
  );
}
