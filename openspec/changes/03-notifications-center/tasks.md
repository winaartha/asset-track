# Tasks

> **Jadwal Paralel**: **Wave 1 — Dev 1 (Fullstack)**. Tidak memiliki blocker; `NotificationDispatcher` (task `2.1`) menjadi kontrak bersama bagi `04`, `06`, dan `08`.

## 1. Database Schema (`apps/api`)

- [x] 1.1 Buat migrasi Alembic untuk tabel `notifications` (`id`, `company_id`, `user_id`, `type`, `title`, `body`, `reference_type`, `reference_id`, `is_read`, `read_at`, `created_at`) beserta RLS policy dan index `(user_id, is_read, created_at)`

## 2. Notification Dispatcher & API (`apps/api`)

- [x] 2.1 Implementasi `NotificationDispatcher` dengan `InAppChannel` dan `EmailChannel` (adapter Mailpit async + pengecekan entitlement `email_alerts`)
- [x] 2.2 Implementasi endpoint `/api/v1/notifications` (`list`, `unread-count`, `mark-read`, `mark-all-read`) dengan pagination

## 3. Mobile Notifications Center (`apps/mobile`)

- [x] 3.1 Bangun layar Notifications Center di `(app)/(tabs)` Menu/More & header (badge unread pada tab/menu bar, daftar notifikasi, filter belum dibaca, mark all read, navigasi deep-link berdasarkan `reference_type`/`reference_id`, serta `LoadingState`/`EmptyState`/`ErrorState` dan `@/theme/tokens` sesuai `docs/design/style-guide.html`)

## 4. Verification & Testing

- [ ] 4.1 Tulis test pytest untuk pembuatan notifikasi In-App, unread count, isolasi tenant RLS pada notifikasi, dan penghormatan entitlement `email_alerts` (Free vs Paid)
