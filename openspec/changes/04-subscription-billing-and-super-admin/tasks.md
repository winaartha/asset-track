# Tasks

> **Jadwal Paralel**:
> - **Part A (Wave 1 — Dev 2)**: Task `1.1`–`2.4` *(selesai)*.
> - **Wave 2 · Phase 0 (Schema-First)**: Pydantic schemas & typed router skeleton `/api/v1/super-admin/*` + `packages/api-client` codegen + badge paket di `tokens.ts`.
> - **Part B (Wave 2 — Dev 2)**: Task `3.1`–`4.1` (Implementasi Super Admin API, Mobile Subscription & `(super-admin)`, wiring notifikasi `03`, serta integration test `AC-06`/`AC-07`).

## 1. Database Schema & Plan Seeder (`apps/api`) — `[Part A · Wave 1 · Dev 2]`

- [x] 1.1 Buat migrasi Alembic untuk tabel `invoices` serta kolom siklus billing pada `subscriptions` (`grace_period_ends_at`, `pending_downgrade_plan_id`, `soft_locked`) lengkap dengan RLS policy
- [x] 1.2 Lengkapi seeder/CLI akun awal `super_admin` platform dan verifikasi seed 3 paket (`Free`, `Pro`, `Enterprise`) dari Modul `02`

## 2. Subscription, Entitlement & Billing Simulator (`apps/api`) — `[Part A · Wave 1 · Dev 2]`

- [x] 2.1 Implementasi `EntitlementService` dan `EntitlementGuard` untuk pengecekan fitur boolean (`inter_office_borrowing`, `export_reports`, `email_alerts`) dan kuota (`max_offices`, `max_assets`, `max_users`, `soft_locked`)
- [x] 2.2 Implementasi `PaymentProviderAdapter` dan `InternalSimulatorAdapter`
- [x] 2.3 Implementasi endpoint `/api/v1/subscriptions/*` (plans, current + quota usage, checkout upgrade, simulate success/fail callback, downgrade, cancel, invoices)
- [x] 2.4 Implementasi job evaluasi `past_due` Grace Period 7 hari dan penjadwalan downgrade akhir periode

## 3. Super Admin API & Mobile Screens (`apps/api` & `apps/mobile`) — `[Part B · Wave 2 · Dev 2]`

- [x] 3.1 Implementasi modul `/api/v1/super-admin/*` (daftar perusahaan & subscription, ubah status/plan perusahaan, kelola konfigurasi limit paket, trigger simulasi jatuh tempo untuk testing)
- [ ] 3.2 Bangun layar mobile Subscription Management di Menu/More (tambah token badge paket `Free`/`Pro`/`Enterprise`/`Past Due` di `tokens.ts`, Quota Meter Card `tabular-nums`, perbandingan 3 tier, Checkout Simulator modal maks 1 Primary CTA, riwayat invoice, `ConfirmDialog` untuk downgrade/cancel, serta `LoadingState`/`ErrorState`/`EntitlementLockBanner` sesuai `docs/design/style-guide.html`)
- [ ] 3.3 Bangun route group `(super-admin)` di Expo Router (Daftar Perusahaan, Detail Subscription Tenant, Editor Konfigurasi Plan) memakai `@/theme/tokens`, badge tier/status, `ConfirmDialog` untuk mutasi status/plan tenant, serta 6 UI states (`docs/design/style-guide.html`)

## 4. Verification & Testing — `[Part B · Wave 2 · Dev 2]`

- [x] 4.1 Tulis integration test pytest untuk `AC-06` (kuota & upgrade) dan `AC-07` (Soft Lock downgrade, pinjaman aktif tetap bisa dikembalikan, dan Grace Period 7 hari `past_due`)
