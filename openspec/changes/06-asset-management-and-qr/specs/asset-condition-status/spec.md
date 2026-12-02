# Spec Delta

## Purpose

Memisahkan kondisi fisik aset dengan status operasional serta menjamin seluruh kombinasi dan transisi status tidak pernah menghasilkan keadaan aset yang bertentangan.

## ADDED Requirements

### Requirement: Validasi Kombinasi Kondisi Fisik dan Status Operasional
Sistem MUST menolak setiap kombinasi status `available` dengan kondisi `damaged` atau `under_repair` agar aset rusak tidak tersedia untuk peminjaman.

#### Scenario: Penolakan pengaturan aset rusak menjadi tersedia
- **GIVEN** aset memiliki kondisi fisik `damaged` atau `under_repair`
- **WHEN** pengguna mencoba mengatur status operasional aset menjadi `available`
- **THEN** sistem menolak perubahan dengan HTTP `422` dan menjelaskan ketidaksesuaian kondisi dengan status

### Requirement: Otomatisasi Transisi ke Pemeliharaan saat Aset Dilaporkan Rusak
Sistem SHALL memindahkan status operasional aset `available` secara otomatis ke `under_maintenance` ketika kondisi fisiknya diubah menjadi `damaged` atau `under_repair`.

#### Scenario: Aset tersedia dilaporkan mengalami kerusakan
- **GIVEN** aset berstatus `available` dengan kondisi `good`
- **WHEN** `inventory_manager` mengubah kondisi aset menjadi `damaged`
- **THEN** sistem memperbarui `condition` menjadi `damaged` dan otomatis mengubah `operational_status` menjadi `under_maintenance`

### Requirement: Penguncian Perubahan Manual Status Aset yang Sedang Dipinjam
Sistem MUST melarang perubahan status operasional aset `borrowed` menjadi `available` melalui form edit aset biasa; pengembalian wajib melalui alur transaksi peminjaman.

#### Scenario: Percobaan mengubah status aset dipinjam secara manual
- **GIVEN** aset sedang berstatus operasional `borrowed` dalam transaksi peminjaman aktif
- **WHEN** pengguna mencoba mengubah status operasional menjadi `available` lewat endpoint edit aset
- **THEN** sistem menolak permintaan dengan HTTP `409 Conflict`

### Requirement: Kewenangan Status Terminal Retired dan Lost
Sistem MUST membatasi perubahan atau reaktivasi status terminal `retired` dan `lost` hanya kepada `office_admin`, `company_admin`, atau `company_owner`.

#### Scenario: Inventory Manager mencoba mengubah aset menjadi Retired
- **GIVEN** pengguna terotentikasi memiliki role `inventory_manager`
- **WHEN** pengguna mencoba mengubah `operational_status` aset menjadi `retired` atau `lost`
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`
