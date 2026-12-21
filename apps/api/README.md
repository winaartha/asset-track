# apps/api

Backend **FastAPI Modular Monolith** untuk AssetTrack (Python 3.12+).

Seluruh modul backend dari fondasi platform hingga dasbor & laporan (`01`–`09`), delapan revisi migrasi Alembic dengan PostgreSQL RLS, serta skrip CLI operasional & QA sudah tersedia dan teruji terhadap PostgreSQL nyata.

## Struktur

```
apps/api/
├── app/
│   ├── main.py          # entrypoint FastAPI (create_app + lifespan)
│   ├── core/            # config, database/RLS, security, storage, email, pagination, entitlements
│   ├── db/              # Base/TenantModel, seeds paket, bootstrap super_admin, helper RLS
│   └── modules/         # 14 domain modules:
│       ├── health/      ├── auth/         ├── users/       ├── invitations/
│       ├── notifications/ ├── subscriptions/ ├── super_admin/ ├── companies/
│       ├── offices/     ├── assets/       ├── depreciation/ ├── borrowings/
│       ├── dashboard/   └── reports/
├── alembic/versions/    # 8 revisi migrasi (20261208_0001 s.d. 20261220_0008)
├── scripts/             # export_openapi, seed_super_admin, seed_dummy_data, run_billing_cycle, run_borrowing_lifecycle
├── tests/               # pytest (unit + integrasi RLS live PostgreSQL)
└── pyproject.toml
```

## RLS & Konteks Tenant

- `get_tenant_db(company_id)` â€” mengeksekusi `set_config('app.current_company_id', â€¦, true)`
  di awal transaksi. `set_config(..., is_local => true)` dipakai (bukan `SET LOCAL`)
  karena `SET` tidak menerima bind parameter dan bentuk ini otomatis di-reset
  saat `COMMIT`/`ROLLBACK`.
- `get_bypass_rls_db()` â€” `app.bypass_rls = 'on'` untuk alur lintas-tenant
  teraudit (login, register, undangan, Super Admin).
- `RLS_POLICY_EXPRESSION` â€” ekspresi policy baku yang dipakai runtime dan
  helper migrasi (`app.db.rls.enable_tenant_rls`).

## Kriptografi Autentikasi (task 1.3)

`app/core/security.py` menyatukan seluruh operasi rahasia:

- `hash_password()` / `verify_password()` â€” **Argon2id** (`argon2-cffi`) dengan
  parameter OWASP yang dipatok eksplisit: 64 MiB memori, 3 iterasi, 4 lane,
  salt 16 byte. Hash rusak/tidak dikenal mengembalikan `False`, bukan 500.
- `create_access_token()` / `decode_access_token()` â€” JWT HMAC (default
  `HS256`) berisi klaim `sub`, `role`, `company_id`, `office_id`, `type`,
  `jti`, `iat`, dan `exp`. Masa berlaku dari
  `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` (default 15 menit). Decode hanya menerima
  algoritma yang di-allow-list (`HS256`/`HS384`/`HS512`), sehingga `alg: none`
  dan algorithm confusion ditolak; token invalid/kedaluwarsa menjadi
  `401 INVALID_TOKEN`.
- `generate_token()` â€” token acak URL-safe (minimal 128 bit, default 256 bit)
  untuk refresh token, verifikasi email, reset password, dan undangan.
- `hash_token()` / `verify_token_hash()` â€” SHA-256 hex (64 karakter, sesuai
  kolom `token_hash`) dan perbandingan constant-time. Token mentah tidak pernah
  disimpan di database.

Konfigurasi terkait ada di `Settings` dan `.env.example`:
`JWT_SECRET_KEY`, `JWT_ALGORITHM`, `JWT_ACCESS_TOKEN_EXPIRE_MINUTES`,
`JWT_REFRESH_TOKEN_EXPIRE_DAYS`.

## Endpoint Autentikasi (task 2.1)

Modul `app/modules/auth/` menyediakan seluruh alur identitas di
`/api/v1/auth/*`. Semua route memakai `get_bypass_rls_db()` karena berjalan
sebelum/ di luar konteks tenant, lalu commit eksplisit sebelum email
dijadwalkan sebagai *background task*.

| Endpoint | Keterangan |
| --- | --- |
| `POST /auth/register` | Bootstrap atomik `companies`, kantor pertama (`is_primary=true`), langganan paket `free`, 4 `asset_categories` default, dan `users` (`company_owner`). Email sudah dicek case-insensitive dan duplikat mengembalikan `409 EMAIL_TAKEN`. |
| `POST /auth/login` | Validasi kredensial + `is_active` + `is_email_verified`, lalu terbitkan Access Token (15 menit) dan Refresh Token. Hash SHA-256 refresh token disimpan di `refresh_tokens`; `last_login_at` diperbarui. |
| `POST /auth/refresh` | Rotasi sekali pakai. Token lama ditandai `revoked_at`/`replaced_by_token_hash`; pemakaian ulang token yang sudah dirotasi/dicabut mengembalikan `401 REFRESH_TOKEN_REUSED` **dan** mencabut seluruh rantai keluarga token. |
| `POST /auth/logout` | Mencabut seluruh keluarga refresh token terkait (idempoten, `204`). |
| `POST /auth/verify-email` | Token sekali pakai dari tabel `auth_tokens`; sukses mengisi `is_email_verified`/`email_verified_at` dan menonaktifkan token verifikasi lain milik user. |
| `GET /auth/verify-email?token=...` | Tautan klik dari email verifikasi. Memverifikasi token sekali pakai dan mengembalikan halaman HTML status (berhasil/kedaluwarsa) dengan tombol deep link `assettrack://login` / `assettrack://verify-email`. |
| `POST /auth/forgot-password` | Selalu menjawab `202` dengan pesan generik (anti-enumerasi). Token reset hanya dibuat untuk akun aktif & terverifikasi. |
| `GET /auth/reset-password?token=...` | Tautan klik dari email reset. Mengembalikan halaman HTML dengan tombol deep link `assettrack://reset-password?token=...` tanpa mengonsumsi token. |
| `POST /auth/reset-password` | Memperbarui hash Argon2id, menandai token terpakai, dan mencabut seluruh refresh token aktif pengguna. |
| `POST /auth/change-password` | Untuk pengguna yang sudah login (Bearer token). Memverifikasi `current_password`, menolak password yang sama (`422 PASSWORD_UNCHANGED`), lalu mencabut seluruh refresh token lain dan menerbitkan pasangan token baru agar perangkat ini tetap masuk. |
| `GET /auth/me` | Profil user (`role`, `company_id`, `office_id`) + metadata perusahaan/kantor dari Access Token Bearer. |

