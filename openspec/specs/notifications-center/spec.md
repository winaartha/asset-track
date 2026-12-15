# notifications-center Specification

## Purpose

Mengirimkan dan menampilkan notifikasi In-App kepada pengguna terkait serta mengirimkan notifikasi email untuk alur wajib autentikasi dan event operasional/billing pada Paid Tier.

## Requirements

### Requirement: Pusat Notifikasi In-App per Pengguna
Sistem SHALL menyimpan notifikasi In-App per penerima untuk seluruh event peminjaman, aset rusak/hilang, dan billing, serta menyediakan aksi tandai sudah dibaca dan penghitung belum dibaca.

#### Scenario: Penerimaan notifikasi saat ada permintaan peminjaman baru
- **GIVEN** Kantor Jakarta mengajukan permintaan peminjaman aset milik Kantor Bali
- **WHEN** permintaan tersimpan
- **THEN** sistem membuat notifikasi In-App belum dibaca bagi `office_admin` Kantor Bali yang memuat tautan ke detail transaksi peminjaman

#### Scenario: Pengguna menandai notifikasi telah dibaca
- **GIVEN** pengguna memiliki notifikasi berstatus belum dibaca
- **WHEN** pengguna membuka notifikasi tersebut atau menekan "Tandai semua dibaca"
- **THEN** sistem mengubah status notifikasi menjadi dibaca dan mengurangi jumlah badge belum dibaca

### Requirement: Pengiriman Email Operasional dan Billing Berbasis Paket
Sistem MUST mengirim email autentikasi untuk seluruh tier dan mengirim email alert operasional serta billing hanya bagi perusahaan berpaket `Pro` atau `Enterprise`.

#### Scenario: Email alert dikirim saat aset dilaporkan hilang pada Paid Tier
- **GIVEN** perusahaan berlangganan paket `Pro`
- **WHEN** sebuah aset dilaporkan berstatus `lost` saat peminjaman
- **THEN** sistem membuat notifikasi In-App dan mengantrekan email peringatan ke `office_admin` kantor asal serta `company_admin`/`company_owner`
