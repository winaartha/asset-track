# Tasks

## 1. Dashboard & Reports API (`apps/api`)

- [ ] 1.1 Implementasi endpoint `GET /api/v1/dashboard/office` dan `GET /api/v1/dashboard/company` terintegrasi dengan `DepreciationCalculatorService`, `borrowings`, dan kuota `subscriptions`
- [ ] 1.2 Implementasi `ReportQueryService` untuk seluruh 10 jenis laporan (`all_assets`, `assets_by_office`, `asset_conditions`, `borrowing_history`, `return_history`, `physical_movements`, `lost_or_damaged`, `activity_logs`, `depreciation`, `book_value`) dengan scope RBAC & entitlement
- [ ] 1.3 Implementasi presenter `CSV` dan `ReportLab PDF` pada `/api/v1/reports/{report_type}` (wajib Paid Tier untuk export)

## 2. Mobile Dashboard & Reports Screens (`apps/mobile`)

- [ ] 2.1 Bangun layar Dashboard (Office Dashboard & Company Dashboard dengan kartu KPI, ringkasan nilai buku, grafik/bar distribusi kantor, dan banner status kuota/subscription)
- [ ] 2.2 Bangun layar Reports (pemilih 10 jenis laporan, filter parameter, preview tabel/kartu, tombol Export CSV & PDF menggunakan `expo-file-system` + `expo-sharing`, dan upgrade prompt untuk Free Tier)

## 3. Verification & Testing

- [ ] 3.1 Tulis integration test pytest untuk `AC-09` (10 laporan + validasi output CSV & PDF pada Paid Tier vs penolakan `403` pada Free Tier) serta isolasi cakupan laporan `office_admin`