Token sekali pakai (`email_verification`, `password_reset`) disimpan di tabel
`auth_tokens` hanya sebagai SHA-256 (`token_hash`) dengan `expires_at` dan
`used_at`, sehingga tautan yang bocor tidak dapat dipakai ulang. Endpoint
`login`, `forgot-password`, dan `verify-email` memakai rate limit per-IP
(`AUTH_*_RATE_LIMIT`, `AUTH_RATE_LIMIT_WINDOW_SECONDS`) yang mengembalikan
`429 RATE_LIMITED` beserta `retry_after_seconds`.

## RBAC & Dependency Tenant (task 2.2)

Dependency bersama untuk seluruh modul backend ada di
`app/core/dependencies.py` (bukan di modul `auth`) supaya modul lain tidak perlu
mengimpor domain autentikasi:

| Dependency | Keterangan |
| --- | --- |
| `get_current_user` | Memverifikasi Bearer JWT lalu **membaca ulang** `users` dan `companies` pada setiap request. Menolak user yang tidak ada/`is_active=false` (`401 INVALID_TOKEN`), email belum terverifikasi (`401 EMAIL_NOT_VERIFIED`), klaim role/company/office yang tidak lagi cocok dengan database (`401 STALE_TOKEN`), dan perusahaan non-`active` (`401 COMPANY_INACTIVE`). Karena itu penonaktifan user atau suspensi perusahaan langsung berlaku walau access token belum kedaluwarsa. |
| `CurrentUser` | Alias `Annotated[User, Depends(get_current_user)]`. |
| `require_roles(*roles)` | Dependency factory deklaratif. Bila role tidak cocok mengembalikan `403 ROLE_FORBIDDEN` dengan envelope baku dan `details.required_roles`/`current_role`. Mengembalikan user agar satu parameter bisa dipakai untuk guard sekaligus identitas aktor. |
| `assert_office_access(office_id, current_user)` | `company_owner`/`company_admin`/`super_admin` boleh melintasi kantor dalam perusahaan yang sama; `office_admin`/`inventory_manager` hanya boleh mengakses `office_id` miliknya sendiri, selain itu `403 OFFICE_ACCESS_DENIED`. Isolasi antar-perusahaan tetap ditegakkan RLS. |
| `get_current_tenant_db` / `TenantSession` | Session siap pakai yang membuka transaksi dengan `app.current_company_id = current_user.company_id`. `super_admin` (tanpa perusahaan) ditolak `403 TENANT_CONTEXT_REQUIRED` dan harus memakai `get_bypass_rls_db()` yang teraudit. |

Contoh pemakaian:

```python
from app.core.dependencies import CurrentUser, TenantSession, require_roles

@router.get("/company/users")
async def list_users(
    user: Annotated[User, Depends(require_roles(UserRole.COMPANY_OWNER))],
    session: TenantSession,
) -> ...:
    ...
```

`get_tenant_db(company_id)` di `app/core/database.py` tetap tersedia sebagai
helper level rendah, tetapi `company_id`-nya **wajib** berasal dari token yang
sudah diverifikasi â€” jangan pernah dari input klien. Untuk endpoint terotentikasi
gunakan `get_current_tenant_db`/`TenantSession`.

## Manajemen Anggota & Undangan (task 2.3)

Modul `app/modules/users/` dan `app/modules/invitations/` mengelola anggota
perusahaan. Semua endpoint memakai `TenantSession` (kecuali `POST
/invitations/accept` yang berjalan sebelum konteks tenant) dan aturan hierarki
role murni di `app/core/rbac.py`:

| Endpoint | Akses | Keterangan |
| --- | --- | --- |
| `GET /users` | `company_owner`, `company_admin`, `office_admin` | Daftar anggota dengan pagination (maks. 100). `office_admin` otomatis dibatasi ke kantornya; filter `office_id`, `role`, `is_active`, dan `search` tersedia (wildcard `%`/`_` di-escape sebagai karakter literal). |
| `GET /offices` | `company_owner`, `company_admin`, `office_admin` | Direktori kantor untuk picker undangan/ubah role. Aktor perusahaan melihat semua kantor perusahaannya (kantor utama lebih dulu); `office_admin` hanya kantornya. Modul `app/modules/offices/` sengaja read-only; CRUD kantor penuh ada di modul `05-organization-and-offices`. |
| `PATCH /users/{id}/role` | `company_owner`, `company_admin`, `office_admin` | Ubah role + `office_id`. `company_owner` boleh `company_admin`/`office_admin`/`inventory_manager`; `company_admin` hanya `office_admin`/`inventory_manager`; `office_admin` hanya `inventory_manager` di kantornya. Role `company_owner`/`super_admin` tidak pernah dapat diberikan. |
| `PATCH /users/{id}/status` | `company_owner`, `company_admin`, `office_admin` | Aktif/nonaktifkan anggota. Menonaktifkan langsung mencabut seluruh refresh token aktif; access token lama ikut ditolak `get_current_user`. |
| `POST /invitations` | `company_owner`, `company_admin`, `office_admin` | Buat undangan ber-token (SHA-256) dan kirim email via Mailpit setelah commit. `office_id` wajib untuk `office_admin`/`inventory_manager` dan tidak boleh untuk role perusahaan. |
| `POST /invitations/accept` | publik | Terima token sekali pakai, set nama + password, aktifkan akun (`is_email_verified=true`), dan tandai `accepted_at`. Token kedaluwarsa/replay/revoked ditolak `400 INVALID_TOKEN`. |

Aturan penting:

- **Kuota**: sebelum undangan dibuat, sistem mengunci subscription aktif lalu
  menghitung `active users + pending invitations` terhadap `max_users` (kecuali
  `max_users_unlimited`). Bila penuh, respons `403 USER_QUOTA_EXCEEDED` dengan
  `details.limit/used/active_users/pending_invitations`. Menerima undangan yang
  mengisi kursi terakhir tetap diizinkan; user nonaktif tidak dihitung.
  **Re-aktivasi** anggota (`PATCH /users/{id}/status` dengan `is_active: true`)
  juga mengonsumsi kursi dan ditolak `403 USER_QUOTA_EXCEEDED` bila
  `active users + pending invitations` sudah mencapai `max_users`.
