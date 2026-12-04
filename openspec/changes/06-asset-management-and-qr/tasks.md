# Tasks

## 1. Database Schema (`apps/api`)

- [ ] 1.1 Buat migrasi Alembic untuk tabel `assets`, `asset_photos`, `asset_activity_logs` beserta enum `asset_condition` dan `asset_operational_status`
- [ ] 1.2 Tambahkan RLS policy pada ketiga tabel, partial unique index `UNIQUE(company_id, asset_code) WHERE archived_at IS NULL`, `UNIQUE(qr_payload)`, dan composite indexes

## 2. Backend Services & Endpoints (`apps/api`)

- [ ] 2.1 Implementasi `ConditionStatusValidator` terpusat untuk menegakkan matriks kondisi vs status serta aturan role untuk `retired`/`lost`
- [ ] 2.2 Implementasi CRUD `assets` (validasi kuota `max_assets`, scope `office_admin`/`inventory_manager` ke kantornya, soft archive, auto-generate `asset_code` & `qr_payload`, pencarian/filter/pagination)
- [ ] 2.3 Implementasi endpoint upload/hapus foto aset (validasi magic bytes, maks 5 MB, maks 5 foto, S3/MinIO) dan endpoint `GET /api/v1/assets/by-qr/{payload}`
- [ ] 2.4 Implementasi layanan pencatat `asset_activity_logs` otomatis pada setiap mutasi aset

## 3. Mobile Screens (`apps/mobile`)

- [ ] 3.1 Bangun layar Asset List pada tab Aset `(app)/(tabs)` (search bar, filter chip kantor/kategori/kondisi/status, infinite scroll pagination, kartu aset sesuai `docs/design/style-guide.html` Bagian 06 dengan kode `JetBrains Mono`, nilai buku `tabular-nums`, dual badge terpisah `assetConditionBadge` ber-titik solid vs `assetStatusBadge`, baris `Milik: <home_office> → Lokasi saat ini: <current_office>`, serta `LoadingState`/`EmptyState`/`ErrorState`/`EntitlementLockBanner`)
- [ ] 3.2 Bangun layar Add/Edit Asset Form memakai `@/components/ui` (`TextField` validasi Zod inline merah, min height 44px, maks 1 Primary CTA, image picker kamera/galeri) sesuai `docs/design/style-guide.html`
- [ ] 3.3 Bangun layar Asset Detail (galeri foto, informasi pemilik vs lokasi fisik, dual badge kondisi vs status, preview QR Code + tombol simpan/bagikan gambar, tab Riwayat Aktivitas, dan `ConfirmDialog` sebelum arsip / ubah status `retired` atau `lost`)
- [ ] 3.4 Bangun layar QR Code Scanner terhubung dari tombol tengah QR FAB pada `(app)/(tabs)` dengan `expo-camera`, overlay kamera gelap + reticle terpandu (`assettrack://assets/<uuid>`), penanganan izin kamera (`EntitlementLockBanner`/permission prompt), dan navigasi otomatis ke Asset Detail sesuai `docs/design/style-guide.html` Bagian 08

## 4. Verification & Testing

- [ ] 4.1 Tulis test pytest untuk `AC-01` (isolasi lookup QR lintas tenant), `AC-02` (penolakan kondisi `damaged` jadi `available`), kuota `max_assets`, dan validasi upload file invalid
