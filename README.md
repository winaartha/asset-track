# AssetTrack

**AssetTrack** adalah platform **Mobile Fixed Asset Management berbasis SaaS Multi-Tenant** yang dirancang untuk membantu banyak perusahaan mengelola aset tetap (*fixed assets*) di satu atau beberapa kantor cabang secara terpusat melalui perangkat mobile.

Platform ini berfokus secara eksklusif pada pengelolaan **aset tetap beridentitas unik** (seperti laptop, komputer, monitor, printer, furnitur, kendaraan, dan peralatan operasional) dengan isolasi data antartenant, pelacakan lokasi & kondisi fisik, peminjaman antarkantor, perhitungan penyusutan nilai aset, serta sistem langganan (*subscription*).

---

## Fitur Utama (Versi 1.0)

- **Arsitektur Multi-Tenant Terisolasi**: Satu platform untuk banyak perusahaan dengan pendekatan *Shared Database + Shared Schema* berbasis `company_id` dan **PostgreSQL Row-Level Security (RLS)**.
- **Role-Based Access Control (RBAC) 3 Level**:
  - *Platform*: `Super Admin` (layar manajemen tenant & paket di aplikasi mobile yang sama).
  - *Company*: `Company Owner` dan `Company Admin` (cakupan seluruh kantor dalam perusahaan).
  - *Office*: `Office Admin` dan `Inventory Manager` (cakupan terikat ke satu kantor).
- **Manajemen Aset Tetap & QR Code**: Pencatatan aset dengan pemisahan `home_office_id` (kepemilikan resmi) dan `current_office_id` (lokasi fisik), kategori dinamis per perusahaan, unggah foto ke S3/MinIO, riwayat aktivitas *append-only*, serta pembuatan & pemindaian QR Code via kamera.
- **Pemisahan Kondisi Fisik & Status Operasional**: Memisahkan kondisi fisik (`Good`, `Damaged`, `Under Repair`) dari status operasional (`Available`, `Borrowed`, `Under Maintenance`, `Retired`, `Lost`) dengan aturan transisi yang konsisten.
- **Penyusutan Nilai Aset (*Straight-Line* Dinamis)**: Perhitungan akumulasi penyusutan dan nilai buku secara *on-the-fly* dengan metode garis lurus pro-rata harian, batas nilai residu, dukungan aset non-depreciable, serta pembekuan saat aset berstatus `Retired` atau `Lost`.
- **Peminjaman Aset Antarkantor (*Paid Tier*)**: Mendukung permintaan banyak aset sekaligus (*multi-asset*), penguncian atomik anti-konflik saat disetujui, serah terima, perpanjangan, pengembalian sebagian (*partial return*), serta inspeksi kondisi saat kembali (`Good`, `Damaged`, `Lost`).
- **Subscription & Billing Simulator**: Tiga paket langganan (`Free`, `Pro`, `Enterprise`) berbasis *Feature Entitlement*, kebijakan *Soft Lock* pasca-downgrade, *Grace Period* 7 hari saat gagal bayar, dan *Internal Billing Simulator* berbasis *Payment Adapter Pattern*.
- **Dashboard, Reporting & Notifikasi**: *Office Dashboard* & *Company Dashboard*, 10 jenis laporan operasional/keuangan dengan ekspor **CSV & PDF** (*Paid Tier*), serta notifikasi In-App dan Email lokal (SMTP/Mailpit).

---

## Tech Stack

| Lapisan | Teknologi |
|---|---|
| **Mobile App** | React Native, TypeScript, Expo, Expo Router, TanStack Query, Zustand, React Hook Form + Zod |
| **Backend API** | Python 3.12+, FastAPI (Modular Monolith), Pydantic v2, SQLAlchemy 2.0 (async), Alembic, ReportLab |
| **Database & Infra** | PostgreSQL 16+ (Row-Level Security), MinIO (S3-compatible), Mailpit (SMTP lokal), Redis |
| **Arsitektur Repo** | Monorepo (`apps/mobile`, `apps/api`, `packages/api-client` dari OpenAPI codegen) |

---

## Dokumentasi Perencanaan & SDD (OpenSpec)

Spesifikasi produk dan rancangan teknis dipecah ke dalam dokumen berikut:

