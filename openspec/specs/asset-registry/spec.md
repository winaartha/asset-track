# asset-registry Specification

## Purpose

Mengelola pencatatan aset tetap per kantor beserta kepemilikan resmi, lokasi fisik, validasi kuota paket, foto aset, pencarian terfilter, dan riwayat aktivitas permanen.

## Requirements

### Requirement: Pembuatan Aset Tetap dengan Atribut Wajib dan Kuota Paket
Sistem MUST memvalidasi seluruh atribut wajib aset, keunikan kode aset dalam perusahaan, serta kuota `max_assets` paket sebelum menyimpan aset baru.

#### Scenario: Pembuatan aset berhasil pada kantor yang sah
- **GIVEN** perusahaan masih memiliki sisa kuota aset dan pengguna berwenang pada Kantor A
- **WHEN** pengguna mengirim data aset baru yang valid beserta `home_office_id` Kantor A
- **THEN** sistem menyimpan aset dengan `current_office_id` sama dengan `home_office_id` dan mencatat log `ASSET_CREATED`

#### Scenario: Penolakan pembuatan aset saat kuota `max_assets` habis
- **GIVEN** perusahaan pada paket Free telah memiliki 25 aset aktif
- **WHEN** pengguna mencoba menambahkan aset ke-26
- **THEN** sistem menolak dengan HTTP `403` dan pesan informasi batas kuota tercapai

### Requirement: Pemisahan Kantor Pemilik Resmi dan Lokasi Fisik
Sistem SHALL menyimpan `home_office_id` dan `current_office_id` secara terpisah untuk membedakan kepemilikan resmi dari lokasi fisik aset saat ini.

#### Scenario: Aset baru dibuat di kantor asal
- **GIVEN** aset baru didaftarkan di Kantor Bali
- **WHEN** aset selesai disimpan
- **THEN** baik `home_office_id` maupun `current_office_id` merujuk pada Kantor Bali

### Requirement: Pengunggahan Foto Aset dengan Validasi Keamanan File
Sistem MUST memvalidasi tipe gambar dan batas ukuran unggahan foto aset sebelum menyimpannya, dengan maksimal 5 foto per aset.

#### Scenario: Unggah foto aset format valid
- **GIVEN** aset telah terdaftar dan memiliki kurang dari 5 foto
- **WHEN** pengguna mengunggah file gambar JPEG/PNG/WebP berukuran maksimal 5 MB
- **THEN** sistem menyimpan foto ke penyimpanan objek dengan nama unik dan menautkan URL-nya ke aset

#### Scenario: Penolakan file non-gambar pada endpoint foto aset
- **GIVEN** pengguna mencoba mengunggah file executable atau dokumen teks ke endpoint foto aset
- **WHEN** sistem memeriksa magic bytes dan tipe MIME file
- **THEN** sistem menolak unggahan dengan HTTP `422 Unprocessable Entity`

### Requirement: Pencatatan Riwayat Aktivitas Aset Append-Only
Sistem MUST merekam setiap pembuatan, perubahan atribut, perubahan kondisi/status, pengarsipan, dan mutasi transaksi aset ke dalam riwayat aktivitas yang tidak dapat diubah atau dihapus pengguna.

#### Scenario: Perubahan spesifikasi aset terekam pada riwayat aktivitas
- **GIVEN** aset telah tersimpan di sistem
- **WHEN** pengguna memperbarui nama atau nomor seri aset tersebut
- **THEN** sistem menyimpan entri riwayat aktivitas baru berisi identitas aktor, waktu, nilai lama, dan nilai baru
