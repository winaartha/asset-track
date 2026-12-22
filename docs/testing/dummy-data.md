# Panduan Dummy Data & Pengujian QA AssetTrack

Dokumen ini berisi akun testing siap pakai, skrip pengisian data dummy ke database lokal Docker, serta skenario pengujian end-to-end untuk **seluruh 5 role** (`super_admin`, `company_owner`, `company_admin`, `office_admin`, `inventory_manager`) dan **paket Free vs Pro**.

---

## 1. Persiapan & Menjalankan Seeder Dummy Data

Pastikan layanan Docker lokal (`postgres`, `minio`, `redis`, `mailpit`) sudah menyala dan migrasi Alembic berada di versi terbaru (`head`):

```powershell
docker compose up -d
cd apps/api
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe scripts/seed_dummy_data.py
```

*(Di Linux/macOS ganti `.venv/Scripts/python.exe` menjadi `.venv/bin/python`.)*

Skrip `apps/api/scripts/seed_dummy_data.py` bersifat **idempoten** — aman dijalankan berulang kali tanpa menduplikasi perusahaan, akun, aset, peminjaman, maupun invoice.

- Opsi ubah password default saat seeding: `--password 'PasswordBaru123'`
- Opsi mengacu ke data mentah fixture JSON: lihat folder [`docs/testing/dummy-data/`](./dummy-data/)

---

## 2. Akun Dummy Siap Pakai

Password default untuk seluruh akun dummy di bawah adalah: **`AssetTrack123`**

### A. Platform Level
| Role | Email | Password | Keterangan |
| --- | --- | --- | --- |
| `super_admin` | `superadmin@assettrack.id` | `AssetTrack123` | Konsol Super Admin, kelola paket & simulasi tenant |

### B. Tenant Pro — **PT Nusantara Logistik** (Paket `Pro`, 3 Kantor: `HQ`, `JKT`, `SBY`)
| Role | Email | Kantor | Password | Cakupan Akses |
| --- | --- | --- | --- | --- |
| `company_owner` | `owner@nusantara.example.com` | Semua Kantor | `AssetTrack123` | Penuh termasuk Langganan & Invoice |
| `company_admin` | `admin@nusantara.example.com` | Semua Kantor | `AssetTrack123` | Seluruh kantor, anggota, laporan & dashboard |
| `office_admin` | `office.hq@nusantara.example.com` | Denpasar (`HQ`) | `AssetTrack123` | Khusus `HQ` (approve peminjaman keluar dari `HQ`) |
| `office_admin` | `office.jkt@nusantara.example.com` | Jakarta (`JKT`) | `AssetTrack123` | Khusus `JKT` (terima aset & ajukan pinjaman ke `HQ`) |
| `office_admin` | `office.sby@nusantara.example.com` | Surabaya (`SBY`) | `AssetTrack123` | Khusus `SBY` (uji isolasi antar kantor) |
| `inventory_manager` | `inv.hq@nusantara.example.com` | Denpasar (`HQ`) | `AssetTrack123` | Kelola aset & request pinjam di `HQ`, ditolak approve (`403`) |
| `inventory_manager` | `inv.jkt@nusantara.example.com` | Jakarta (`JKT`) | `AssetTrack123` | Kelola aset & request pinjam di `JKT` |

### C. Tenant Free Tier — **CV Sinar Mandiri** (Paket `Free`, 1 Kantor: `MAIN`)
| Role | Email | Kantor | Password | Tujuan Uji |
| --- | --- | --- | --- | --- |
| `company_owner` | `owner@sinarmandiri.example.com` | Bandung (`MAIN`) | `AssetTrack123` | Uji paywall Free Tier (`403 FEATURE_NOT_AVAILABLE`) |
| `inventory_manager` | `inv@sinarmandiri.example.com` | Bandung (`MAIN`) | `AssetTrack123` | Uji batasan Free Tier pada role staf |

---

## 3. Ringkasan Data yang Dihasilkan Seeder

1. **Aset (`24` aset di PT Nusantara Logistik + `6` aset di CV Sinar Mandiri = `30` aset)**:
   - Mencakup aset **depresiasi garis lurus** (`MacBook Pro 14 M4`, `ThinkPad X1 Carbon Gen 12`, `Armada Operasional Avanza`, `Forklift Elektrik Toyota 1.5T`, dll.) dan **non-depresiasi** (`Meja Kerja Ergonomis Oak`, `Meja Rapat Modular 8 Orang`, `Rak Gudang Heavy Duty 5 Susun`, dll.).
   - Mencakup seluruh variasi kondisi (`good`, `damaged`, `under_repair`) dan status operasional (`available`, `borrowed`, `under_maintenance`, `lost`, `retired`), serta jumlah > 20 aset pada tenant `Pro` untuk menguji pagination daftar aset.
   - Seluruh `30` aset dilengkapi **foto aset** di folder [`dummy-data/photos/`](./dummy-data/photos/) (`14` foto AI generate + `16` ilustrasi produk studio) yang otomatis diunggah ke MinIO/S3 oleh `seed_dummy_data.py` saat layanan penyimpanan aktif.
   - Kode QR siap uji (`assettrack://assets/<asset_id>`) dapat dipindai dari Detail Aset atau QR Scanner.