- **Anti privilege escalation**: pelanggaran hierarki menghasilkan `403
  ROLE_ESCALATION_FORBIDDEN`; target di luar kantor aktor menghasilkan `403
  OFFICE_ACCESS_DENIED`. `inventory_manager` ditolak `403 ROLE_FORBIDDEN` di
  seluruh endpoint manajemen user/undangan.
- **Single-Company**: email yang sudah memiliki akun tidak bisa diundang ke
  perusahaan lain (`409 EMAIL_TAKEN`). Undangan pending ganda ditolak `409
  INVITATION_PENDING`; undangan kedaluwarsa otomatis di-revoke agar alamat yang
  sama bisa diundang ulang.
- Konfigurasi masa berlaku token: `INVITATION_TOKEN_EXPIRE_DAYS` (default 7).

## Entitlement & Soft Lock (task 2.1)

`app/core/entitlements.py` adalah satu-satunya tempat logika paket dievaluasi.
`EntitlementService` membaca subscription aktif (`active`/`past_due`) beserta
plan-nya, menghitung pemakaian nyata (`offices`, `assets`, `users`), lalu
menyediakan tiga guard:

- `ensure_feature(company_id, feature)` â†’ `403 FEATURE_NOT_AVAILABLE` bila flag
  berbayar (`inter_office_borrowing`, `company_dashboard`, `full_reports`,
  `export_reports`, `email_alerts`) tidak ada di plan.
- `ensure_quota(company_id, resource, adding=1)` â†’ `403
  OFFICE_QUOTA_EXCEEDED`/`ASSET_QUOTA_EXCEEDED`/`USER_QUOTA_EXCEEDED` dengan
  `details.limit/used/upgrade_required` (khusus user ditambah
  `active_users`/`pending_invitations`). Flag `*_unlimited` membuat limit
  `None`.
- `ensure_can_create(company_id, resource)` â†’ menolak semua pembuatan baru
  dengan `403 SUBSCRIPTION_SOFT_LOCKED` saat `soft_locked = true`, lalu tetap
  memeriksa kuota resource tersebut.

`evaluate_soft_lock()` menghitung ulang `subscriptions.soft_locked` (pemakaian
melebihi limit paket) dan menyimpannya, sehingga guard cukup membaca satu kolom.
Pemakaian aset dihitung lewat hook `asset_counter`; selama tabel `assets`
belum ada (modul `06`), hitungannya `0`, dan otomatis membaca baris nyata begitu
model aset terdaftar di `Base.metadata`. `app/core/quota.py` sekarang mendelegasikan
aturan kuota Modul `02` ke service ini tanpa mengubah kode error yang sudah
dipakai klien.

## Payment Adapter & Billing Simulator (task 2.2)

`app/modules/subscriptions/payments.py` memisahkan provider pembayaran dari
logika billing:

- `PaymentProviderAdapter` mendefinisikan `create_checkout(invoice)` dan
  `handle_callback(payload)`.
- `InternalSimulatorAdapter` (provider `internal_simulator`) mengembalikan
  referensi deterministik `SIM-<invoice_id>` tanpa jaringan, sehingga checkout
  yang diulang tidak menggandakan transaksi.
- Callback dinormalisasi ke `PaymentOutcome.succeeded|failed` dengan
  `invoice_id`, `external_reference`, dan `occurred_at`; payload tidak lengkap,
  provider lain, atau outcome tak dikenal ditolak `422
  INVALID_PAYMENT_CALLBACK`.
- `simulate(invoice, success=...)` membentuk payload yang sama dengan webhook
  nyata, jadi tombol simulator dan gateway produksi melewati state machine
  billing yang sama.

## Endpoint Subscription (task 2.3)

Modul `app/modules/subscriptions/` mengekspos `/api/v1/subscriptions/*`:

| Endpoint | Akses | Keterangan |
| --- | --- | --- |
| `GET /subscriptions/plans` | semua user terautentikasi | Tiga tier aktif (`free`, `pro`, `enterprise`) beserta harga, kuota, flag `*_unlimited`, dan fitur berbayar. |
| `GET /subscriptions/current` | semua user tenant | Paket aktif, status, periode, `grace_period_ends_at`, `soft_locked`, paket downgrade terjadwal, dan meter pemakaian `offices`/`assets`/`users`. |
| `POST /subscriptions/checkout` | `company_owner` | Upgrade ke paket lebih mahal: membuat invoice `pending` + checkout simulator. Paket belum berubah sampai callback sukses. |
| `POST /subscriptions/simulate-callback` | `company_owner` | `{"invoice_id","outcome":"success"|"failed"}`. Sukses â†’ invoice `paid`, paket aktif langsung, periode baru 30 hari, Soft Lock dievaluasi ulang. Gagal â†’ invoice `failed`, paket tetap. Replay outcome yang sama idempoten; outcome berbeda `409 INVOICE_NOT_PENDING`. |
| `POST /subscriptions/downgrade` | `company_owner` | Menjadwalkan paket lebih murah pada `current_period_end`; paket lama tetap aktif sampai evaluator task 2.4 berjalan. |
| `POST /subscriptions/cancel` | `company_owner` | Menjadwalkan turun ke `free` pada akhir periode (perpanjangan berhenti). |
| `GET /subscriptions/invoices` | `company_owner`, `company_admin` | Riwayat invoice terbaru lebih dulu dengan `limit`/`offset` (maks. 100). |

Aturan tambahan: paket sama â†’ `409 PLAN_UNCHANGED`; target lebih murah di
endpoint checkout â†’ `422 NOT_AN_UPGRADE`; target lebih mahal di endpoint
downgrade â†’ `422 NOT_A_DOWNGRADE`; periode belum punya tanggal akhir saat
menjadwalkan downgrade/cancel â†’ `409 BILLING_PERIOD_MISSING`.
`company_admin` hanya baca, seluruh mutasi billing ditolak `403 ROLE_FORBIDDEN`.
Event pembayaran memakai interface `NotificationDispatcher` dengan implementasi
no-op sampai dispatcher Modul `03` disambungkan di Part B.

## Siklus Billing & Grace Period (task 2.4)

`app/modules/subscriptions/billing_cycle.py` adalah satu pass evaluator yang
dipanggil oleh worker/cron harian (`scripts/run_billing_cycle.py`, memakai
sesi bypass-RLS karena berjalan lintas tenant):

