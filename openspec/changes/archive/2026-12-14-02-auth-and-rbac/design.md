# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 7, 11, dan 27. Autentikasi dan RBAC harus selaras dengan mekanisme `Strict Single-Company` (`1 user = 1 company`) dan `Single-Office` untuk staf cabang tanpa menggunakan role `Employee` atau `Office Member`.

## Goals / Non-Goals

**Goals:**
- Menyediakan alur lengkap onboarding `Register -> Verify Email -> Login -> Refresh -> Logout -> Reset Password`.
- Menjalankan hash password Argon2id/bcrypt dan penyimpanan hash `refresh_tokens` di PostgreSQL.
- Menyediakan RBAC guard terpusat (`require_roles`, `assert_office_access`) serta aturan hierarki role untuk mencegah *privilege escalation*.
- Menyiapkan shell navigasi tenant `(app)/(tabs)` 5-slot (Home, Aset, QR FAB tengah, Pinjam, Menu/More), tipografi & badge role dari `docs/design/style-guide.html`, serta layar `Profile & Settings` (PRD Bagian 23) berbasis `@/theme/tokens` dan `@/components/ui`.

**Non-Goals:**
- Tidak mendukung OAuth sosial/SSO atau multi-company switching pada Versi 1.0.

## Decisions

1. **JWT Access Token (15 menit) + Rotating Refresh Token (7–30 hari)**
   - *Rasional*: Payload JWT membawa `sub` (user_id), `role`, `company_id`, dan `office_id`. Refresh token disimpan ter-hash (`SHA-256`) di tabel `refresh_tokens` agar mendukung *token revocation* saat logout atau reset password.
   - *Alternatif*: Stateless refresh token tanpa DB (ditolak karena tidak bisa mencabut sesi ketika password direset atau user dinonaktifkan).

2. **Bootstrap Atomik saat Registrasi**
   - *Rasional*: Endpoint `POST /api/v1/auth/register` mengeksekusi transaksi dengan `bypass_rls='on'` untuk membuat `companies`, `offices` (`is_primary=true`), `subscriptions` (Free plan), 4 `asset_categories` default, dan `users` (`company_owner`), lalu mengirim email verifikasi secara asinkron.

3. **Token Verifikasi Email & Reset Password Sekali Pakai**
   - *Rasional*: tautan verifikasi/reset disimpan ter-hash (SHA-256) di tabel
     `auth_tokens` bersama `purpose`, `expires_at`, dan `used_at`. Berbeda dari
     JWT stateless, token bisa ditandai terpakai/dicabut sehingga *replay*
     langsung ditolak, dan hanya hash yang tersimpan bila database bocor.
   - Tabel ini sengaja di luar RLS (alur berjalan sebelum konteks tenant),
     sejalan dengan `users`/`refresh_tokens`.

4. **Dependency Auth/RBAC Terpusat di `app/core/dependencies.py`**
   - *Rasional*: `get_current_user`, `require_roles`, `assert_office_access`,
     dan `get_current_tenant_db` dipakai seluruh modul backend, jadi tidak
     ditempatkan di modul `auth`. `get_current_user` membaca ulang status user
     dan perusahaan pada setiap request agar penonaktifan akun/suspensi tenant
     langsung berlaku meski access token masih hidup. Session tenant diturunkan
     dari `current_user.company_id` (bukan input klien), sehingga RLS selalu
     memakai perusahaan yang terverifikasi.
   - Modul `auth` hanya menyimpan dependency rate limit sebagai re-export agar
     kompatibilitas import lama tetap terjaga.

5. **Hierarki Kewenangan Undangan & Mutasi Role**
   - `company_owner`: boleh mengundang/mengubah `company_admin`, `office_admin`, `inventory_manager` di seluruh kantor perusahaan.
   - `company_admin`: hanya boleh mengundang/mengubah `office_admin` dan `inventory_manager` (dilarang menyentuh `company_owner` atau sesama/promosi ke `company_owner`).
   - `office_admin`: hanya boleh mengundang/mengubah `inventory_manager` di `office_id` miliknya sendiri.
   - `inventory_manager`: tidak punya akses manajemen user.
   - Tidak ada endpoint company yang menerima role `super_admin`.

6. **Undangan, Kuota, dan Penerimaan Akun**
   - Undangan disimpan di `user_invitations` sebagai hash token (SHA-256) dengan
     `expires_at`, lalu email dikirim sebagai *background task* **setelah**
     transaksi commit agar kegagalan SMTP tidak membatalkan undangan.
   - Pembuatan undangan berjalan di `TenantSession`; penerimaan berjalan sebelum
     konteks tenant dan memakai `get_bypass_rls_db()` dengan pengecekan eksplisit
     `company_id`/`office_id` serta status perusahaan/kantor.
   - Kuota memakai `active users + pending invitations` terhadap `max_users`
     paket aktif. Baris subscription dikunci (`SELECT ... FOR UPDATE`) saat cek
     untuk menyerialkan undangan bersamaan. Undangan ke-`limit` masih boleh
     dibuat bila total belum penuh, sedangkan penerimaan kursi terakhir tetap
     diizinkan (`used > limit` baru ditolak saat accept).
   - Re-aktivasi anggota (`is_active: false -> true`) dihitung sebagai
     penambahan kursi dan memakai pengecekan kuota yang sama, sehingga alur
     nonaktifkan → undang/terima → aktifkan kembali tidak bisa melewati
     `max_users`.
   - Pencarian nama/email meng-escape wildcard `%`/`_` agar diperlakukan
     sebagai karakter literal.
   - Penonaktifan user langsung mencabut semua refresh token aktif; access token
     yang beredar ditolak `get_current_user` karena status user dibaca ulang.
   - Undangan kedaluwarsa di-revoke otomatis saat alamat yang sama diundang lagi
     agar partial unique index `(company_id, lower(email))` tidak menyisakan
     konflik.

7. **Ubah Kata Sandi dari Profil Mempertahankan Sesi Perangkat Ini**
   - `POST /api/v1/auth/change-password` mewajibkan `current_password` yang
     benar meski pemanggil sudah memegang access token, sehingga token yang
     dicuri saja tidak cukup untuk mengambil alih akun.
   - Seluruh refresh token lama dicabut, lalu endpoint menerbitkan pasangan
     access/refresh baru untuk perangkat yang sedang dipakai. Mobile menyimpan
     token baru di `authStore` sehingga pengguna tidak perlu login ulang,
     sementara perangkat lain langsung kehilangan sesi.

## Risks / Trade-offs

- **User yang dinonaktifkan masih memegang Access Token hingga 15 menit** → Mitigasi: `get_current_user` memvalidasi `is_active` pengguna dan status perusahaan melalui query/cache singkat, atau masa aktif access token dibuat pendek (15 menit) dengan interceptor refresh otomatis di mobile.
