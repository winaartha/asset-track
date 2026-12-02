# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 4, 12, 13, 25, dan 27. Modul ini bergantung pada `04` (`max_assets`) dan `05` (`offices` & `asset_categories`), serta menjadi pusat data inventaris tetap yang direferensikan oleh modul penyusutan (`07`) dan peminjaman (`08`).

## Goals / Non-Goals

**Goals:**
- Menyimpan aset tetap dengan pemisahan `home_office_id` dan `current_office_id`, `UNIQUE(company_id, asset_code)` pada aset aktif, dan `UNIQUE(qr_payload)`.
- Memastikan validasi upload foto dengan magic bytes sebelum disimpan ke S3/MinIO.
- Menjaga integritas status operasional vs kondisi fisik lewat state validator terpusat.

**Non-Goals:**
- Tidak mencakup cetak label QR massal dalam PDF maupun bulk import CSV/Excel (Fase 2).
- Tidak mengubah `home_office_id` (fitur Asset Transfer ditunda ke Fase 2).

## Decisions

1. **QR Payload Format (`assettrack://assets/{asset_id}`)**
   - *Rasional*: Payload menggunakan UUID aset yang stabil (tidak berubah jika `asset_code` diedit) dan kompatibel langsung dengan deep linking Expo Router apabila dipindai dari luar aplikasi.
2. **Validasi Foto Menggunakan Magic Bytes + Presigned/Controlled Serving**
   - *Rasional*: Pemeriksaan ekstensi file saja rentan spoofing. Backend memvalidasi header file (`jpeg`, `png`, `webp`) dan batas 5 MB sebelum mengunggah ke MinIO/S3 dengan key `{company_id}/assets/{asset_id}/{uuid}.{ext}`.
3. **Auto-Generate `asset_code` Opsional**
   - *Rasional*: Jika pengguna mengosongkan `asset_code`, backend membentuk kode default `AST-{OFFICE_CODE}-{4_DIGIT_SEQ}` sambil tetap mengizinkan input manual yang unik dalam `company_id`.
4. **Soft Archive (`archived_at`)**
   - *Rasional*: Penghapusan aset dilakukan sebagai pengarsipan (`archived_at`) bila tidak sedang `borrowed` agar riwayat aktivitas dan laporan historis tetap utuh.

## Risks / Trade-offs

- **Konflik nomor urut auto-generate `asset_code`** → Mitigasi: gunakan sequence/counter per office atau retry atomik terhadap unique constraint `(company_id, asset_code)`.
- **Performa filter & pencarian teks pada daftar aset** → Mitigasi: buat composite indexes `(company_id, home_office_id)`, `(company_id, operational_status)`, `(company_id, condition)` serta index trigram/ILIKE bila diperlukan.
