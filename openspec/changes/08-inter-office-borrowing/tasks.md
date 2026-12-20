# Tasks

> **Jadwal Paralel (4 Developer + Schema-First)**:
>
> - **Wave 3 · Phase 0 (Schema-First Freeze)**: Migrasi `0008` (`borrowing_requests`, `borrowing_items`, `borrowing_extensions` + RLS), Pydantic schemas + typed router skeletons `/api/v1/borrowings/*`, `packages/api-client` codegen, & token 9 status peminjaman di `tokens.ts`.
> - **Part A (Wave 3 — Dev 1)**: Task `1.1` (validasi implementasi), `2.1`–`2.6`, `4.1` (Backend Borrowing Engine + Tests).
> - **Part B (Wave 3 — Dev 3)**: Task `3.1`–`3.3` (Mobile Borrowing Screens menggunakan `packages/api-client` & token dari Phase 0).

## 1. Database Schema (`apps/api`) — `[Part A · Wave 3 · Dev 1]`

- [ ] 1.1 Buat migrasi Alembic untuk `borrowing_requests`, `borrowing_items`, dan `borrowing_extensions` beserta RLS policy dan composite indexes `(company_id, source_office_id, status)` serta `(company_id, target_office_id, status)`

## 2. Backend Borrowing Engine (`apps/api`) — `[Part A · Wave 3 · Dev 1]`

- [ ] 2.1 Implementasi `EntitlementGuard` untuk memblokir pembuatan permintaan baru pada Free Tier atau kondisi Soft Lock
- [ ] 2.2 Implementasi endpoint pengajuan multi-aset (`POST /api/v1/borrowings`) dan listing incoming/outgoing dengan pagination
- [ ] 2.3 Implementasi endpoint `approve` dengan `SELECT ... FOR UPDATE` terurut (`ORDER BY asset_id`), penguncian item, serta auto-reject request kompetitor
- [ ] 2.4 Implementasi endpoint `reject`, `cancel`, `mark-ready`, dan `confirm-receive` (pindah `current_office_id` & `operational_status = borrowed`)
- [ ] 2.5 Implementasi endpoint `request-extension`, `approve-extension`, `request-return` (penuh/sebagian), dan `confirm-return` (inspeksi `good`/`damaged`/`lost` + integrasi `depreciation_stopped_at`)
- [ ] 2.6 Implementasi scheduled job + dev trigger untuk menandai `expired`, `overdue`, dan mengirim notifikasi pengingat

## 3. Mobile Borrowing Screens (`apps/mobile`) — `[Part B · Wave 3 · Dev 3]`

- [x] 3.1 Bangun layar Borrowing List & Borrowing History pada tab Pinjam `(app)/(tabs)` (tab Masuk / Keluar / Aktif / Riwayat, tambah token badge status peminjaman di `tokens.ts`: `Pending Approval`, `Approved`, `Ready for Handover`, `Borrowed`, `Partially Returned`, `Overdue`, `Completed`, `Rejected`/`Cancelled`/`Expired` sesuai `docs/design/style-guide.html` Bagian 03, `EntitlementLockBanner` paywall Free Tier / Soft Lock, serta `LoadingState`/`EmptyState`/`ErrorState`)
- [x] 3.2 Bangun layar Create Borrowing Request memakai `@/components/ui` (pilih kantor asal, multi-select aset tersedia dengan dual-badge kondisi vs status, `TextField` tanggal pinjam/kembali & alasan, maks 1 Primary CTA)
- [x] 3.3 Bangun layar Borrowing Detail & Aksi Workflow (Approve/Reject, Mark Ready, Confirm Receive dengan opsi scan QR, Request Extension, Partial Return selector, Return Condition Inspection modal, serta `ConfirmDialog` untuk aksi kritikal seperti Tolak/Cancel/Approve dan konfirmasi kondisi rusak/hilang sesuai `docs/design/style-guide.html`)

## 4. Verification & Testing — `[Part A · Wave 3 · Dev 1]`

- [ ] 4.1 Tulis integration test pytest untuk `AC-03` (konflik request bersamaan & auto-reject), `AC-04` (multi-asset, partial return, rusak & hilang saat dipinjam), serta `AC-08` (Inventory Manager ditolak approve)
