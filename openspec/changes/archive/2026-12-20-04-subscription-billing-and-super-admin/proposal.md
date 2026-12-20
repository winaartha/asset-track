# Proposal

## Why

Monetisasi SaaS membutuhkan mesin Feature Entitlement untuk 3 paket (`Free`, `Pro`, `Enterprise`), alur simulasi pembayaran yang dapat diuji secara deterministik hingga tahap testing (*Payment Adapter Pattern*), aturan Soft Lock pasca-downgrade serta Grace Period 7 hari, dan layar administrasi platform bagi `Super Admin` di dalam aplikasi mobile yang sama.

## What Changes

- Mengimplementasikan tabel dan engine `subscription_plans` dan `subscriptions` berbasis Feature Entitlement.
- Mengimplementasikan `PaymentProviderAdapter` dan `InternalSimulatorAdapter` beserta tabel `invoices`, alur upgrade, downgrade (Soft Lock), perpanjangan, pembatalan, dan Grace Period 7 hari (`past_due`).
- Mengimplementasikan modul `super_admin` (backend + layar mobile kondisional) untuk mengelola daftar perusahaan, memantau subscription, serta mengubah paket/limit untuk testing.

## Capabilities

### New Capabilities
- `subscription-entitlements`: Manajemen 3 paket langganan, evaluasi kuota/fitur, Soft Lock pasca-downgrade, dan Grace Period 7 hari saat perpanjangan gagal.
- `billing-simulator`: Pembuatan invoice dan simulasi checkout pembayaran sukses/gagal berbasis pola adapter untuk pengujian end-to-end.
- `super-admin-console`: Antarmuka dan endpoint khusus Super Admin untuk mengelola tenant perusahaan, konfigurasi paket, dan status langganan.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah modul `subscriptions` dan `super_admin` di `apps/api` serta layar Subscription Management & Super Admin di `apps/mobile`.
- Memengaruhi seluruh modul berkuota/berfitur berbayar berikutnya (`05-organization-and-offices`, `06-asset-management-and-qr`, `08-inter-office-borrowing`, `09-dashboards-and-reports`) serta terhubung ke `03-notifications-center`.
