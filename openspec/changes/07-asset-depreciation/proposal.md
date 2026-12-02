# Proposal

## Why

Perusahaan membutuhkan visibilitas nilai buku aset saat ini secara real-time berdasarkan umur ekonomis dan nilai residu tanpa kompleksitas batch closing ledger bulanan di versi awal.

## What Changes

- Mengimplementasikan kalkulator penyusutan **Straight-Line dinamis pro-rata harian** menggunakan presisi desimal (`Decimal`).
- Menambahkan dukungan flag `is_depreciable`, pembekuan penyusutan otomatis ketika aset berstatus `retired` atau `lost`, pembatasan minimum `residual_value`, audit trail saat parameter finansial diubah, dan disclaimer resmi pada UI/laporan.

## Capabilities

### New Capabilities
- `straight-line-depreciation`: Perhitungan dinamis akumulasi penyusutan dan nilai buku aset dengan metode garis lurus pro-rata harian beserta seluruh aturan pengecualiannya.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah modul `depreciation` di `apps/api` yang terintegrasi ke response Asset Detail, Dashboard, dan Reports.
- Menambah modul/bagian tampilan Penyusutan di `apps/mobile`.