- **Product Requirements Document (PRD)**: [`prd.md`](prd.md)
- **Peta Induk SDD & Matriks Keterlacakan**: [`docs/sdd/README.md`](docs/sdd/README.md)
- **Modul Spesifikasi OpenSpec (`openspec/changes/archive/` → `openspec/specs/`)** *(disusun sesuai urutan pengerjaan; seluruh 9 modul sudah selesai dan diarsipkan)*:
  1. [`01-platform-foundation`](openspec/changes/archive/2026-12-05-01-platform-foundation/proposal.md) *(archived)* — Monorepo, Docker Compose, FastAPI core, PostgreSQL RLS, Expo base
  2. [`02-auth-and-rbac`](openspec/changes/archive/2026-12-14-02-auth-and-rbac/proposal.md) *(archived)* — Autentikasi JWT/Refresh, verifikasi/reset email, RBAC, undangan user
  3. [`03-notifications-center`](openspec/changes/archive/2026-12-16-03-notifications-center/proposal.md) *(archived)* — In-App & Email Notification Dispatcher
  4. [`04-subscription-billing-and-super-admin`](openspec/changes/archive/2026-12-20-04-subscription-billing-and-super-admin/proposal.md) *(archived)* — Entitlement Guard, 3 tier paket, Billing Simulator, Soft Lock, Super Admin
  5. [`05-organization-and-offices`](openspec/changes/archive/2026-12-16-05-organization-and-offices/proposal.md) *(archived)* — Profil perusahaan, kategori aset dinamis, manajemen kantor
  6. [`06-asset-management-and-qr`](openspec/changes/archive/2026-12-20-06-asset-management-and-qr/proposal.md) *(archived)* — CRUD aset, foto S3/MinIO, kondisi vs status, activity log, QR scanner
  7. [`07-asset-depreciation`](openspec/changes/archive/2026-12-20-07-asset-depreciation/proposal.md) *(archived)* — Kalkulator penyusutan Straight-Line pro-rata harian dinamis
  8. [`08-inter-office-borrowing`](openspec/changes/archive/2026-12-20-08-inter-office-borrowing/proposal.md) *(archived)* — Peminjaman multi-aset antarkantor, resolusi konflik, dan pengembalian
  9. [`09-dashboards-and-reports`](openspec/changes/archive/2026-12-20-09-dashboards-and-reports/proposal.md) *(archived)* — Office/Company Dashboard dan 10 laporan (Export CSV & PDF)

---

## Status Proyek

Seluruh **9 modul implementasi (`01` s.d. `09`)** serta penyempurnaan UI/auth pasca-integrasi sudah **selesai, teruji, dan diarsipkan** ke dalam `openspec/specs/` (`17` spec tervalidasi ketat dengan `openspec validate --all --strict`):

- **Backend (`apps/api`)**: 14 modul domain FastAPI, 8 revisi migrasi Alembic (`20261208_0001` s.d. `20261220_0008`) dengan PostgreSQL Row-Level Security (RLS), generator CSV & ReportLab PDF, serta CLI operasional (`seed_super_admin.py`, `seed_dummy_data.py`, `run_billing_cycle.py`, `run_borrowing_lifecycle.py`).
- **API Client (`packages/api-client`)**: klien TypeScript hasil codegen OpenAPI (`61` path, `107` schema).
- **Mobile (`apps/mobile`)**: aplikasi Expo Router lengkap (Auth + klik tautan verifikasi/reset, Home Dashboard, Aset & QR Scanner, Peminjaman Antarkantor, Penyusutan, Langganan & Riwayat Invoice terpisah, 10 Laporan & Ekspor CSV/PDF, Notifikasi, Super Admin Console, Global Toast, Filter Overlay Modal, dan logo/ikon vektor AssetTrack).

---

## Struktur Repository

```text
asset-track/
├── apps/
│   ├── api/              # FastAPI Modular Monolith (Python 3.12+)
│   │   ├── alembic/      # 8 revisi migrasi PostgreSQL + RLS
│   │   └── scripts/      # export_openapi, seed_super_admin, seed_dummy_data, cron job
│   └── mobile/           # React Native + Expo + TypeScript (Expo Router)
│       └── assets/images/# logo.png & logo_with_name.png
├── packages/
│   └── api-client/       # Tipe & endpoint client hasil codegen OpenAPI
├── docker/
│   └── postgres/init/    # Script SQL init PostgreSQL (role app_user NOBYPASSRLS)
├── scripts/
│   ├── generate-api-client.mjs   # Entry point `npm run generate:api-client`
│   ├── run-api.mjs               # Launcher dev API lintas OS
│   ├── verify-auth-emails.mjs    # Verifikasi e2e email auth via Mailpit
│   └── verify-foundation.mjs     # Verifikasi kesiapan infrastruktur fondasi
├── docs/
│   ├── design/           # Style guide UI
│   ├── sdd/              # Peta induk SDD & matriks keterlacakan
│   └── testing/          # Panduan QA & fixture JSON/CSV (`dummy-data.md`)
├── openspec/             # Spesifikasi SDD terarsip (01–09) & specs aktif (17 spec)
├── docker-compose.yml    # PostgreSQL 16, MinIO, Mailpit, Redis
├── .env.example          # Template environment (salin menjadi `.env`)
├── prd.md
└── package.json          # Root workspace config (npm workspaces)
```

## Infrastruktur Lokal (Docker Compose)

```bash
cp .env.example .env      # Windows: copy .env.example .env
docker compose up -d      # jalankan seluruh layanan
docker compose ps         # cek status & healthcheck
docker compose logs -f    # lihat log
docker compose down       # hentikan (data tetap tersimpan)
docker compose down -v    # hentikan + hapus volume (reset data)
```

