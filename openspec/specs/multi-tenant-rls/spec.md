# multi-tenant-rls Specification

## Purpose

Menjamin isolasi data yang ketat antartenant perusahaan pada seluruh operasi pembacaan dan penulisan database sehingga pengguna dari satu perusahaan tidak pernah dapat mengakses data perusahaan lain.

## Requirements

### Requirement: Penegakan Konteks Tenant pada Setiap Request Terotentikasi
Sistem MUST mengikat setiap transaksi database dari pengguna perusahaan terotentikasi ke `company_id` milik pengguna tersebut sebelum mengeksekusi query bisnis apa pun.

#### Scenario: Query data tenant hanya mengembalikan data perusahaan sendiri
- **GIVEN** terdapat data milik Perusahaan A dan Perusahaan B di dalam database bersama
- **WHEN** pengguna Perusahaan A meminta daftar sumber daya milik perusahaan
- **THEN** sistem hanya mengembalikan data yang memiliki `company_id` milik Perusahaan A

#### Scenario: Penolakan akses lintas tenant meskipun ID sumber daya diketahui
- **GIVEN** pengguna Perusahaan A mengetahui pengenal unik milik sumber daya Perusahaan B
- **WHEN** pengguna Perusahaan A mengirim permintaan baca atau ubah terhadap pengenal unik tersebut
- **THEN** sistem menolak akses atau mengembalikan status tidak ditemukan tanpa membocorkan keberadaan data Perusahaan B

### Requirement: Reset Konteks Tenant pada Connection Pool
Sistem MUST membatasi masa berlaku konteks tenant hanya pada transaksi aktif dan membersihkannya setelah transaksi selesai agar konteks tidak terbawa ke request lain di connection pool.

#### Scenario: Request berurutan dari dua perusahaan berbeda pada koneksi pool yang sama
- **GIVEN** request pertama dijalankan oleh Perusahaan A dan selesai menggunakan koneksi database
- **WHEN** request kedua dari Perusahaan B memakai ulang koneksi dari pool yang sama
- **THEN** konteks sesi transaksi baru terikat ke Perusahaan B dan tidak melihat sisa konteks Perusahaan A

### Requirement: Bypass Konteks Tenant Terkontrol untuk Operasi Lintas Tenant
Sistem MUST hanya mengizinkan mode lintas tenant secara eksplisit pada alur autentikasi publik, penerimaan undangan, dan operasi platform Super Admin.

#### Scenario: Super Admin mengakses daftar perusahaan platform
- **GIVEN** pengguna terotentikasi memiliki role `super_admin` dengan `company_id` kosong
- **WHEN** pengguna mengakses endpoint administrasi platform
- **THEN** sistem mengaktifkan mode lintas tenant teraudit untuk membaca metadata perusahaan dan langganan

#### Scenario: Pengguna perusahaan mencoba memaksa parameter `company_id` lain
- **GIVEN** pengguna Perusahaan A mengirim payload atau query parameter dengan `company_id` milik Perusahaan B
- **WHEN** sistem memproses permintaan tersebut
- **THEN** sistem mengabaikan atau menolak nilai `company_id` eksternal dan tetap menggunakan `company_id` dari identitas pengguna terotentikasi
