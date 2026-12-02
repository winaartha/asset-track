# Tasks

## 1. Database Schema & Plan Seeder (`apps/api`)

- [ ] 1.1 Buat migrasi Alembic untuk tabel `invoices` serta kolom siklus billing pada `subscriptions` (`grace_period_ends_at`, `pending_downgrade_plan_id`, `soft_locked`) lengkap dengan RLS policy
- [ ] 1.2 Lengkapi seeder/CLI akun awal `super_admin` platform dan verifikasi seed 3 paket (`Free`, `Pro`, `Enterprise`) dari Modul `02`

## 2. Subscription, Entitlement & Billing Simulator (`apps/api`)

- [ ] 2.1 Implementasi `EntitlementService` dan `EntitlementGuard` untuk pengecekan fitur boolean (`inter_office_borrowing`, `export_reports`, `email_alerts`) dan kuota (`max_offices`, `max_assets`, `max_users`, `soft_locked`)
- [ ] 2.2 Implementasi `PaymentProviderAdapter` dan `InternalSimulatorAdapter`
- [ ] 2.3 Implementasi endpoint `/api/v1/subscriptions/*` (plans, current + quota usage, checkout upgrade, simulate success/fail callback, downgrade, cancel, invoices)
- [ ] 2.4 Implementasi job evaluasi `past_due` Grace Period 7 hari dan penjadwalan downgrade akhir periode

## 3. Super Admin API & Mobile Screens (`apps/api` & `apps/mobile`)

- [ ] 3.1 Implementasi modul `/api/v1/super-admin/*` (daftar perusahaan & subscription, ubah status/plan perusahaan, kelola konfigurasi limit paket, trigger simulasi jatuh tempo untuk testing)
- [ ] 3.2 Bangun layar mobile Subscription Management (status paket, progress bar kuota, perbandingan 3 tier, Checkout Simulator modal, riwayat invoice)
- [ ] 3.3 Bangun route group `(super-admin)` di Expo Router (Daftar Perusahaan, Detail Subscription Tenant, Editor Konfigurasi Plan)

## 4. Verification & Testing

- [ ] 4.1 Tulis integration test pytest untuk `AC-06` (kuota & upgrade) dan `AC-07` (Soft Lock downgrade, pinjaman aktif tetap bisa dikembalikan, dan Grace Period 7 hari `past_due`)