| Kondisi | Aksi |
| --- | --- |
| `past_due` dan `grace_period_ends_at <= now` | Turun ke paket `Free`, hapus grace & jadwal downgrade, lalu hitung ulang `soft_locked`. Data tidak dihapus. |
| `active`, `current_period_end <= now`, ada `pending_downgrade_plan_id` | Aktifkan paket terjadwal (downgrade atau `Free` karena cancel), mulai periode baru 30 hari bila paket berbayar, lalu hitung ulang `soft_locked`. |
| Lainnya | Tidak disentuh. |

- `begin_past_due(company_id)` memindahkan langganan berbayar ke `past_due`
  dengan `grace_period_ends_at = now + 7 hari`; entitlement tetap berlaku
  selama masa tenggang. Memanggil ulang tidak menggeser tenggat.
- Grace expiry diproses lebih dulu daripada downgrade terjadwal pada hari yang
  sama (perpanjangan sudah gagal â†’ perusahaan berakhir di `Free`).
- Baris dikunci `FOR UPDATE SKIP LOCKED` sehingga dua worker tidak menerapkan
  transisi yang sama dua kali; evaluator idempoten dan bisa dijalankan berulang.
- Waktu dapat diinjeksi (`now=`) untuk test dan akselerator waktu Part B.

Contoh penjadwalan harian (dari `apps/api`):

```powershell
python scripts/run_billing_cycle.py
```
## Notification Dispatcher (task 2.1)

`app/core/notifications.py` adalah satu-satunya jalur pembuatan notifikasi bagi
modul domain (`04`, `06`, `08`). Pemanggil mengirim satu `NotificationEvent`
(tipe, judul, isi, `reference_type`/`reference_id`, penerima) ke
`NotificationDispatcher`, yang meneruskannya ke channel terpasang:

- `InAppChannel` menyimpan baris belum dibaca ke tabel `notifications` memakai
  sesi pemanggil. Channel hanya `flush()`, tidak `commit()`, sehingga operasi
  domain dan notifikasi tetap satu transaksi.
- `EmailChannel` mengirim lewat `EmailAdapter` (Mailpit/SMTP). Bila
  `BackgroundTasks` tersedia, pengiriman dijadwalkan setelah response/commit
  sehingga kegagalan SMTP tidak membatalkan tulisan domain.
- Email operasional/billing hanya dikirim bila paket aktif memiliki entitlement
  `email_alerts` (`Pro`/`Enterprise`). Email autentikasi
  (`NotificationCategory.AUTH`) melewati pengecekan tersebut di semua paket.

## Pusat Notifikasi In-App (task 2.2)

Modul `app/modules/notifications/` menyediakan inbox per pengguna. Semua
endpoint memerlukan Bearer token dan `TenantSession`, sehingga RLS tenant
membatasi data ke perusahaan pengguna; query juga memfilter `company_id` +
`user_id` secara eksplisit sebagai pertahanan berlapis.

| Endpoint | Keterangan |
| --- | --- |
| `GET /notifications` | Daftar notifikasi milik pengguna saat ini, terbaru lebih dulu. Mendukung `limit`/`offset` (`PaginationParams`, maks. 100) dan filter `is_read`. |
| `GET /notifications/unread-count` | `{ "unread_count": n }` untuk badge notifikasi belum dibaca. |
| `PATCH /notifications/{id}/read` | Tandai satu notifikasi sebagai dibaca (idempoten, mengisi `read_at`). Notifikasi milik pengguna lain atau yang tidak ada menghasilkan `404 NOTIFICATION_NOT_FOUND`. |
| `POST /notifications/read-all` | Tandai seluruh notifikasi belum dibaca milik pengguna; mengembalikan `{ "updated": n }` (0 bila tidak ada perubahan). |

Integrasi test live ada di `tests/test_notifications.py` dan mencakup isolasi
antar-pengguna/tenant, pagination + filter, idempotensi mark-read, dan
mark-all-read yang tidak menyentuh inbox pengguna lain.

## Validasi Kondisi vs Status Aset (task 2.1)

`app/modules/assets/condition_status.py` memusatkan state machine PRD Bagian 13
agar CRUD aset, alur peminjaman, dan importer tidak pernah menulis kombinasi
`condition`/`operational_status` yang bertentangan. Endpoint aset (task 2.2)
memakai `ConditionStatusValidator.resolve()` untuk edit dan `validate_create()`
untuk aset baru; keduanya mengembalikan `AssetStatusDecision` (pasangan final
yang harus disimpan).

| Aturan | Perilaku |
| --- | --- |
| `damaged`/`under_repair` + `available` | Ditolak `422 ASSET_CONDITION_STATUS_INVALID`. |
| `under_repair` + `borrowed` | Ditolak `422 ASSET_CONDITION_STATUS_INVALID` (matriks Bagian 13). |
| Aset `available` dilaporkan `damaged`/`under_repair` | `operational_status` otomatis menjadi `under_maintenance` (`auto_maintenance=true`). |
| Aset `borrowed` diubah manual menjadi `available` | Ditolak `409 ASSET_BORROWED_RETURN_REQUIRED`; pengembalian wajib lewat alur peminjaman. |
| Set/reaktivasi `retired`/`lost` oleh `inventory_manager` | Ditolak `403 ASSET_TERMINAL_STATUS_FORBIDDEN`; hanya `office_admin`, `company_admin`, `company_owner`. |
| `damaged` + `borrowed` (inspeksi pengembalian) | Diizinkan; status tetap `borrowed` sampai check-in. |

Unit test murni tanpa database ada di `tests/test_asset_condition_status.py`
(33 kasus) dan mencakup pembuatan aset, transisi otomatis, penolakan 409/422,
serta matriks role status terminal.

## CRUD Aset Tetap (task 2.2)

`app/modules/assets/service.py` mengimplementasikan registry aset dengan
scope tenant + kantor. Semua endpoint memakai `TenantAssetActor` (owner,
company admin, office admin, inventory manager) dan `TenantSession` yang
membatasi data lewat RLS.

| Endpoint | Keterangan |
| --- | --- |
| `GET /assets` | Daftar aset dengan `search` (kode, nama, serial, merek, model), filter `home_office_id`, `current_office_id`, `category_id`, `condition`, `operational_status`, `include_archived`, serta `limit`/`offset`. |
| `POST /assets` | Membuat aset baru. Menjalankan `EntitlementService.ensure_can_create(company_id, "assets")` (kuota `max_assets` + Soft Lock), memvalidasi kantor/kategori, dan mencatat `ASSET_CREATED`. |
| `GET /assets/{asset_id}` | Detail aset lengkap dengan nama kantor/kategori dan snapshot penyusutan straight-line pro-rata harian. |
| `PATCH /assets/{asset_id}` | Update parsial atribut/finansial/kondisi/status lewat `ConditionStatusValidator`; perubahan tercatat sebagai `ASSET_UPDATED` dan/atau `ASSET_CONDITION_STATUS_CHANGED`. |
| `DELETE /assets/{asset_id}` | Soft archive (`archived_at`) dan log `ASSET_ARCHIVED`; aset `borrowed` ditolak `409 ASSET_BORROWED_CANNOT_ARCHIVE`. |

