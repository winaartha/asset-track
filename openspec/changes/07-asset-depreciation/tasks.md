# Tasks

## 1. Depreciation Domain Service (`apps/api`)

- [ ] 1.1 Implementasi `DepreciationCalculatorService` menggunakan `Decimal` (`ROUND_HALF_UP`) dan `relativedelta` untuk perhitungan pro-rata harian, non-depreciable, batas residu, dan `depreciation_stopped_at`
- [ ] 1.2 Integrasikan kalkulator penyusutan ke response endpoint `GET /api/v1/assets/{id}` dan endpoint ringkasan `GET /api/v1/depreciation/summary`
- [ ] 1.3 Hubungkan hook pengisian/reset `depreciation_stopped_at` saat status aset masuk atau keluar dari `retired`/`lost`, serta log `FINANCIAL_UPDATED` saat parameter penyusutan diubah

## 2. Mobile Depreciation Views (`apps/mobile`)

- [ ] 2.1 Bangun kartu rincian penyusutan pada layar Asset Detail (harga perolehan, nilai residu, umur ekonomis, penyusutan bulanan/tahunan, akumulasi, nilai buku saat ini, dan disclaimer)
- [ ] 2.2 Bangun layar Depreciation Overview (ringkasan total nilai perolehan, total akumulasi penyusutan, dan total nilai buku per aset/kantor beserta banner disclaimer)

## 3. Verification & Testing

- [ ] 3.1 Tulis unit test pytest komprehensif untuk `AC-05`: kasus referensi Rp15.000.000 / residu Rp1.000.000 / 5 tahun, hari ke-0, hari ke-180, melewati 5 tahun, `is_depreciable=false`, `retired`/`lost`, dan retroactive edit
