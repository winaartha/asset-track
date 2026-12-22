/**
 * Presentation helpers for notifications (module 03, task 3.1 / issue #190).
 *
 * Pure functions with no React Native runtime imports so they stay
 * unit-testable in Node and screens share one source of truth for Ionicons
 * glyphs, semantic tones, labels, badges, and relative timestamps.
 */

import type { IconName } from "../components/ui/icon-name.ts";

export type NotificationTone =
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export type NotificationTypeMeta = {
  icon: IconName;
  label: string;
  tone: NotificationTone;
};

const DEFAULT_META: NotificationTypeMeta = {
  icon: "notifications-outline",
  label: "Notifikasi",
  tone: "neutral",
};

const TYPE_META: Record<string, NotificationTypeMeta> = {
  // Borrowings
  borrowing_request: {
    icon: "swap-horizontal-outline",
    label: "Peminjaman",
    tone: "primary",
  },
  borrowing_requested: {
    icon: "swap-horizontal-outline",
    label: "Peminjaman",
    tone: "primary",
  },
  borrowing_approved: {
    icon: "checkmark-circle-outline",
    label: "Peminjaman Disetujui",
    tone: "success",
  },
  borrowing_rejected: {
    icon: "close-circle-outline",
    label: "Peminjaman Ditolak",
    tone: "danger",
  },
  borrowing_conflict_rejected: {
    icon: "close-circle-outline",
    label: "Konflik Peminjaman",
    tone: "danger",
  },
  borrowing_cancelled: {
    icon: "ban-outline",
    label: "Peminjaman Dibatalkan",
    tone: "neutral",
  },
  borrowing_ready_for_handover: {
    icon: "cube-outline",
    label: "Siap Diserahterimakan",
    tone: "info",
  },
  borrowing_received: {
    icon: "checkmark-done-outline",
    label: "Aset Diterima",
    tone: "success",
  },
  borrowing_extension_requested: {
    icon: "calendar-outline",
    label: "Perpanjangan",
    tone: "info",
  },
  borrowing_extension_approved: {
    icon: "checkmark-circle-outline",
    label: "Perpanjangan Disetujui",
    tone: "success",
  },
  borrowing_extension_rejected: {
    icon: "close-circle-outline",
    label: "Perpanjangan Ditolak",
    tone: "danger",
  },
  borrowing_return_requested: {
    icon: "return-up-back-outline",
    label: "Pengembalian",
    tone: "info",
  },
  borrowing_returned: {
    icon: "checkmark-done-circle-outline",
    label: "Aset Dikembalikan",
    tone: "success",
  },
  borrowing_due_tomorrow: {
    icon: "time-outline",
    label: "Jatuh Tempo Besok",
    tone: "warning",
  },
  borrowing_due_today: {
    icon: "alarm-outline",
    label: "Jatuh Tempo Hari Ini",
    tone: "warning",
  },
  borrowing_overdue: {
    icon: "alert-circle-outline",
    label: "Terlambat",
    tone: "danger",
  },
  borrowing_expired: {
    icon: "hourglass-outline",
    label: "Peminjaman Kedaluwarsa",
    tone: "warning",
  },
  borrowing_asset_lost: {
    icon: "warning-outline",
    label: "Aset Hilang",
    tone: "danger",
  },

  // Assets & Maintenance
  asset: {
    icon: "cube-outline",
    label: "Aset",
    tone: "primary",
  },
  asset_lost: {
    icon: "warning-outline",
    label: "Aset Hilang",
    tone: "danger",
  },
  asset_damaged: {
    icon: "construct-outline",
    label: "Aset Rusak",
    tone: "warning",
  },
  maintenance: {
    icon: "build-outline",
    label: "Pemeliharaan",
    tone: "warning",
  },

  // Subscriptions & Billing
  subscription: {
    icon: "card-outline",
    label: "Langganan",
    tone: "primary",
  },
  billing: {
    icon: "receipt-outline",
    label: "Tagihan",
    tone: "info",
  },
  payment_succeeded: {
    icon: "checkmark-circle-outline",
    label: "Pembayaran Berhasil",
    tone: "success",
  },
  payment_failed: {
    icon: "card-outline",
    label: "Pembayaran Gagal",
    tone: "danger",
  },
  subscription_past_due: {
    icon: "alert-circle-outline",
    label: "Langganan Jatuh Tempo",
    tone: "warning",
  },
  subscription_downgraded: {
    icon: "arrow-down-circle-outline",
    label: "Paket Diturunkan",
    tone: "warning",
  },

  // Invitations
  invitation: {
    icon: "mail-outline",
    label: "Undangan",
    tone: "info",
  },
};

/** Icon, semantic tone, and label for a notification `type`, with a safe generic fallback. */
export function notificationTypeMeta(type: string | null | undefined): NotificationTypeMeta {
  if (!type) return DEFAULT_META;
  return TYPE_META[type] ?? DEFAULT_META;
}

/** Unread badge text; caps large counters so the pill never grows unbounded. */
export function formatUnreadBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  return count > 99 ? "99+" : String(Math.trunc(count));
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

/**
 * Relative timestamp used on notification cards.
 *
 * Deliberately manual instead of `Intl.RelativeTimeFormat` so the output is
 * identical across Node (tests), iOS, Android and web. Future timestamps are
 * treated as "Baru saja" rather than showing a negative duration.
 */
export function formatNotificationTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = now.getTime() - date.getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;

  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
