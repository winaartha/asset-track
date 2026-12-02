# Proposal

## Why

Modul Billing Simulator (`04`), Manajemen Aset (`06`), dan Peminjaman Antarkantor (`08`) membutuhkan mekanisme pengiriman notifikasi In-App dan Email sejak awal mereka dibangun sehingga setiap event transaksi langsung memicu notifikasi tanpa menunggu fase akhir.

## What Changes

- Mengimplementasikan tabel `notifications`, abstraksi `NotificationDispatcher` (`InAppChannel` + `EmailChannel` via Mailpit), dan endpoint `/api/v1/notifications/*`.
- Membangun layar Notifications Center dan badge unread pada aplikasi mobile.

## Capabilities

### New Capabilities
- `notifications-center`: Pengiriman dan pengelolaan notifikasi In-App serta notifikasi email operasional/billing berbasis event.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah modul `notifications` di `apps/api` dan layar Notifications Center di `apps/mobile`.
- Menyediakan event dispatcher bagi modul `04`, `06`, dan `08` (hanya bergantung pada `01` dan `02`).
