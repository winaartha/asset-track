# subscription-entitlements Specification

## Purpose

Mengelola paket langganan perusahaan (`Free`, `Pro`, `Enterprise`) berbasis Feature Entitlement beserta kebijakan kuota, Soft Lock saat melebihi kuota pasca-downgrade, dan masa tenggang gagal bayar.

## Requirements

### Requirement: Pengikatan Subscription pada Tingkat Perusahaan dengan Tiga Paket
Sistem SHALL mengikat tepat satu subscription aktif pada setiap `company_id` yang merujuk pada salah satu dari tiga tingkatan paket: `Free`, `Pro`, atau `Enterprise`.

#### Scenario: Perusahaan baru menerima paket Free secara otomatis
- **GIVEN** perusahaan baru selesai didaftarkan
- **WHEN** `company_owner` membuka halaman langganan
- **THEN** sistem menampilkan paket aktif `Free` beserta kuota maks 1 kantor, 25 aset, dan 3 pengguna

### Requirement: Kebijakan Soft Lock Tanpa Penghapusan Data saat Downgrade Melebihi Kuota
Sistem MUST mempertahankan seluruh data yang sudah ada saat perusahaan melakukan downgrade dan menerapkan Soft Lock apabila jumlah kantor, aset, atau pengguna melebihi batas paket baru.

#### Scenario: Perusahaan dengan 2 kantor dan 30 aset turun ke paket Free
- **GIVEN** perusahaan memiliki 2 kantor, 30 aset, dan 1 pinjaman aktif berstatus `borrowed` lalu turun ke paket `Free`
- **WHEN** `company_owner` atau staf mencoba menambah aset baru, kantor baru, atau peminjaman baru
- **THEN** sistem menolak pembuatan baru dengan status Soft Lock, tetap mengizinkan pembacaan seluruh data lama, dan tetap mengizinkan penyelesaian pengembalian pinjaman yang masih aktif

### Requirement: Masa Tenggang 7 Hari untuk Kegagalan Perpanjangan
Sistem MUST mengubah status langganan menjadi `past_due` selama 7 hari saat pembayaran perpanjangan gagal sebelum menurunkannya secara otomatis ke paket Free.

#### Scenario: Pembayaran perpanjangan gagal dan melewati masa tenggang
- **GIVEN** langganan paket Pro gagal diperpanjang dan berstatus `past_due` selama lebih dari 7 hari
- **WHEN** job evaluasi masa tenggang dijalankan
- **THEN** sistem menurunkan langganan perusahaan tersebut ke paket `Free` dan mengaktifkan Soft Lock bila pemakaian melebihi batas paket Free
