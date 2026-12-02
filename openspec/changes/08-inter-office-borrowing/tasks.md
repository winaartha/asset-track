# Tasks

## 1. Database Schema (`apps/api`)

- [ ] 1.1 Buat migrasi Alembic untuk `borrowing_requests`, `borrowing_items`, dan `borrowing_extensions` beserta RLS policy dan composite indexes `(company_id, source_office_id, status)` serta `(company_id, target_office_id, status)`

## 2. Backend Borrowing Engine (`apps/api`)

- [ ] 2.1 Implementasi `EntitlementGuard` untuk memblokir pembuatan permintaan baru pada Free Tier atau kondisi Soft Lock
- [ ] 2.2 Implementasi endpoint pengajuan multi-aset (`POST /api/v1/borrowings`) dan listing incoming/outgoing dengan pagination
- [ ] 2.3 Implementasi endpoint `approve` dengan `SELECT ... FOR UPDATE` terurut (`ORDER BY asset_id`), penguncian item, serta auto-reject request kompetitor
- [ ] 2.4 Implementasi endpoint `reject`, `cancel`, `mark-ready`, dan `confirm-receive` (pindah `current_office_id` & `operational_status = borrowed`)
- [ ] 2.5 Implementasi endpoint `request-extension`, `approve-extension`, `request-return` (penuh/sebagian), dan `confirm-return` (inspeksi `good`/`damaged`/`lost` + integrasi `depreciation_stopped_at`)
- [ ] 2.6 Implementasi scheduled job + dev trigger untuk menandai `expired`, `overdue`, dan mengirim notifikasi pengingat

## 3. Mobile Borrowing Screens (`apps/mobile`)

- [ ] 3.1 Bangun layar Borrowing List (tab Masuk / Keluar / Aktif / Riwayat) dengan paywall upgrade prompt bila Free Tier
- [ ] 3.2 Bangun layar Create Borrowing Request (pilih kantor asal, multi-select aset tersedia, tanggal pinjam/kembali, alasan)
- [ ] 3.3 Bangun layar Borrowing Detail & Aksi Workflow (Approve/Reject, Mark Ready, Confirm Receive dengan opsi scan QR, Request Extension, Partial Return selector, dan Return Condition Inspection modal)

## 4. Verification & Testing

- [ ] 4.1 Tulis integration test pytest untuk `AC-03` (konflik request bersamaan & auto-reject), `AC-04` (multi-asset, partial return, rusak & hilang saat dipinjam), serta `AC-08` (Inventory Manager ditolak approve)
