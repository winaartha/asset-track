# Proposal

## Why

Setelah seluruh modul operasional (`01`–`08`) terbangun, pengguna membutuhkan ringkasan visual real-time melalui Company Dashboard dan Office Dashboard serta 10 laporan operasional/keuangan dengan kemampuan ekspor CSV dan PDF khusus Paid Tier.

## What Changes

- Mengimplementasikan endpoint agregasi Office Dashboard & Company Dashboard (termasuk agregasi total nilai perolehan, akumulasi penyusutan, dan nilai buku).
- Mengimplementasikan 10 jenis laporan terfilter beserta layanan ekspor CSV dan PDF (`ReportLab`) yang dibatasi untuk Paid Tier (`Pro` & `Enterprise`), serta layar preview & export di mobile.

## Capabilities

### New Capabilities
- `dashboards`: Penyajian metrik ringkasan operasional dan nilai aset pada tingkat kantor dan tingkat perusahaan sesuai hak akses dan paket.
- `reports-and-export`: Penyediaan 10 jenis laporan aset dan peminjaman dengan pembatasan akses paket serta ekspor format CSV dan PDF.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah modul `reports` (termasuk dashboard aggregation service) di `apps/api` serta layar Dashboard dan Reports di `apps/mobile`.
- Mengagregasi data dari `04` (kuota subscription), `05` (offices), `06` (assets), `07` (depreciation), dan `08` (borrowings).
