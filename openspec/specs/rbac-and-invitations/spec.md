# rbac-and-invitations Specification

## Purpose

Menegakkan Role-Based Access Control (RBAC) tiga tingkat tanpa role karyawan umum, mengatur undangan anggota perusahaan/kantor, dan mencegah eskalasi hak akses.

## Requirements

### Requirement: Keanggotaan Perusahaan dan Pengikatan Kantor Tunggal
Sistem MUST membatasi setiap pengguna non-platform hanya pada satu perusahaan (`Strict Single-Company`) dan mengikat `office_admin` serta `inventory_manager` hanya pada satu kantor.

#### Scenario: Undangan `office_admin` mewajibkan satu kantor tujuan
- **GIVEN** `company_owner` mengundang anggota baru sebagai `office_admin` atau `inventory_manager`
- **WHEN** permintaan undangan tidak menyertakan `office_id` milik perusahaan yang sama
- **THEN** sistem menolak permintaan dengan error validasi

### Requirement: Validasi Kuota Pengguna saat Mengirim Undangan
Sistem MUST memeriksa batas `max_users` dari paket langganan perusahaan sebelum menerbitkan undangan anggota baru.

#### Scenario: Undangan ditolak ketika kuota pengguna paket Free penuh
- **GIVEN** perusahaan pada paket Free telah memiliki 3 pengguna aktif atau undangan tertunda
- **WHEN** `company_owner` mencoba mengundang pengguna ke-4
- **THEN** sistem menolak undangan dengan HTTP `403` dan kode error kuota pengguna tercapai

### Requirement: Pencegahan Privilege Escalation pada Pengelolaan Pengguna
Sistem MUST menolak setiap upaya mengundang, mempromosikan, atau mengubah pengguna menjadi role yang setara atau lebih tinggi di luar kewenangan aktor.

#### Scenario: Office Admin mencoba mengundang Company Admin
- **GIVEN** pengguna terotentikasi memiliki role `office_admin`
- **WHEN** pengguna mengirim undangan dengan target role `company_admin` atau untuk kantor lain
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`

#### Scenario: Inventory Manager mencoba mengelola pengguna
- **GIVEN** pengguna terotentikasi memiliki role `inventory_manager`
- **WHEN** pengguna mengakses endpoint undangan atau perubahan role pengguna
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`
