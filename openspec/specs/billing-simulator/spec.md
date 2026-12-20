# billing-simulator Specification

## Purpose

Menyediakan mekanisme pembuatan invoice dan simulasi pembayaran langganan sukses maupun gagal secara deterministik untuk menguji alur upgrade, perpanjangan, pembatalan, dan riwayat pembayaran.

## Requirements

### Requirement: Simulasi Pembayaran Upgrade Paket
Sistem SHALL menerbitkan invoice berstatus `pending` saat `company_owner` memilih upgrade dan langsung mengaktifkan paket baru apabila simulasi pembayaran berhasil.

#### Scenario: Upgrade dari paket Free ke Pro berhasil disimulasikan
- **GIVEN** `company_owner` perusahaan paket `Free` memilih upgrade ke paket `Pro`
- **WHEN** pengguna menekan aksi "Simulasikan Bayar Sukses" pada layar checkout simulator
- **THEN** invoice berubah menjadi `paid`, paket perusahaan langsung aktif ke `Pro` dengan kuota baru, dan transaksi tercatat pada riwayat pembayaran

#### Scenario: Simulasi pembayaran gagal saat upgrade awal
- **GIVEN** `company_owner` sedang berada pada layar checkout simulator untuk upgrade ke `Pro`
- **WHEN** pengguna menekan aksi "Simulasikan Bayar Gagal"
- **THEN** invoice tercatat berstatus `failed`, paket perusahaan tetap `Free`, dan notifikasi gagal bayar dibuat

### Requirement: Kewenangan Pembatalan dan Pengelolaan Billing oleh Company Owner
Sistem MUST membatasi aksi upgrade, downgrade, pembatalan, dan simulasi pembayaran hanya untuk `company_owner`, sementara `company_admin` hanya memiliki akses baca.

#### Scenario: Company Admin mencoba memicu upgrade paket
- **GIVEN** pengguna terotentikasi memiliki role `company_admin`
- **WHEN** pengguna mengirim permintaan upgrade atau pembatalan subscription
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`
