# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 8, 17, 18, dan 23. Paket langganan disimpan berbasis data (`subscription_plans`) agar limit dapat diatur dinamis tanpa mengubah kode aplikasi.

## Goals / Non-Goals

**Goals:**
- Merancang `EntitlementService` terpusat yang menghitung penggunaan saat ini (`offices_count`, `assets_count`, `users_count`) terhadap limit plan serta status `soft_locked`.
- Mengimplementasikan `PaymentProviderAdapter` dengan `InternalSimulatorAdapter` untuk pengujian deterministik.
- Menyediakan conditional route `(super-admin)` di Expo Router untuk role `super_admin`.

**Non-Goals:**
- Tidak mengintegrasikan gateway produksi Midtrans/Xendit maupun IAP store pada Versi 1.0 (disiapkan di Fase 2 melalui adapter yang sama).

## Decisions

1. **Entitlement Evaluasi Dinamis vs Flag `soft_locked` Tersimpan**
   - *Rasional*: Saat downgrade atau penurunan dari `past_due`, sistem menghitung apakah `active_offices > max_offices` OR `active_assets > max_assets` OR `active_users > max_users` dan menyimpannya pada kolom `soft_locked` (serta dievaluasi ulang setiap kali paket naik atau aset/user/kantor berkurang) agar pengecekan guard selalu cepat dan akurat.
2. **Payment Provider Adapter Pattern**
   - *Rasional*: `BillingService` hanya berkomunikasi dengan interface `PaymentProviderAdapter.create_checkout(invoice)` dan `handle_callback(payload)`. `InternalSimulatorAdapter` mengeksekusi callback lokal yang memicu state machine invoice/subscription yang sama persis dengan webhook gateway nyata.
3. **Alat Pengujian Waktu (Testing Accelerator untuk Tugas Akhir)**
   - *Rasional*: Di layar Super Admin (atau dev testing endpoint), Super Admin dapat memicu simulasi perpanjangan jatuh tempo / percepatan akhir `grace_period` agar `AC-07` mudah didemokan tanpa menunggu 7 atau 30 hari nyata.

## Risks / Trade-offs

- **Konflik akses `Super Admin` ke data operasional tenant** → Mitigasi: layar Super Admin hanya menampilkan metadata `companies`, `subscriptions`, `invoices`, dan `subscription_plans` (tidak menampilkan data aset/dokumen internal perusahaan).
