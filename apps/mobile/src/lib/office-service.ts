/** Office list, quota, detail, and mutation API calls. */

import { api } from "./api";
import type {
  OfficeCreateRequest,
  OfficeQuotaResponse,
  OfficeResponse,
  OfficeSummary,
  OfficeUpdateRequest,
} from "./api";

export function listOffices(): Promise<OfficeSummary[]> {
  return api.offices.list();
}

export function getOfficeQuota(): Promise<OfficeQuotaResponse> {
  return api.offices.quota();
}

export function getOffice(officeId: string): Promise<OfficeResponse> {
  return api.offices.get(officeId);
}

export function createOffice(body: OfficeCreateRequest): Promise<OfficeResponse> {
  return api.offices.create(body);
}

export function updateOffice(
  officeId: string,
  body: OfficeUpdateRequest,
): Promise<OfficeResponse> {
  return api.offices.update(officeId, body);
}

export function deactivateOffice(officeId: string): Promise<OfficeResponse> {
  return api.offices.deactivate(officeId);
}
