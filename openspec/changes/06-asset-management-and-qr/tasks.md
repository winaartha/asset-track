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

- [ ] 3.1 Bangun layar Asset List (search bar, filter kantor/kategori/kondisi/status, infinite scroll pagination, status & condition badges)
- [ ] 3.2 Bangun layar Add/Edit Asset Form (validasi Zod untuk field wajib/kondisional penyusutan, image picker kamera/galeri)
- [ ] 3.3 Bangun layar Asset Detail (galeri foto, informasi pemilik vs lokasi fisik, preview QR Code + tombol simpan/bagikan gambar, tab Riwayat Aktivitas)
- [ ] 3.4 Bangun layar QR Code Scanner dengan `expo-camera`, penanganan izin kamera, dan navigasi otomatis ke Asset Detail

## 4. Verification & Testing

- [ ] 4.1 Tulis test pytest untuk `AC-01` (isolasi lookup QR lintas tenant), `AC-02` (penolakan kondisi `damaged` jadi `available`), kuota `max_assets`, dan validasi upload file invalid
