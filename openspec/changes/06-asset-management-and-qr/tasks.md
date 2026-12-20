# Tasks

> **Jadwal Paralel (4 Developer + Schema-First)**:
>
> - **Wave 2 · Phase 0 (Schema-First Freeze)**: Task `1.1`–`1.2` (migrasi `0007`, ORM `Asset`/`AssetPhoto`/`AssetActivityLog`, RLS, indexes), Pydantic schemas + typed router skeletons `/api/v1/assets/*`, & `packages/api-client` codegen.
> - **Part A1 (Wave 2 — Dev 1)**: Task `2.1`–`2.4` dan `4.1` bagian `AC-02`/kuota/upload (Backend Core Assets + MinIO + Activity Logs).
> - **Part A2 (Wave 2 — Dev 4)**: Task `3.1`–`3.3` dan unit test validasi Zod (Mobile Asset List, Add/Edit Form, Asset Detail + QR preview/share).
> - **Part B (Wave 2 — Dev 3)**: Task `2.5` (`GET /api/v1/assets/by-qr/{payload}`), `3.4` (QR Code Scanner `scan.tsx` via QR FAB), dan `4.1` bagian `AC-01` (isolasi lookup QR lintas tenant).

## 1. Database Schema (`apps/api`) — `[Part A · Wave 2 · Dev 1]`

- [x] 1.1 Buat migrasi Alembic untuk tabel `assets`, `asset_photos`, `asset_activity_logs` beserta enum `asset_condition` dan `asset_operational_status`
- [x] 1.2 Tambahkan RLS policy pada ketiga tabel, partial unique index `UNIQUE(company_id, asset_code) WHERE archived_at IS NULL`, `UNIQUE(qr_payload)`, dan composite indexes

## 2. Backend Services & Endpoints (`apps/api`) — `[Part A: 2.1–2.4 · Dev 1 | Part B: 2.5 · Dev 3]`

- [x] 2.1 Implementasi `ConditionStatusValidator` terpusat untuk menegakkan matriks kondisi vs status serta aturan role untuk `retired`/`lost`
- [x] 2.2 Implementasi CRUD `assets` (validasi kuota `max_assets`, scope `office_admin`/`inventory_manager` ke kantornya, soft archive, auto-generate `asset_code` & `qr_payload`, pencarian/filter/pagination)
- [x] 2.3 Implementasi endpoint upload/hapus foto aset (validasi magic bytes, maks 5 MB, maks 5 foto, S3/MinIO)
- [x] 2.4 Implementasi layanan pencatat `asset_activity_logs` otomatis pada setiap mutasi aset
- [x] 2.5 Implementasi endpoint lookup QR `GET /api/v1/assets/by-qr/{payload}` dengan isolasi tenant RLS (`[Part B · Dev 3]`)

## 3. Mobile Screens (`apps/mobile`) — `[Part A: 3.1–3.3 · Dev 1 | Part B: 3.4 · Dev 3]`

- [x] 3.1 Bangun layar Asset List pada tab Aset `(app)/(tabs)` (search bar, filter chip kantor/kategori/kondisi/status, infinite scroll pagination, kartu aset sesuai `docs/design/style-guide.html` Bagian 06 dengan kode `JetBrains Mono`, nilai buku `tabular-nums`, dual badge terpisah `assetConditionBadge` ber-titik solid vs `assetStatusBadge`, baris `Milik: <home_office> → Lokasi saat ini: <current_office>`, serta `LoadingState`/`EmptyState`/`ErrorState`/`EntitlementLockBanner`)
- [x] 3.2 Bangun layar Add/Edit Asset Form memakai `@/components/ui` (`TextField` validasi Zod inline merah, min height 44px, maks 1 Primary CTA, image picker kamera/galeri) sesuai `docs/design/style-guide.html`
- [ ] 3.3 Bangun layar Asset Detail (galeri foto, informasi pemilik vs lokasi fisik, dual badge kondisi vs status, preview QR Code + tombol simpan/bagikan gambar, tab Riwayat Aktivitas, dan `ConfirmDialog` sebelum arsip / ubah status `retired` atau `lost`)
- [ ] 3.4 Bangun layar QR Code Scanner terhubung dari tombol tengah QR FAB pada `(app)/(tabs)` dengan `expo-camera`, overlay kamera gelap + reticle terpandu (`assettrack://assets/<uuid>`), penanganan izin kamera (`EntitlementLockBanner`/permission prompt), dan navigasi otomatis ke Asset Detail sesuai `docs/design/style-guide.html` Bagian 08 (`[Part B · Dev 3]`)

## 4. Verification & Testing — `[Part A & Part B · Wave 2]`

- [ ] 4.1 Tulis test pytest untuk `AC-01` (isolasi lookup QR lintas tenant, `[Part B · Dev 3]`), `AC-02` (penolakan kondisi `damaged` jadi `available`), kuota `max_assets`, dan validasi upload file invalid (`[Part A · Dev 1]`)
  - [x] Bagian Part A1: `AC-02`, kuota `max_assets`/Soft Lock, scope kantor, dan upload file invalid
  - [x] Bagian Part B: `AC-01` isolasi lookup QR lintas tenant
