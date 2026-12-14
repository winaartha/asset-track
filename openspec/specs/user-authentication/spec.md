# user-authentication Specification

## Purpose

Mengatur siklus hidup identitas pengguna mulai dari registrasi perusahaan baru, login dengan token akses dan refresh, verifikasi email, hingga pemulihan kata sandi.

## Requirements

### Requirement: Registrasi Perusahaan dan Pemilik Awal
Sistem SHALL membuat satu pengguna berstatus `company_owner`, satu perusahaan baru, satu kantor utama, empat kategori aset bawaan, dan satu langganan paket Free aktif dalam satu transaksi saat registrasi berhasil.

#### Scenario: Registrasi dengan email yang belum terdaftar
- **GIVEN** pengguna belum memiliki akun di platform
- **WHEN** pengguna mengirim data registrasi valid berisi nama, email, password, nama perusahaan, dan nama kantor pertama
- **THEN** sistem membuat perusahaan beserta paket Free, kantor pertama, dan akun `company_owner` lalu mengirim email verifikasi

#### Scenario: Registrasi gagal karena email sudah digunakan
- **GIVEN** email telah terdaftar pada perusahaan lain di platform
- **WHEN** pengguna mengirim formulir registrasi dengan email yang sama
- **THEN** sistem menolak registrasi dengan error duplikasi dan tidak membuat perusahaan baru

### Requirement: Autentikasi Login dan Rotasi Refresh Token
Sistem MUST menerbitkan pasangan access token dan refresh token saat kredensial valid, memverifikasi token sebelum akses resource, dan merotasi refresh token pada setiap pembaruan sesi.

#### Scenario: Login berhasil dengan kredensial valid dan email terverifikasi
- **GIVEN** pengguna terdaftar memiliki status aktif dan email terverifikasi
- **WHEN** pengguna mengirim email dan password yang benar
- **THEN** sistem mengembalikan access token dan refresh token beserta profil role dan scope perusahaan/kantor

#### Scenario: Pembaruan sesi dengan refresh token yang telah dipakai atau dicabut
- **GIVEN** refresh token sudah pernah digunakan untuk rotasi atau telah logout
- **WHEN** klien mengirim kembali refresh token lama tersebut
- **THEN** sistem menolak permintaan dengan HTTP `401` dan mencabut rantai sesi terkait

### Requirement: Verifikasi Email dan Pemulihan Kata Sandi
Sistem SHALL menyediakan mekanisme verifikasi email menggunakan token sekali pakai serta alur lupa/reset kata sandi yang mencabut seluruh sesi lama setelah password diperbarui.

#### Scenario: Reset password berhasil dengan token valid
- **GIVEN** pengguna meminta reset password dan menerima token pemulihan melalui email
- **WHEN** pengguna mengirim token valid beserta password baru yang memenuhi kebijakan keamanan
- **THEN** sistem memperbarui hash password, menandai token terpakai, dan mencabut seluruh refresh token aktif pengguna tersebut