Aturan tambahan:

- `current_office_id` selalu diisi sama dengan `home_office_id` saat aset dibuat.
- `asset_code` dibuat otomatis `AST-{OFFICE_CODE}-{4_DIGIT_SEQ}` bila kosong;
  kode manual dinormalisasi ke huruf besar dan konflik dengan aset aktif
  menghasilkan `409 ASSET_CODE_TAKEN`.
- `qr_payload` selalu `assettrack://assets/{asset_id}`.
- `office_admin`/`inventory_manager` hanya dapat membuat aset di kantornya dan
  hanya melihat/mengubah aset yang `home_office_id` atau `current_office_id`-nya
  kantor tersebut.
- Untuk aset `is_depreciable=true`, `purchase_date`, `purchase_price`, dan
  `useful_life_months` wajib diisi (`422 ASSET_DEPRECIATION_FIELDS_REQUIRED`);
  nilai residu tidak boleh melebihi harga perolehan.
- URL foto diisi oleh endpoint task 2.3; `GET /assets` mengembalikan
  `primary_photo_url` dan `GET /assets/{asset_id}` mengembalikan seluruh
  `photos` beserta presigned URL.

Test live ada di `tests/test_assets.py` (22 kasus) dan mencakup kuota/Soft Lock,
scope kantor, isolasi tenant, auto code, filter/pagination, soft archive,
transisi kondisi/status, penyusutan, activity log, serta acceptance Part A1
(task 4.1).

## Foto Aset (task 2.3)

`POST /assets/{asset_id}/photos` dan `DELETE /assets/{asset_id}/photos/{photo_id}`
mengelola maksimal 5 foto per aset di object storage S3/MinIO. Adapter
`S3Storage` diakses lewat dependency `get_storage` agar test dapat menggantinya
dengan `FakeStorage` tanpa MinIO.

| Aturan | Perilaku |
| --- | --- |
| Format file | Hanya JPEG/PNG/WebP. Tipe ditentukan dari **magic bytes**, bukan ekstensi atau `Content-Type` klien; file lain ditolak `422 ASSET_PHOTO_INVALID_TYPE`. |
| Ukuran file | Maksimal `5 MB` (`5242880` byte); file lebih besar ditolak `413 ASSET_PHOTO_TOO_LARGE`. |
| Jumlah foto | Maksimal 5 foto per aset; unggahan ke-6 ditolak `409 ASSET_PHOTO_LIMIT_REACHED`. |
| Object key | `{company_id}/assets/{asset_id}/{uuid}.{jpg\|png\|webp}` dengan `Content-Type` hasil deteksi magic bytes. |
| Response | Metadata foto + `url` presigned. `GET /assets/{asset_id}` mengembalikan semua `photos` dan `primary_photo_url`; `GET /assets` mengisi `primary_photo_url` tiap item. |
| Hapus | Objek S3 dihapus lebih dulu, lalu row `asset_photos`; foto milik aset lain atau tidak ada → `404 ASSET_PHOTO_NOT_FOUND`. |
| Aset arsip | Unggah/hapus foto pada aset dengan `archived_at` terisi ditolak `409 ASSET_ARCHIVED`. |
| Scope | Scope kantor (`office_admin`/`inventory_manager`) dan isolasi tenant sama dengan CRUD aset. |
| Storage gagal | Kegagalan S3/MinIO dikembalikan sebagai `502 STORAGE_UNAVAILABLE`. |

Test live ada di `tests/test_asset_photos.py` (11 kasus) dan mencakup unggah
JPEG/PNG/WebP, magic bytes yang mengalahkan nama/`Content-Type` palsu, batas
ukuran tepat 5 MB dan di atasnya, batas 5 foto, hapus objek + row, presigned URL
di detail/list, scope kantor, isolasi tenant, serta penolakan pada aset arsip.

## Activity Log Aset Append-Only (task 2.4)

`app/modules/assets/activity_log.py` menjadi satu-satunya penulis tabel
`asset_activity_logs`. Modul ini hanya menyediakan `record_activity()` (insert)
dan `list_activity_logs()` (read); tidak ada helper update maupun delete.

| Aksi | Kapan dicatat | `old_values` / `new_values` |
| --- | --- | --- |
| `ASSET_CREATED` | Aset baru disimpan | `new_values`: snapshot atribut aset |
| `ASSET_UPDATED` | PATCH mengubah atribut selain kondisi/status | hanya field yang berubah |
| `ASSET_CONDITION_STATUS_CHANGED` | PATCH mengubah `condition`/`operational_status` | kondisi & status final |
| `ASSET_PHOTO_ADDED` | Foto berhasil diunggah | `new_values`: `photo_id`, `object_key`, `content_type`, `file_size_bytes`, `sort_order` |
| `ASSET_PHOTO_DELETED` | Foto dihapus | `old_values`: metadata foto yang dihapus |
| `ASSET_ARCHIVED` | Aset diarsipkan (soft delete) | — |

`GET /assets/{asset_id}/activity-logs?limit=&offset=` mengembalikan envelope
pagination standar, urut terbaru dulu, dengan `actor_user_id` dan `actor_name`.
Endpoint ini hanya `GET`; `PATCH`/`DELETE` ke path tersebut mengembalikan `405`.
Akses memakai scope kantor dan isolasi tenant yang sama dengan detail aset, dan
riwayat aset yang sudah diarsipkan tetap dapat dibaca.

Test live ada di `tests/test_asset_activity_logs.py` (8 kasus) dan mencakup log
create/update/kondisi/arsip, log upload/hapus foto, atribusi aktor, pagination
terbaru-dulu, endpoint read-only, scope kantor, dan isolasi tenant.

## Acceptance Test Modul 06 Part A1 (task 4.1)

`tests/test_assets.py` memuat kasus acceptance untuk scope Part A1:

- AC-02 untuk kondisi `damaged` maupun `under_repair`: aset `available`
  otomatis menjadi `under_maintenance`, dan permintaan status `available`
  ditolak `422 ASSET_CONDITION_STATUS_INVALID`.
