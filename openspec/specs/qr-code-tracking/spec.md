# qr-code-tracking Specification

## Purpose

Menyediakan pengenal QR Code unik untuk setiap aset, kemampuan menampilkan dan membagikan gambar QR satuan, serta pemindaian kamera untuk membuka detail aset secara aman.

## Requirements

### Requirement: Pembuatan Payload QR Code Unik per Aset
Sistem MUST menghasilkan `qr_payload` unik secara otomatis saat aset dibuat dan menyediakannya pada detail aset agar dapat dirender sebagai QR Code.

#### Scenario: Aset baru otomatis memiliki QR payload
- **GIVEN** pengguna berhasil membuat aset baru
- **WHEN** pengguna membuka layar detail aset
- **THEN** sistem menampilkan gambar QR Code berdasarkan `qr_payload` unik milik aset tersebut beserta opsi simpan atau bagikan

### Requirement: Pencarian Aset dari Pemindaian QR Code Terisolasi Tenant
Sistem MUST mencari aset berdasarkan `qr_payload` hanya di dalam ruang lingkup `company_id` pengguna yang sedang login.

#### Scenario: Pemindaian QR Code aset milik perusahaan sendiri
- **GIVEN** pengguna Perusahaan A memindai QR Code aset milik Perusahaan A
- **WHEN** aplikasi mobile mengirim `qr_payload` ke endpoint lookup QR
- **THEN** sistem mengembalikan data detail aset dan aplikasi menavigasi pengguna ke halaman Asset Detail

#### Scenario: Pemindaian QR Code milik perusahaan lain atau tidak dikenal
- **GIVEN** pengguna Perusahaan A memindai QR Code aset milik Perusahaan B atau QR sembarang
- **WHEN** aplikasi mobile mengirim payload tersebut ke backend
- **THEN** sistem mengembalikan HTTP `404 Not Found` dan aplikasi menampilkan pesan bahwa aset tidak ditemukan di perusahaan pengguna
