# Tasks

> **Jadwal Paralel (Wave 3 — Dev 2, dibantu Dev 3 setelah `08` Mobile selesai)**:
> - **Phase 1 (awal Wave 3, tanpa menunggu `08`)**: kerangka `1.1` (aset/penyusutan/kuota), `1.2` untuk 7 laporan non-borrowing (`all_assets`, `assets_by_office`, `asset_conditions`, `lost_or_damaged`, `activity_logs`, `depreciation`, `book_value`), `1.3` (presenter CSV & ReportLab PDF), serta UI `2.1` & `2.2`.
> - **Phase 2 (setelah `08` Part A merge)**: integrasi metrik pending approvals di `1.1`, tambah 3 laporan peminjaman (`borrowing_history`, `return_history`, `physical_movements`) di `1.2`, dan selesaikan `3.1` (`AC-09`).

## 1. Dashboard & Reports API (`apps/api`)

- [ ] 1.1 Implementasi endpoint `GET /api/v1/dashboard/office` dan `GET /api/v1/dashboard/company` terintegrasi dengan `DepreciationCalculatorService`, `borrowings`, dan kuota `subscriptions`
- [ ] 1.2 Implementasi `ReportQueryService` untuk seluruh 10 jenis laporan (`all_assets`, `assets_by_office`, `asset_conditions`, `borrowing_history`, `return_history`, `physical_movements`, `lost_or_damaged`, `activity_logs`, `depreciation`, `book_value`) dengan scope RBAC & entitlement
- [ ] 1.3 Implementasi presenter `CSV` dan `ReportLab PDF` pada `/api/v1/reports/{report_type}` (wajib Paid Tier untuk export)

## 2. Mobile Dashboard & Reports Screens (`apps/mobile`)

- [ ] 2.1 Bangun layar Dashboard pada tab Home `(app)/(tabs)` mengikuti wireframe `docs/design/style-guide.html` Bagian 08 (Office Dashboard & Company Dashboard switcher sesuai role, badge role aktif, kartu KPI `tabular-nums`, kartu permintaan pinjaman butuh persetujuan dengan badge `Pending`, ringkasan nilai buku, grafik/bar distribusi kantor, Quota Meter Card, serta `LoadingState`/`ErrorState`)
- [ ] 2.2 Bangun layar Reports di Menu/More (pemilih 10 jenis laporan, filter parameter, preview tabel/kartu dengan `tabular-nums` dan disclaimer penyusutan, tombol Export CSV & PDF menggunakan `expo-file-system` + `expo-sharing`, `EntitlementLockBanner` untuk Free Tier, serta `LoadingState`/`EmptyState`/`ErrorState` dari `@/components/ui`)

## 3. Verification & Testing

- [ ] 3.1 Tulis integration test pytest untuk `AC-09` (10 laporan + validasi output CSV & PDF pada Paid Tier vs penolakan `403` pada Free Tier) serta isolasi cakupan laporan `office_admin`