- `inventory_manager` ditolak `403 ASSET_TERMINAL_STATUS_FORBIDDEN` saat
  mencoba menetapkan `retired` atau `lost`.
- Batas kantor `office_admin` berlaku pada create/list/detail/update/archive.
- Upload foto menolak file non-gambar/magic bytes palsu (`422`), file di atas
  5 MB (`413`), dan foto ke-6 (`409`) memakai `FakeStorage`.

AC-01 (isolasi lookup QR lintas tenant) tetap menjadi scope Part B (Dev 3).

## Format Error & Pagination

Semua error API memakai envelope baku:

```json
{"error": {"code": "VALIDATION_ERROR", "message": "Data yang dikirim tidak valid.", "details": {"fields": [{"field": "limit", "message": "â€¦", "type": "less_than_equal"}]}}}
```

Handler terpasang via `install_error_handlers(app)`: `AppError` (dan turunannya
`NotFoundError`, `ValidationFailedError`, `ForbiddenError`, dst.),
`HTTPException`, `RequestValidationError` (422), dan error tak terduga (500).

Pagination: gunakan dependency `pagination_params` â†’ `PaginationParams`
(`limit` 1â€“100, `offset` â‰¥ 0) dan kembalikan `PaginatedResponse[T]`.
`limit > 100` ditolak dengan 422.

## Storage, Email & Health

- `app/core/storage.py` â€” `S3Storage` (aioboto3): `upload`, `delete`,
  `presigned_get_url`, `healthcheck`. Konfigurasi `S3_*` di `.env`.
- `app/core/email.py` â€” `EmailAdapter` (aiosmtplib): `send`, `send_safe`
  (menelan error & log), `healthcheck`. Konfigurasi `SMTP_*` (Mailpit lokal).
  Kirim email **setelah** transaksi bisnis commit agar kegagalan SMTP tidak
  me-rollback data.
- `GET /api/v1/health` â€” `200 OK` bila PostgreSQL & MinIO sehat, `503` (status
  `degraded`) bila salah satu komponen down, dengan detail per komponen.
  Respons dideklarasikan sebagai model Pydantic (`app/modules/health/schemas.py`)
  sehingga masuk ke `/openapi.json` dan tipe TypeScript mobile.

### Ekspor skema OpenAPI

```bash
cd apps/api
.venv/bin/python scripts/export_openapi.py -o openapi.json   # Windows: .venv\Scripts\python
.venv/bin/python scripts/export_openapi.py                   # JSON ke stdout
```

Tidak butuh server/DB/Docker: skema dibangun dari definisi route. Dipakai oleh
`npm run generate:api-client` (task `3.3`) untuk menghasilkan
`packages/api-client/src/generated/schema.d.ts`.

### Integration test RLS (fondasi)

`tests/test_rls_integration.py` menguji isolasi tenant langsung di PostgreSQL
memakai dua URL terpisah (butuh PostgreSQL yang sudah punya role `app_user`):

```bash
export TEST_DATABASE_URL="postgresql+asyncpg://app_user:...@localhost:5432/asset_track"
export TEST_MIGRATION_DATABASE_URL="postgresql+asyncpg://postgres:...@localhost:5432/asset_track"
.venv/bin/python -m pytest tests/test_rls_integration.py -v
```

PowerShell (nilai diambil dari `.env` repo):

```powershell
$env:TEST_DATABASE_URL=$env:DATABASE_URL
$env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
.venv\Scripts\python -m pytest tests/test_rls_integration.py -v
```

Yang diverifikasi (7 test):

- role runtime benar-benar `app_user` (`rolsuper=false`, `rolbypassrls=false`)
  dan tabel uji memakai `ENABLE` + `FORCE ROW LEVEL SECURITY`;
- `tenant_session()` hanya mengembalikan baris milik perusahaan aktif, dan ID
  milik perusahaan lain tidak bisa dibaca/diubah (0 baris);
- dua request berurutan dengan **satu koneksi pool** (`pool_size=1`) memakai
  backend pid yang sama, tetapi `app.current_company_id` sudah kosong di
  transaksi berikutnya â€” `set_config(..., is_local => true)` ter-reset saat
  `COMMIT`;
- `bypass_rls_session()` melihat semua tenant dan flag-nya juga ter-reset;
- transaksi tanpa konteks tidak melihat baris apa pun dan ditolak saat menulis
  (RLS `WITH CHECK`).

Test memakai helper produksi (`tenant_session`, `bypass_rls_session`,
`RLS_POLICY_EXPRESSION`) dan hanya mengganti factory session ke engine uji, jadi
perilaku `set_config`/lifecycle transaksi yang diuji identik dengan runtime.
URL `postgresql+psycopg://` dari `MIGRATION_DATABASE_URL` otomatis diubah ke
asyncpg. Tanpa kedua environment variable tersebut, seluruh test di-skip
sehingga `pytest` biasa tetap bisa jalan tanpa database.

### Acceptance test Modul 02 (task 4.1)

Seluruh skenario issue #39 dijalankan sebagai integration test di PostgreSQL
scratch yang dimigrasikan ke `head` untuk setiap test (lihat `tests/conftest.py`
dan fixture `auth` di `tests/test_auth_endpoints.py`). SMTP diganti adapter
in-memory, sehingga tidak perlu Mailpit.

| Skenario | Test utama |
|---|---|
| Registrasi atomik + email duplikat | `test_register_bootstraps_tenant_and_sends_verification`, `test_register_rejects_duplicate_email_case_insensitively` |
| Login, rotasi refresh, reuse, logout, reset password mencabut sesi | `test_refresh_rotates_and_detects_reuse`, `test_logout_revokes_the_whole_rotated_family`, `test_reset_password_revokes_sessions_and_rotates_hash`, `test_reset_password_revokes_every_refresh_token_family` |
| Kuota `max_users` Free Tier + undangan tertunda | `test_free_plan_user_quota_rejects_fourth_seat`, `test_reactivation_rejected_when_quota_full`, `test_free_plan_quota_counts_only_active_users` |
| `office_id` wajib & penolakan lintas kantor | `test_office_scoped_invitations_require_an_office`, `test_office_scoped_invitation_requires_office`, `test_office_admin_only_sees_and_manages_own_office`, `test_rbac_dependencies.py` |
| AC-08 anti-privilege escalation | `test_inventory_manager_is_forbidden_everywhere`, `test_company_admin_cannot_manage_owner_or_peer`, `test_office_admin_only_sees_and_manages_own_office`, `test_ac08_super_admin_is_rejected_by_tenant_management_endpoints` |
| User nonaktif langsung ditolak | `test_deactivated_user_is_blocked_immediately`, `test_deactivation_revokes_sessions_and_reactivation_restores` |

