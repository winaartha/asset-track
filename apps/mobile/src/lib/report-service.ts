/**
 * Reports preview & authenticated CSV/PDF export service (module 09, task 2.2).
 *
 * Preview calls go through `@asset-track/api-client`; binary CSV/PDF exports
 * fetch `GET /api/v1/reports/{report_type}?format=csv|pdf` with the current
 * Bearer token, then save + open the native share sheet via `expo-file-system`
 * and `expo-sharing` (or trigger a Blob download on web).
 */

import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { API_BASE_URL, API_PREFIX } from "@/constants/env";
import { api } from "./api";
import type {
  ReportPreviewResponse,
  ReportQuery,
  ReportType,
} from "./api";
import { ApiError } from "./api-error";
import {
  buildReportExportUrl,
  reportExportFileName,
  reportExportMimeType,
  type ReportExportFormat,
  type ReportFilters,
} from "./report-format";
import { tokenStore } from "./runtime";

/** `GET /api/v1/reports/{report_type}` — paginated JSON report preview. */
export function getReportPreview(
  reportType: ReportType,
  query?: Omit<ReportQuery, "format">,
): Promise<ReportPreviewResponse> {
  return api.reports.preview(reportType, query);
}

export type ExportReportParams = {
  reportType: ReportType;
  format: ReportExportFormat;
  filters: ReportFilters;
  reportLabel: string;
};

export type ExportReportResult = {
  fileName: string;
  uri?: string;
  shared: boolean;
};

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function downloadBlobOnWeb(blob: Blob, fileName: string): void {
  if (typeof document === "undefined") {
    throw new Error("Browser tidak mendukung unduhan file.");
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Downloads CSV or PDF from `GET /api/v1/reports/{report_type}?format=csv|pdf`
 * with the current Bearer token and shares/saves it.
 */
export async function exportReportFile({
  reportType,
  format,
  filters,
  reportLabel,
}: ExportReportParams): Promise<ExportReportResult> {
  const token = await tokenStore.getAccessToken();
  if (!token) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sesi kamu sudah berakhir. Silakan masuk kembali.",
    );
  }

  const url = buildReportExportUrl(
    API_BASE_URL,
    API_PREFIX,
    reportType,
    format,
    filters,
  );
  const { mimeType, uti } = reportExportMimeType(format);
  const fileName = reportExportFileName(reportType, format);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: mimeType,
      },
    });
  } catch (cause) {
    throw ApiError.network(cause);
  }

  if (!response.ok) {
    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text().catch(() => "");
    const payload =
      text && contentType.includes("application/json") ? safeJson(text) : text;
    throw ApiError.fromResponse(response.status, payload);
  }

  if (Platform.OS === "web") {
    const blob = await response.blob();
    downloadBlobOnWeb(blob, fileName);
    return { fileName, shared: false };
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(bytes);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      UTI: uti,
      dialogTitle: `Ekspor ${reportLabel} (${format.toUpperCase()})`,
    });
    return { fileName, uri: file.uri, shared: true };
  }

  return { fileName, uri: file.uri, shared: false };
}
