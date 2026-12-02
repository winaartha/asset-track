# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 10, 21, dan 24. Tabel `notifications` hanya bergantung pada `companies` dan `users` (`02-auth-and-rbac`), sehingga dapat dibangun lebih awal agar `04-subscription-billing-and-super-admin`, `06-asset-management-and-qr`, dan `08-inter-office-borrowing` langsung dapat memancarkan notifikasi saat event terjadi.

## Goals / Non-Goals

**Goals:**
- Membangun `NotificationDispatcher` dengan interface `NotificationChannel` (`InAppChannel`, `EmailChannel`) yang siap ditambah `ExpoPushChannel` di Fase 2.
- Menyediakan polling/refresh badge unread yang ringan dan navigasi deep-link berdasarkan `reference_type` dan `reference_id`.

**Non-Goals:**
- Tidak mengimplementasikan pengiriman Expo Push Notification ke perangkat fisik pada Versi 1.0 (Fase 2).

## Decisions

1. **Notification Channel Abstraction**
   - *Rasional*: Event domain memanggil `NotificationDispatcher.dispatch(event)` secara seragam. `InAppChannel` menulis ke tabel `notifications`; `EmailChannel` mengecek entitlement `email_alerts` (kecuali email auth wajib) dan mengirim lewat `BackgroundTasks` / ARQ ke Mailpit.
2. **Referensi Deep Link Generik**
   - *Rasional*: Menggunakan pasangan kolom `reference_type` (`borrowing_request`, `asset`, `subscription`) dan `reference_id` (UUID) agar mobile dapat menavigasi ke layar tujuan tanpa *foreign key* kaku antartabel domain.

## Risks / Trade-offs

- **Kegagalan SMTP sementara saat event bisnis terjadi** → Mitigasi: pengiriman email berjalan asinkron setelah transaksi utama commit agar kegagalan email tidak me-rollback transaksi bisnis.
