# Tasks

## 1. Database Schema (`apps/api`)

- [ ] 1.1 Buat migrasi Alembic untuk tabel `companies`, `offices`, dan `asset_categories` lengkap dengan RLS policy dan unique index `(company_id, lower(name))` serta `(company_id, code)`
- [ ] 1.2 Tambahkan helper seeder 4 kategori default (`Elektronik & IT`, `Furnitur`, `Kendaraan`, `Peralatan Kantor`) yang dipanggil saat registrasi perusahaan

## 2. Backend API (`apps/api`)

- [ ] 2.1 Implementasi modul `companies` (`GET/PATCH /api/v1/company`, CRUD `/api/v1/company/categories`) dengan proteksi penghapusan kategori terpakai
- [ ] 2.2 Implementasi modul `offices` (`GET/POST /api/v1/offices`, `GET/PATCH/DELETE /api/v1/offices/{id}`) dengan pemeriksaan `max_offices` dan proteksi scope `office_admin`

## 3. Mobile Screens (`apps/mobile`)

- [ ] 3.1 Bangun layar Company Profile dan Manajemen Kategori Aset di Menu/More memakai `@/theme/tokens` & `@/components/ui` (`TextField` + Zod, `ConfirmDialog` saat hapus kategori, serta `LoadingState`/`EmptyState`/`ErrorState` sesuai `docs/design/style-guide.html`)
- [ ] 3.2 Bangun layar Office List, Create/Edit Office (`TextField` + `EntitlementLockBanner` dengan CTA Upgrade bila kuota `max_offices` penuh atau Soft Lock), dan Office Detail (`ConfirmDialog` saat nonaktifkan kantor, `LoadingState`/`EmptyState`/`ErrorState` sesuai `docs/design/style-guide.html`)

## 4. Verification & Testing

- [ ] 4.1 Tulis integration test untuk batas kuota `max_offices` pada Free Tier vs Pro Tier (`AC-06` bagian kantor) dan pembatasan akses `office_admin` antarkantor
