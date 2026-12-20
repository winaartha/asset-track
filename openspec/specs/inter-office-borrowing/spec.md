# inter-office-borrowing Specification

## Purpose

Mengatur proses peminjaman aset tetap antarkantor dalam satu perusahaan mulai dari pengajuan banyak aset, persetujuan anti-konflik, serah terima, perpanjangan, hingga pengembalian penuh atau sebagian beserta pemeriksaan kondisi fisik.

## Requirements

### Requirement: Pembatasan Fitur Peminjaman Antarkantor untuk Paid Tier
Sistem MUST menolak pembuatan permintaan peminjaman antarkantor baru apabila perusahaan menggunakan paket Free atau sedang berstatus Soft Lock.

#### Scenario: Perusahaan Free Tier mengakses pembuatan peminjaman
- **GIVEN** perusahaan berlangganan paket Free
- **WHEN** pengguna mencoba mengajukan permintaan peminjaman antarkantor
- **THEN** sistem menolak dengan HTTP `403` dan pesan bahwa fitur memerlukan paket Pro atau Enterprise

### Requirement: Pengajuan Peminjaman Multi-Aset Tanpa Mengubah Kepemilikan
Sistem SHALL mengizinkan pengajuan satu permintaan peminjaman yang berisi satu atau lebih aset berstatus `available` dan berkondisi `good` dari satu kantor asal yang sama tanpa pernah mengubah `home_office_id`.

#### Scenario: Peminjaman dua laptop oleh Kantor Jakarta dari Kantor Bali
- **GIVEN** Kantor Bali memiliki dua laptop berstatus `available` dan kondisi `good`
- **WHEN** `office_admin` Jakarta mengajukan permintaan peminjaman kedua laptop tersebut dan menyertakan estimasi tanggal kembali serta alasan
- **THEN** sistem membuat satu header permintaan berstatus `pending_approval` dengan dua item terpisah sementara `home_office_id` kedua laptop tetap Kantor Bali

### Requirement: Resolusi Konflik Persetujuan dan Wewenang Approval
Sistem MUST mengizinkan permintaan bersaing saat masih `pending_approval`, mengunci aset secara atomik saat disetujui oleh `office_admin` kantor asal atau override `company_admin`/`company_owner`, serta menolak otomatis item yang bersaing.

#### Scenario: Dua kantor meminta aset yang sama dan satu disetujui
- **GIVEN** Kantor Jakarta dan Kantor Surabaya sama-sama mengajukan permintaan untuk Laptop X dari Kantor Bali yang berstatus `pending_approval`
- **WHEN** `office_admin` Bali menyetujui permintaan Kantor Jakarta
- **THEN** item Laptop X terkunci untuk Jakarta dan item Laptop X pada permintaan Surabaya otomatis berubah menjadi `rejected` disertai notifikasi konflik

#### Scenario: Inventory Manager mencoba menyetujui peminjaman keluar
- **GIVEN** pengguna terotentikasi memiliki role `inventory_manager` di Kantor Bali
- **WHEN** pengguna mencoba menyetujui permintaan peminjaman keluar dari Kantor Bali
- **THEN** sistem menolak dengan HTTP `403 Forbidden`

### Requirement: Pembaruan Lokasi Fisik saat Serah Terima Penerimaan
Sistem MUST memperbarui `operational_status` menjadi `borrowed` dan `current_office_id` menjadi kantor peminjam hanya setelah kantor peminjam mengonfirmasi penerimaan fisik aset.

#### Scenario: Konfirmasi penerimaan fisik oleh kantor peminjam
- **GIVEN** permintaan peminjaman berada pada status `ready_for_handover`
- **WHEN** petugas Kantor Jakarta mengonfirmasi penerimaan barang
- **THEN** status transaksi menjadi `borrowed`, `operational_status` tiap item menjadi `borrowed`, dan `current_office_id` berpindah ke Kantor Jakarta dengan `home_office_id` tetap Kantor Bali

### Requirement: Pengembalian Sebagian dan Inspeksi Kondisi Aset Kembali
Sistem MUST mendukung pengajuan pengembalian per item serta memproses hasil inspeksi kondisi `good`, `damaged`, atau `lost` oleh kantor asal secara akurat.

#### Scenario: Pengembalian sebagian dengan satu item baik dan satu item rusak
- **GIVEN** transaksi peminjaman berisi Laptop 1 dan Laptop 2 sedang berstatus `borrowed`
- **WHEN** Kantor Jakarta mengembalikan Laptop 1 terlebih dahulu lalu Kantor Bali mengonfirmasi kondisi `good`, dan kemudian Laptop 2 dikembalikan dengan kondisi `damaged`
- **THEN** Laptop 1 kembali ke `available` di Kantor Bali dengan transaksi sementara `partially_returned`, lalu Laptop 2 berpindah ke Kantor Bali dengan `condition = damaged` dan `operational_status = under_maintenance` dan transaksi selesai

#### Scenario: Aset dilaporkan hilang selama peminjaman
- **GIVEN** aset berada dalam transaksi peminjaman aktif
- **WHEN** pengembalian/pelaporan menandai item tersebut sebagai `lost`
- **THEN** `operational_status` aset berubah menjadi `lost`, penyusutan dihentikan pada tanggal pelaporan, dan notifikasi dikirim ke `office_admin` asal serta `company_admin`/`company_owner`

### Requirement: Perpanjangan, Pembatalan, Kedaluwarsa, dan Keterlambatan Peminjaman
Sistem SHALL menangani pembatalan sebelum serah terima, kedaluwarsa otomatis permintaan `pending_approval`, penandaan `overdue` melewati tanggal kembali, dan perpanjangan yang disetujui kantor asal.

#### Scenario: Permintaan perpanjangan disetujui kantor asal
- **GIVEN** transaksi berstatus `borrowed` atau `overdue` dan peminjam mengajukan tanggal kembali baru yang lebih lambat
- **WHEN** `office_admin` kantor asal menyetujui perpanjangan tersebut
- **THEN** `expected_return_date` diperbarui ke tanggal baru dan status kembali menjadi `borrowed` bila tanggal baru berada di masa depan

#### Scenario: Permintaan kedaluwarsa otomatis
- **GIVEN** permintaan `pending_approval` telah melewati tanggal mulai yang diminta atau batas tunggu 7 hari
- **WHEN** evaluasi penjadwalan berjalan
- **THEN** status permintaan otomatis berubah menjadi `expired`
