# Proposal

## Why

Platform membutuhkan sistem autentikasi yang aman serta kontrol akses berbasis peran (RBAC) 3 tingkat yang menjamin aturan Strict Single-Company, Single-Office untuk staf kantor, dan pencegahan privilege escalation sejak awal onboarding perusahaan.

## What Changes

- Mengimplementasikan registrasi akun baru yang otomatis membentuk Company, Office pertama, Subscription Free Tier, 4 kategori aset default, dan `company_owner`.
- Mengimplementasikan login, logout, rotasi Refresh Token, verifikasi email, serta lupa/reset password via SMTP/Mailpit.
- Mengimplementasikan undangan pengguna, pengikatan kantor tunggal (`office_id`) untuk `office_admin` & `inventory_manager`, manajemen role, dan proteksi anti-privilege escalation.
- Membangun layar autentikasi dan manajemen pengguna di aplikasi mobile.

## Capabilities

### New Capabilities
- `user-authentication`: Registrasi perusahaan/pemilik, autentikasi berbasis access & refresh token, verifikasi email, dan pemulihan kata sandi.
- `rbac-and-invitations`: Penegakan role 3 tingkat (`super_admin`, `company_owner`, `company_admin`, `office_admin`, `inventory_manager`), undangan pengguna berkuota, dan pencegahan privilege escalation.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah tabel `users`, `refresh_tokens`, `user_invitations`, serta bootstrap tabel `companies`, `offices`, `asset_categories`, dan `subscriptions` saat registrasi.
- Menyediakan dependency FastAPI `get_current_user` dan `require_roles` bagi seluruh modul domain lainnya.
