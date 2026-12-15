# company-and-categories Specification

## Purpose

Mengelola informasi profil perusahaan serta daftar kategori aset tetap yang dapat disesuaikan oleh masing-masing perusahaan tanpa memengaruhi perusahaan lain.

## Requirements

### Requirement: Pembaruan Profil Perusahaan
Sistem SHALL mengizinkan `company_owner` dan `company_admin` membaca dan memperbarui informasi profil perusahaannya sendiri.

#### Scenario: Company Admin memperbarui alamat perusahaan
- **GIVEN** pengguna terotentikasi adalah `company_admin` pada Perusahaan A
- **WHEN** pengguna memperbarui nama atau alamat kontak Perusahaan A
- **THEN** sistem menyimpan perubahan pada Perusahaan A dan tidak memengaruhi data perusahaan lain

### Requirement: Manajemen Kategori Aset Dinamis per Perusahaan
Sistem MUST mengisolasi kategori aset per perusahaan, menyediakan empat kategori awal saat pendaftaran, dan mencegah penghapusan kategori yang masih digunakan oleh aset aktif.

#### Scenario: Penambahan kategori aset baru milik perusahaan
- **GIVEN** pengguna adalah `company_owner` atau `company_admin`
- **WHEN** pengguna menambahkan kategori baru dengan nama unik di perusahaannya
- **THEN** kategori tersebut tersedia untuk dipilih pada formulir aset di seluruh kantor perusahaan tersebut

#### Scenario: Penolakan penghapusan kategori yang masih dipakai aset
- **GIVEN** kategori "Elektronik & IT" masih direferensikan oleh minimal satu aset yang belum diarsipkan
- **WHEN** pengguna mencoba menghapus kategori tersebut
- **THEN** sistem menolak penghapusan dengan HTTP `409 Conflict`