Jalankan seluruh suite (dari `apps/api`):

```powershell
$env:TEST_DATABASE_URL="postgresql+asyncpg://app_user:...@localhost:5432/asset_track"
$env:TEST_MIGRATION_DATABASE_URL="postgresql+psycopg://postgres:...@localhost:5432/asset_track"
.venv\Scripts\python -m pytest -q
```

Tanpa kedua environment variable tersebut test live di-skip, sehingga `pytest`
biasa tetap dapat dijalankan tanpa database.

### Acceptance test Modul 03 (task 4.1)

`tests/test_notifications_acceptance.py` memverifikasi keandalan dispatcher,
isolasi tenant, dan kepatuhan entitlement memakai database scratch yang sama.
Test ini membutuhkan kedua environment variable live di atas; tanpa
`TEST_DATABASE_URL` pemeriksaan RLS sebagai role runtime di-skip.

| Skenario | Test utama |
|---|---|
| Dispatcher membuat baris In-App yang langsung terlihat di API, unread-count, lalu mark-read | `test_dispatcher_writes_an_unread_row_visible_through_the_api` |
| Mark-read menolak notifikasi milik pengguna lain (satu perusahaan) dan tenant lain | `test_mark_read_rejects_another_users_notification`, `test_mark_read_rejects_another_tenants_notification` |
| Endpoint inbox menolak request tanpa Bearer token | `test_mark_read_requires_authentication` |
| `unread-count` hanya menghitung baris milik pengguna saat ini | `test_unread_count_ignores_other_users_and_tenants` |
| `mark-all-read` tidak menyentuh inbox rekan satu kantor maupun tenant lain | `test_mark_all_read_only_touches_the_current_users_inbox` |
| PostgreSQL RLS (`app_user`, `NOBYPASSRLS`) menyembunyikan baris tenant lain, menolak update lintas tenant, dan hanya terbuka lewat konteks bypass | `test_notifications_are_isolated_by_postgres_rls` |
| Paket Free hanya In-App; Pro/Enterprise mengantrekan email operasional; email auth tetap terkirim di Free | `test_free_tier_keeps_the_operational_email_suppressed`, `test_paid_tier_sends_the_operational_email`, `test_authentication_email_bypasses_the_entitlement_on_free` |

### Verifikasi email autentikasi live (task 4.2)

Pytest di atas memakai adapter email in-memory. Untuk membuktikan email benar-
benar terkirim lewat SMTP/API Mailpit, jalankan skrip verifikasi dari root repo
setelah `docker compose up -d --wait` dan API hidup:

```bash
npm run verify:auth-emails
```

