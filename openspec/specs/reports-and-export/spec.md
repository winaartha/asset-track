# reports-and-export Specification

## Purpose

Menyediakan 10 laporan aset, peminjaman, kondisi, aktivitas, dan penyusutan beserta kemampuan ekspor ke format CSV dan PDF sesuai batasan paket langganan.

## Requirements

### Requirement: Pembatasan Laporan Lanjutan dan Ekspor CSV/PDF pada Paid Tier
Sistem MUST mengizinkan akses 10 laporan lengkap serta ekspor file `.csv` dan `.pdf` untuk perusahaan berpaket `Pro` atau `Enterprise`, dan membatasi akun `Free` hanya pada laporan dasar in-app tanpa ekspor.

#### Scenario: Pengguna Paid Tier mengekspor laporan penyusutan ke CSV dan PDF
- **GIVEN** perusahaan berlangganan paket `Pro` dan pengguna memiliki hak akses laporan (`company_owner`, `company_admin`, atau `office_admin` untuk kantornya)
- **WHEN** pengguna memilih Laporan Penyusutan Aset dan meminta ekspor format CSV atau PDF
- **THEN** sistem mengembalikan file `.csv` atau `.pdf` yang valid beserta seluruh data sesuai filter dan disclaimer penyusutan

#### Scenario: Pengguna Free Tier mencoba mengekspor laporan
- **GIVEN** perusahaan berlangganan paket `Free`
- **WHEN** pengguna memanggil endpoint ekspor CSV atau PDF
- **THEN** sistem menolak permintaan dengan HTTP `403` dan informasi bahwa ekspor memerlukan paket berbayar

### Requirement: Pembatasan Cakupan Data Laporan untuk Office Admin
Sistem SHALL membatasi data laporan yang dilihat atau diekspor oleh `office_admin` hanya mencakup aset dan transaksi yang melibatkan kantor tempat ia ditugaskan.

#### Scenario: Office Admin menarik laporan seluruh aset
- **GIVEN** pengguna adalah `office_admin` pada Kantor Jakarta di perusahaan yang memiliki Kantor Jakarta dan Bali
- **WHEN** pengguna membuka Laporan Seluruh Aset
- **THEN** sistem hanya menampilkan aset yang berafiliasi dengan Kantor Jakarta
