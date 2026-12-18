/**
 * Asset registry API calls (module 06, task 3.1).
 *
 * Screens deal with `ApiError`; this module keeps the generated DTOs and the
 * paginated envelope out of the UI code.
 */

import { api } from "./api";
import type { AssetListQuery, PaginatedAssetSummary } from "./api";

export function listAssets(query: AssetListQuery): Promise<PaginatedAssetSummary> {
  return api.assets.list(query);
}
