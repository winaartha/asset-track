/**
 * Presentation helpers for notifications (module 03, task 3.1).
 *
 * Pure functions with no React Native imports so they stay unit-testable in
 * Node and screens can share one source of truth for labels, badges, and
 * relative timestamps.
 */

export type NotificationTypeMeta = {
  icon: string;
  label: string;
};

const TYPE_META: Record<string, NotificationTypeMeta> = {
  borrowing_request: { icon: "↔", label: "Peminjaman" },
  asset: { icon: "📦", label: "Aset" },
  asset_lost: { icon: "⚠", label: "Aset Hilang" },
  asset_damaged: { icon: "🛠", label: "Aset Rusak" },
  subscription: { icon: "💳", label: "Langganan" },
  billing: { icon: "🧾", label: "Tagihan" },
  maintenance: { icon: "🔧", label: "Pemeliharaan" },
  invitation: { icon: "✉", label: "Undangan" },
};

/** Label/icon for a notification `type`, with a safe generic fallback. */
export function notificationTypeMeta(type: string | null | undefined): NotificationTypeMeta {
  if (!type) return { icon: "🔔", label: "Notifikasi" };
  return TYPE_META[type] ?? { icon: "🔔", label: "Notifikasi" };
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
