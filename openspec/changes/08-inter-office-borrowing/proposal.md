# Proposal

## Why

Perusahaan multi-cabang memerlukan alur peminjaman aset tetap antarkantor yang tertib, mendukung permintaan banyak aset sekaligus (*multi-asset*), mencegah *double booking* saat permintaan bersaing, menjaga `home_office_id` tetap utuh, serta menangani perpanjangan, pengembalian sebagian, dan kerusakan/kehilangan saat dipinjam.

## What Changes

- Mengimplementasikan modul `borrowings` (`borrowing_requests` & `borrowing_items`) yang dikunci pada paket `Pro` dan `Enterprise`.
- Mengimplementasikan seluruh state machine: pengajuan multi-asset, persetujuan (`Office Admin` asal atau override `Company Admin`/`Owner`), row-locking anti-konflik, persiapan, konfirmasi penerimaan, perpanjangan, pengembalian sebagian/penuh, inspeksi kondisi (`Good`, `Damaged`, `Lost`), serta otomatisasi status `expired` dan `overdue`.
- Membangun layar Borrowing Management dan Borrowing History di aplikasi mobile.

## Capabilities

### New Capabilities
- `inter-office-borrowing`: Siklus lengkap peminjaman dan pengembalian banyak aset antarkantor dalam perusahaan yang sama tanpa mengubah kepemilikan aset.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah tabel `borrowing_requests`, `borrowing_items`, dan `borrowing_extensions` (atau log perpanjangan) di PostgreSQL.
- Terintegrasi dengan `assets` (`operational_status`, `current_office_id`, `depreciation_stopped_at`), `subscriptions` (entitlement check & Soft Lock), dan `notifications`.
