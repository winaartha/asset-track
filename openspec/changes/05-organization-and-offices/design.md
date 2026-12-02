# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 3, 7, 8, dan 25. Tabel `companies`, `offices`, dan `asset_categories` diinisialisasi saat onboarding (`02-auth-and-rbac`) dan dikelola secara penuh pada modul ini.

## Goals / Non-Goals

**Goals:**
- Menyediakan CRUD `offices` dan `asset_categories` yang aman dengan PostgreSQL RLS dan `EntitlementGuard`.
- Mencegah penghapusan kantor (`is_primary=true` atau kantor yang masih memiliki aset/user/pinjaman aktif) secara sembarangan.

**Non-Goals:**
- Tidak membangun perpindahan aset otomatis saat kantor dinonaktifkan pada Versi 1.0 (kantor yang masih memiliki aset aktif tidak dapat dinonaktifkan sebelum aset dipindahkan/diarsipkan).

## Decisions

1. **Kategori Unik Case-Insensitive per `company_id`**
   - *Rasional*: Gunakan functional unique index `UNIQUE(company_id, lower(name))` agar tidak ada duplikasi "Laptop" dan "laptop" dalam satu perusahaan.
2. **Soft Deactivation untuk Kantor (`is_active`)**
   - *Rasional*: Kantor cabang yang memiliki riwayat peminjaman tidak dihapus fisik demi menjaga keutuhan audit trail; penonaktifan ditolak bila masih ada aset aktif (`archived_at IS NULL`) atau transaksi peminjaman terbuka di kantor tersebut.
3. **Kode Kantor Singkat (`code`)**
   - *Rasional*: Setiap kantor memiliki `code` pendek unik per company (mis. `JKT`, `BALI`, `SBY`) yang dipakai untuk membentuk saran `asset_code` otomatis (`AST-{OFFICE_CODE}-{SEQ}`).

## Risks / Trade-offs

- **Race condition saat membuat kantor mendekati batas kuota** → Mitigasi: lakukan lock baris `subscriptions` perusahaan (`SELECT ... FOR UPDATE`) atau transaksi serializable ringan saat mengecek jumlah kantor aktif terhadap `max_offices`.
