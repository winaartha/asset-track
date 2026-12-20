# Tasks

> **Jadwal Paralel (4 Developer + Schema-First)**: **Wave 2 — Dev 3 (Fullstack)**. Skema kolom finansial `assets` dan kontrak OpenAPI `/api/v1/depreciation/summary` sudah di-freeze di Wave 2 Phase 0 sehingga seluruh task `1.1`–`3.1` berjalan paralel sejak hari pertama; task `1.2`–`1.3` disambungkan ke service aset saat `06` Part A1 siap.

## 1. Depreciation Domain Service (`apps/api`)

- [x] 1.1 Implementasi `DepreciationCalculatorService` menggunakan `Decimal` (`ROUND_HALF_UP`) dan `relativedelta` untuk perhitungan pro-rata harian, non-depreciable, batas residu, dan `depreciation_stopped_at`
- [x] 1.2 Integrasikan kalkulator penyusutan ke response endpoint `GET /api/v1/assets/{id}` dan endpoint ringkasan `GET /api/v1/depreciation/summary`
- [x] 1.3 Hubungkan hook pengisian/reset `depreciation_stopped_at` saat status aset masuk atau keluar dari `retired`/`lost`, serta log `FINANCIAL_UPDATED` saat parameter penyusutan diubah

## 2. Mobile Depreciation Views (`apps/mobile`)

- [ ] 2.1 Bangun Depreciation Card pada layar Asset Detail mengikuti `docs/design/style-guide.html` Bagian 06 (label `Straight-Line` mono, angka Rupiah `tabular-nums` untuk nilai buku saat ini, harga perolehan, akumulasi penyusutan, umur ekonomis, nilai residu, dan garis batas + catatan disclaimer resmi)
- [x] 2.2 Bangun layar Depreciation Overview di Menu/More (ringkasan total nilai perolehan, total akumulasi penyusutan, dan total nilai buku per aset/kantor dengan `tabular-nums`, banner disclaimer, serta `LoadingState`/`EmptyState`/`ErrorState` dari `@/components/ui`)

## 3. Verification & Testing

- [x] 3.1 Tulis unit test pytest komprehensif untuk `AC-05`: kasus referensi Rp15.000.000 / residu Rp1.000.000 / 5 tahun, hari ke-0, hari ke-180, melewati 5 tahun, `is_depreciable=false`, `retired`/`lost`, dan retroactive edit
