# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 6, 15, 20, dan 25. Ini adalah modul transaksional paling kritis yang menghubungkan kantor asal, kantor peminjam, state aset, notifikasi, dan pembatasan paket.

## Goals / Non-Goals

**Goals:**
- Merancang struktur `borrowing_requests` (header) + `borrowing_items` (line items) agar *multi-asset* dan *partial return* berjalan bersih.
- Mencegah race condition dengan `SELECT ... FOR UPDATE` pada baris `assets` saat persetujuan tanpa menambah status operasional baru di luar 5 status baku (`available`, `borrowed`, `under_maintenance`, `retired`, `lost`).

**Non-Goals:**
- Tidak mengizinkan satu request mengambil aset dari beberapa `source_office_id` sekaligus (1 request = 1 `source_office_id` → 1 `target_office_id` agar alur persetujuan tunggal tetap jelas).
- Tidak mencakup *sub-lending* (meminjamkan aset yang sedang dipinjam ke kantor ke-3) maupun transfer permanen (`home_office_id` tetap terkunci).

## Decisions

1. **Mekanisme Lock Aset Tanpa Menambah Operational Status ke-6**
   - *Rasional*: Aset yang sudah disetujui (`approved` / `ready_for_handover`) tetap memiliki `operational_status = available` secara fisik sebelum diserahkan, namun dianggap **teralokasi** jika ada baris `borrowing_items` dengan status `IN ('approved', 'ready_for_handover', 'borrowed', 'return_requested')`. Saat `approve` dipanggil, backend mengunci baris `assets` dengan `FOR UPDATE`, memastikan tidak ada item aktif lain, lalu menolak item kompetitor pada request `pending_approval` lain.
2. **State Machine Dual-Level (Header & Item)**
   - Header: `pending_approval`, `approved`, `ready_for_handover`, `borrowed`, `partially_returned`, `overdue`, `return_requested`, `completed`, `rejected`, `cancelled`, `expired`.
   - Item: `pending`, `approved`, `ready_for_handover`, `borrowed`, `return_requested`, `returned_good`, `returned_damaged`, `lost`, `rejected`, `cancelled`, `expired`.
   - Status header selalu dihitung konsisten dari agregat status `borrowing_items` saat mutasi terjadi.
3. **Evaluasi Otomatis `expired` & `overdue`**
   - *Rasional*: Dijalankan oleh background scheduler harian dan juga menyediakan endpoint trigger dev/testing agar demonstrasi skenario terlambat/kedaluwarsa mudah dilakukan.

## Risks / Trade-offs

- **Deadlock bila dua transaksi mengunci beberapa aset dengan urutan berbeda** → Mitigasi: urutkan `asset_ids` secara deterministik (`ORDER BY asset_id ASC`) sebelum `SELECT ... FOR UPDATE`.