2. **Transaksi Peminjaman Antarkantor (`4` skenario di PT Nusantara Logistik)**:
   - `BRW-DUMMY-001` (`borrowed`): `HQ` → `JKT` (`AST-HQ-002`, Proyektor Epson EB-X51) — siap uji **Request Extension**, **Request Return**, & **Confirm Return**.
   - `BRW-DUMMY-002` (`overdue`): `JKT` → `SBY` (`AST-JKT-002`, Router MikroTik RB5009, melewati tanggal kembali) — tampil di badge **Overdue** & Dashboard.
   - `BRW-DUMMY-003` (`pending_approval`): `HQ` → `JKT` (`AST-HQ-001`, MacBook Pro 14 M4) — langsung muncul di kartu **Butuh Persetujuan** pada Home Dashboard & tab Masuk `office.hq@nusantara.example.com`.
   - `BRW-DUMMY-004` (`completed`): `JKT` → `HQ` (`AST-JKT-001`, ThinkPad X1 Carbon Gen 12) — mengisi data **Riwayat Peminjaman**, **Riwayat Pengembalian**, dan **Perpindahan Lokasi Fisik**.
3. **Invoice, Notifikasi, & Log Aktivitas**:
   - `2` invoice di PT Nusantara Logistik (`paid` untuk upgrade ke `Pro` dan `pending` untuk simulasi pembayaran).
   - Notifikasi in-app untuk admin `HQ` & `JKT` terkait pengajuan peminjaman tertunda dan jatuh tempo.
   - Log aktivitas pembuatan & mutasi aset agar tab Riwayat Aset & Recent Activities di Home Dashboard langsung terisi.

---

## 4. Akses Tool Pendukung Lokal (Docker)

| Layanan | URL Lokal | Kegunaan QA |
| --- | --- | --- |
| **Swagger / OpenAPI API** | `http://localhost:8000/docs` | Menguji endpoint REST API secara interaktif |
| **Mailpit (Email Testing)** | `http://localhost:8025` | Melihat email verifikasi akun, reset password, undangan, & reminder peminjaman |
| **MinIO Console (S3)** | `http://localhost:9001` | Melihat foto aset yang diunggah (`minioadmin` / `minioadmin`) |

---

## 5. Skenario Pengujian Cepat per Modul

1. **Auth, Verifikasi, & RBAC**:
   - Daftar perusahaan baru memakai contoh di [`auth-payloads.json`](./dummy-data/auth-payloads.json), cek inbox di Mailpit (`http://localhost:8025`), dan uji undangan anggota.
   - Login sebagai `inv.hq@nusantara.example.com`, pastikan tombol **Approve/Reject** peminjaman tidak muncul dan panggilan API langsung mengembalikan `403`.
2. **Langganan & Paywall Free Tier**:
   - Login sebagai `owner@sinarmandiri.example.com` (`Free`), buka menu **Peminjaman** / **Laporan Lanjutan** / **Export CSV & PDF**, pastikan banner paywall dan `403 FEATURE_NOT_AVAILABLE` bekerja.
   - Login sebagai `owner@nusantara.example.com` (`Pro`), buka **Langganan** untuk melihat kuota aktif dan riwayat invoice.
3. **Aset, QR, & Penyusutan**:
   - Login sebagai `owner@nusantara.example.com`, filter aset berdasarkan kantor (`HQ`/`JKT`/`SBY`), kondisi (`damaged`), atau status (`borrowed`/`lost`).
   - Buka detail `AST-HQ-001` untuk melihat perhitungan nilai buku straight-line dan QR code, lalu uji fitur edit/tambah foto (tersimpan ke MinIO).
4. **Peminjaman Antarkantor**:
   - Login sebagai `office.hq@nusantara.example.com`, buka tab **Pinjam → Masuk**, setujui atau tolak `BRW-DUMMY-003`.
   - Login sebagai `office.jkt@nusantara.example.com`, uji pengajuan pengembalian untuk `BRW-DUMMY-001` lalu konfirmasi kondisi kembali (`good`/`damaged`/`lost`) oleh `office.hq@nusantara.example.com`.
5. **Dashboard & 10 Laporan CSV/PDF**:
   - Login sebagai `owner@nusantara.example.com`, cek switcher **Company Dashboard** ↔ **Office Dashboard** di tab Home.
   - Buka **Menu → Laporan**, uji seluruh 10 jenis laporan beserta filter tanggal dan unduh **Export CSV** / **Export PDF**.
   - Login sebagai `office.sby@nusantara.example.com`, pastikan data laporan dan dashboard hanya menampilkan aset serta transaksi Surabaya (`SBY`).

---

## 6. Daftar File Fixture

- [`dummy-data/auth-payloads.json`](./dummy-data/auth-payloads.json) — contoh payload JSON registrasi, login, undang anggota, dan ganti password.
- [`dummy-data/company-and-offices.json`](./dummy-data/company-and-offices.json) — definisi tenant `PT Nusantara Logistik` (`Pro`) & `CV Sinar Mandiri` (`Free`), kantor cabang, dan kategori tambahan.
- [`dummy-data/assets.json`](./dummy-data/assets.json) — daftar 30 aset contoh lengkap (JSON).
- [`dummy-data/assets.csv`](./dummy-data/assets.csv) — contoh tabel 24 aset PT Nusantara Logistik dalam format CSV.
- [`dummy-data/photos/`](./dummy-data/photos/) — `30` foto aset `.jpg` siap pakai untuk seeder.
- [`dummy-data/borrowings.json`](./dummy-data/borrowings.json) — contoh payload pembuatan pinjaman, handover, perpanjangan, dan inspeksi pengembalian.
