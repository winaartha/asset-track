# Tasks

## 1. Database Schema & Security Utilities (`apps/api`)

- [x] 1.1 Buat migrasi Alembic untuk tabel inti bootstrap (`subscription_plans` + seeder 3 tier awal, `companies`, `offices` dengan unique index `(company_id, code)`, `asset_categories` dengan unique index `(company_id, lower(name))` + helper seeder 4 kategori default, `subscriptions`), serta `users`, `refresh_tokens`, `user_invitations`, dan enum `user_role` (`super_admin`, `company_owner`, `company_admin`, `office_admin`, `inventory_manager`)
- [x] 1.2 Terapkan PostgreSQL RLS policy pada tabel tenant awal (`offices`, `asset_categories`, `subscriptions`, `user_invitations`) dan constraint integritas role-vs-office (`office_id` wajib untuk `office_admin`/`inventory_manager`, null untuk level company/platform)
- [x] 1.3 Implementasi `core/security.py` (Argon2id/bcrypt password hashing, JWT sign/verify, SHA-256 token hashing)

## 2. Auth & RBAC Endpoints (`apps/api`)

- [x] 2.1 Implementasi modul `auth` (`register`, `login`, `refresh`, `logout`, `verify-email`, `forgot-password`, `reset-password`, `me`) dengan pengiriman email via Mailpit
- [x] 2.2 Implementasi FastAPI dependencies `get_current_user`, `require_roles`, dan `assert_office_access`
- [x] 2.3 Implementasi modul `users` dan `invitations` (kirim undangan, terima undangan, daftar anggota, ubah role/status aktif, validasi kuota `max_users`, proteksi anti-privilege escalation)

## 3. Mobile Auth & User Management Screens (`apps/mobile`)

- [x] 3.1 Bangun layar `(auth)`: Login, Register (+ input nama perusahaan & kantor pertama), Verify Email notice, Forgot Password, dan Reset Password memakai `@/theme/tokens` & `@/components/ui` (`TextField` validasi Zod inline, `Button` min height 44px, maks 1 Primary CTA, `ErrorState`) sesuai `docs/design/style-guide.html`
- [x] 3.2 Implementasi single-flight refresh token interceptor di API client (`setTokenRefreshHandler`) dan auto-redirect saat sesi berakhir
- [x] 3.3 Bangun layar User Management di menu More (daftar anggota dengan badge role RBAC sesuai `docs/design/style-guide.html`, form undang anggota dengan pilihan role sesuai kewenangan aktor, ubah role/nonaktifkan user lewat `ConfirmDialog`, serta `LoadingState`/`EmptyState`/`ErrorState`/`EntitlementLockBanner`)
- [ ] 3.4 Implementasi shell navigasi `(app)/(tabs)` 5-slot (Home, Aset, tombol tengah QR FAB, Pinjam, Menu/More) sesuai `docs/design/style-guide.html` Bagian 08 & `prd.md` Bagian 23, muat font `Plus Jakarta Sans`/`Inter`/`JetBrains Mono`, tambah token badge role RBAC di `src/theme/tokens.ts` (sudah ditambahkan pada 3.3), dan bangun layar `Profile & Settings` (profil, ubah password, toggle light/dark/system, logout dengan `ConfirmDialog`)

## 4. Verification & Testing

- [ ] 4.1 Tulis unit & integration test untuk seluruh skenario registrasi, rotasi refresh token, reset password, kuota `max_users`, dan `AC-08` (penolakan privilege escalation)
- [ ] 4.2 Uji alur verifikasi email dan reset password end-to-end dengan Mailpit lokal