| Layanan | Host Port (default) | Akses |
|---|---|---|
| PostgreSQL 16 | `5432` | `postgresql://…@localhost:5432/asset_track` |
| MinIO API (S3) | `9000` | `http://localhost:9000` |
| MinIO Console | `9001` | `http://localhost:9001` (login `MINIO_ROOT_USER/PASSWORD`) |
| Mailpit SMTP | `1025` | diarahkan dari backend |
| Mailpit Web UI | `8025` | `http://localhost:8025` |
| Redis | `6379` | `redis://localhost:6379/0` |

Bucket MinIO (`MINIO_BUCKET`) dibuat otomatis oleh service sekali-jalan `minio-init` setelah MinIO sehat.

## Verifikasi Fondasi (Task 4.2)

Setelah `docker compose up -d --wait` dan API berjalan (`npm run dev:api` di
terminal lain), jalankan verifikasi end-to-end:

```bash
npm run verify:foundation
```

Skrip keluar dengan kode non-zero bila ada pemeriksaan yang gagal, dan
memeriksa:

1. container `postgres`, `minio`, `mailpit`, `redis` berstatus `running` +
   `healthy`, dan job sekali-jalan `minio-init` selesai dengan exit `0`;
2. `GET /api/v1/health` → `200 OK`, `status=ok`, `database=ok`, `storage=ok`;
3. rute tak dikenal → `404` dengan envelope baku `{error: {code, message, details}}`;
4. kontrak validasi & pagination (`limit > 100` → `422 VALIDATION_ERROR`) lewat
   `pytest tests/test_errors_pagination.py`.

| Opsi | Fungsi |
|---|---|
| `-- --api-url http://localhost:8000` | Menimpa URL API (default `APP_BASE_URL` dari `.env`) |
| `-- --skip-docker` | Melewati pemeriksaan container (mis. Docker tidak terpasang) |
| `-- --skip-tests` | Hanya menjalankan pemeriksaan HTTP live |

Skrip tidak menyalakan atau mematikan container; ia hanya memverifikasi kondisi
yang sudah berjalan.

## Verifikasi Email Autentikasi (Modul 02, Task 4.2)

Skrip `scripts/verify-auth-emails.mjs` menguji alur email autentikasi terhadap
API yang berjalan, SMTP/HTTP API Mailpit, dan PostgreSQL nyata (bukan adapter
email in-memory seperti pada pytest):

```bash
npm run verify:auth-emails
```

Skenario yang diverifikasi:

1. registrasi perusahaan baru → email verifikasi diterima di Mailpit → token
   diekstrak dari body email → `POST /auth/verify-email` → login berhasil;
2. `POST /auth/forgot-password` → email reset diterima → `POST
   /auth/reset-password` → refresh token lama ditolak `401`, kata sandi lama
   ditolak, dan login dengan kata sandi baru berhasil;
3. undangan anggota → email undangan diterima → `POST /invitations/accept`
   dengan token dari email → anggota baru dapat login.

Setiap run memakai email dan perusahaan unik, sehingga data lama tidak
tersentuh. Opsi `--api-url`, `--mailpit-url`, `--timeout`, dan `--wait` dapat
diberikan setelah `--` (mis. `npm run verify:auth-emails -- --wait=60`).

## Dummy Data QA & Akses Jaringan Lokal (LAN)

Untuk mengisi database lokal Docker dengan akun seluruh 5 role (`super_admin`, `company_owner`, `company_admin`, `office_admin`, `inventory_manager`), tenant paket `Pro` & `Free`, aset, transaksi peminjaman, dan invoice contoh, ikuti panduan di [`docs/testing/dummy-data.md`](docs/testing/dummy-data.md):

```bash
cd apps/api
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe scripts/seed_dummy_data.py
```

Jika menguji dari perangkat fisik dalam satu jaringan lokal (Wi-Fi/LAN), sesuaikan IP host pada `.env` dan `apps/mobile/.env` (`EXPO_PUBLIC_API_URL`, `APP_BASE_URL`, `S3_ENDPOINT_URL`), buka port `8000,8081,9000` di Firewall host, lalu restart API dan Expo (`npm run dev:mobile -- -c`).

## Skrip Root

| Skrip | Deskripsi |
|---|---|
| `npm run dev:mobile` | Menjalankan aplikasi Expo (`apps/mobile`, task `3.1`) |
| `npm run dev:api` | Menjalankan FastAPI dengan reload via `scripts/run-api.mjs` (lintas OS; aktif setelah task `2.1`) |
| `npm run verify:foundation` | Verifikasi e2e fondasi: container Compose sehat, `GET /api/v1/health` 200, error envelope, dan pagination (modul 01 task `4.2`) |
| `npm run verify:auth-emails` | Verifikasi e2e email autentikasi lewat Mailpit: registrasi & verifikasi, reset password & pencabutan sesi, serta undangan anggota (modul 02 task `4.2`) |
| `npm run generate:api-client` | Regenerasi tipe TypeScript dari OpenAPI FastAPI → `packages/api-client/src/generated/schema.d.ts` (lihat `packages/api-client/README.md`) |
| `npm run lint` / `npm run typecheck` / `npm test` | Menjalankan lint/typecheck/test di seluruh workspace |