Skrip membuat satu perusahaan percobaan lalu memverifikasi tiga skenario wajib:
registrasi â†’ email verifikasi â†’ token â†’ login; forgot password â†’ email reset â†’
token â†’ sesi lama `401` â†’ login kata sandi baru; serta undangan anggota â†’ email
â†’ `POST /invitations/accept` â†’ login anggota baru. Rincian opsi dan prasyarat
ada di [`README.md` root](../../README.md#verifikasi-email-autentikasi-modul-02-task-42).

### Verifikasi end-to-end fondasi (modul 01, task 4.2)

Skrip `scripts/verify-foundation.mjs` (root repo) memverifikasi kesiapan
infrastruktur yang sedang berjalan:

```bash
# 1. nyalakan seluruh layanan + tunggu healthy
docker compose up -d --wait
# 2. jalankan API di terminal lain
npm run dev:api
# 3. verifikasi
npm run verify:foundation
```

Pemeriksaannya:

1. `docker compose ps` â€” `postgres`, `minio`, `mailpit`, `redis` `running` +
   `healthy`, dan `minio-init` exit `0`;
2. `GET /api/v1/health` â€” `200 OK`, `status=ok`, `database=ok`, `storage=ok`;
3. `GET /api/v1/<rute-tidak-ada>` â€” `404` dengan envelope baku;
4. `pytest tests/test_errors_pagination.py` â€” envelope `422` dan penolakan
   `limit > 100`.

Tanpa Docker, gunakan `npm run verify:foundation -- --skip-docker`; tanpa API
yang berjalan, pemeriksaan HTTP akan gagal dengan pesan yang jelas. Skrip tidak
mengubah container â€” ia hanya membaca kondisi yang ada.

## Setup

```bash
cd apps/api
py -3.12 -m venv .venv
# Windows: .venv\Scripts\python -m pip install -e ".[dev]"
# POSIX:   .venv/bin/python -m pip install -e ".[dev]"
```

## Menjalankan

Dari root repo: `npm run dev:api` (lintas OS, lihat `scripts/run-api.mjs`).
Atau langsung:

```bash
cd apps/api
.venv/bin/python -m uvicorn app.main:app --reload   # Windows: .venv\Scripts\python
```

## Migrasi (Alembic)

Migrasi memakai role owner/migration (`MIGRATION_DATABASE_URL`), bukan `app_user`.

```bash
cd apps/api
.venv/bin/python -m alembic revision -m "init"     # buat revisi
.venv/bin/python -m alembic upgrade head           # terapkan
.venv/bin/python -m alembic check                  # bandingkan model vs DB
```

Revisi pertama (`20261208_0001`) membuat enum `user_role`, tabel
`subscription_plans` (dengan seed paket `free`/`pro`/`enterprise`), `companies`,
`offices`, `asset_categories`, `subscriptions`, `users`, `refresh_tokens`, dan
`user_invitations`. Skema didefinisikan oleh ORM di `app/db/models.py`; seed
paket ada di `app/db/seeds.py` (`SUBSCRIPTION_PLANS`, dan
`DEFAULT_ASSET_CATEGORIES` untuk 4 kategori default per perusahaan).

`alembic/env.py` mengimpor `app.db.models` sehingga `target_metadata` berisi
seluruh skema dan `alembic check` melaporkan "No new upgrade operations
detected." setelah `upgrade head`. URL yang sudah di-set di konfigurasi Alembic
(dipakai test skema untuk database scratch) tidak ditimpa settings.

Revisi kedua (`20261208_0002`) mengaktifkan `ENABLE` + `FORCE ROW LEVEL SECURITY`
dan policy `tenant_isolation_policy` pada `offices`, `asset_categories`,
`subscriptions`, dan `user_invitations`. `users`/`refresh_tokens` sengaja tidak
di-RLS karena login/refresh berjalan sebelum konteks tenant ada; alur lintas
tenant memakai `bypass_rls_session()`. Constraint
`ck_users_role_company_office`, `ck_user_invitations_role_office`, dan
`ck_user_invitations_no_super_admin` menolak kombinasi role/company/office yang
tidak valid (`office_id` wajib untuk `office_admin`/`inventory_manager`, `NULL`
untuk level company/platform; `company_id` hanya `NULL` untuk `super_admin`).

Revisi ketiga (`20261208_0003`) menambahkan tabel `auth_tokens` untuk token
verifikasi email dan reset password. Seperti `users`/`refresh_tokens`, tabel ini
tidak memakai RLS karena dipakai sebelum konteks tenant ada; token disimpan
sebagai hash SHA-256 dengan `expires_at` dan `used_at` (sekali pakai).

Revisi keempat (`20261215_0004`) menambahkan kolom `soft_locked` pada tabel
`subscriptions` sebagai penanda penguncian lunak (soft lock) untuk pengamanan
langganan; nilainya default `false`.

Revisi kelima (`20261215_0005`) menambahkan tabel `notifications` untuk pusat
notifikasi In-App per pengguna (`id`, `company_id`, `user_id`, `type`, `title`,
`body`, `reference_type`, `reference_id`, `is_read`, `read_at`, `created_at`).
Tabel ini memakai RLS tenant (`enable_tenant_rls("notifications")`) dan index
komposit `ix_notifications_user_id_is_read_created_at`
(`user_id`, `is_read`, `created_at`). Model ORM-nya adalah
`app.db.models.Notification` (`TenantModel`).

### Seed akun awal super_admin (task 1.2)

Setelah `alembic upgrade head`, buat akun platform `super_admin` dengan CLI
idempoten berikut (dijalankan dari `apps/api`):

```powershell
.venv\Scripts\python scripts/seed_super_admin.py `
  --email admin@assettrack.id `
  --password 'Rahasia123' `
  --name 'Super Admin'
```

CLI memakai `DATABASE_URL` (role runtime) dan selalu memverifikasi seed tiga
paket (`free`, `pro`, `enterprise`) terhadap matriks PRD Bagian 18 sebelum
menyentuh tabel `users`. Akun dibuat dengan `company_id`/`office_id` `NULL`,
role `super_admin`, serta email terverifikasi; menjalankan ulang perintah yang
sama tidak membuat duplikat dan hanya memulihkan state (nama, status aktif,
verifikasi email, atau password bila berbeda). Bila email sudah dipakai akun
tenant, CLI berhenti dengan error dan tidak melakukan eskalasi role. Bila ada
baris/kuota/flag paket yang menyimpang dari `app/db/seeds.py`, CLI juga berhenti
dengan daftar field yang tidak cocok agar limit EntitlementGuard tidak salah.

### Test migrasi RLS tenant (task 1.2)

`tests/test_tenant_rls_migration.py` menerapkan seluruh rantai migrasi ke
database scratch PostgreSQL, lalu memeriksa policy RLS, perilaku constraint
untuk setiap kombinasi role, dan `downgrade` yang menghapus policy:

```powershell
$env:TEST_MIGRATION_DATABASE_URL=$env:MIGRATION_DATABASE_URL
.venv\Scripts\python -m pytest tests/test_tenant_rls_migration.py -v
```

Tanpa `TEST_MIGRATION_DATABASE_URL` test live di-skip; satu test statis tetap
memastikan model ORM menandai tabel tenant dengan `__rls__ = True`. Kontrak skema
`notifications` (kolom, index komposit, RLS, dan downgrade) juga diuji di
`tests/test_notifications_schema.py`.

### Revisi Migrasi Lanjutan (0006–0008)

| Revisi | Modul | Ringkasan Skema |
| --- | --- | --- |
| `20261215_0006_subscription_billing_schema.py` | Modul 04 | Kolom siklus billing (`grace_period_ends_at`, `pending_downgrade_plan_id`), tabel `invoices` + RLS tenant |
| `20261216_0007_assets_schema.py` | Modul 06 | Tabel `assets`, `asset_photos`, dan `asset_activity_logs` (*append-only* via trigger DB) + RLS tenant |
| `20261220_0008_borrowing_schema.py` | Modul 08 | Tabel `borrowing_requests`, `borrowing_items` (partial unique lock `uq_borrowing_items_active_asset`), `borrowing_extensions` + RLS tenant |

### Modul Domain Lanjutan (04–09) & Skrip CLI

- **Langganan & Super Admin** (`subscriptions/`, `super_admin/`): entitlement guard (`EntitlementService`), simulator checkout/pembayaran invoice, evaluasi Soft Lock & Grace Period 7 hari, serta konsol Super Admin lintas tenant.
- **Perusahaan, Kantor, Aset & Penyusutan** (`companies/`, `offices/`, `assets/`, `depreciation/`): profil perusahaan, kategori aset dinamis, kuota kantor, CRUD aset + foto S3/MinIO, pemisahan kondisi fisik vs status operasional, QR lookup terisolasi tenant, serta kalkulator penyusutan *Straight-Line* pro-rata harian.
- **Peminjaman Antarkantor** (`borrowings/`): pengajuan multi-aset, persetujuan atomik (`SELECT ... FOR UPDATE ORDER BY asset_id`) dengan auto-reject konflik, handover/confirm receive, perpanjangan, pengembalian parsial & inspeksi kondisi, serta penghentian penyusutan otomatis saat aset `lost`.
- **Dashboard & 10 Laporan** (`dashboard/`, `reports/`): metrik *Office Dashboard* & *Company Dashboard* (dengan disclaimer penyusutan), serta 10 jenis laporan (`JSON` preview, ekspor `CSV`, dan PDF landscape A4 via **ReportLab** dengan gating Free/Paid Tier dan isolasi kantor `office_admin`).

Skrip CLI di `apps/api/scripts/` (jalankan dari `apps/api`):

```powershell
.venv\Scripts\python scripts/seed_dummy_data.py        # seed idempoten 2 tenant QA (Pro & Free), 9 user, 12 aset, 4 borrowing, 2 invoice
.venv\Scripts\python scripts/run_billing_cycle.py      # evaluasi Grace Period 7 hari & scheduled downgrade
.venv\Scripts\python scripts/run_borrowing_lifecycle.py # tandai expired/overdue & kirim reminder H-1/H-0
.venv\Scripts\python scripts/export_openapi.py         # ekspor /openapi.json tanpa menyalakan server
```
