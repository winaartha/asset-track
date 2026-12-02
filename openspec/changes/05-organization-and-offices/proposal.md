# Proposal

## Why

Setiap perusahaan di AssetTrack memerlukan pengelolaan profil perusahaan, kategori aset dinamis, serta struktur kantor cabang yang dikendalikan oleh batas kuota paket langganan (`max_offices`) sebelum aset dan peminjaman dapat dikelola.

## What Changes

- Mengimplementasikan endpoint dan layar profil perusahaan serta CRUD kategori aset dinamis per perusahaan (termasuk 4 kategori default).
- Mengimplementasikan endpoint dan layar CRUD kantor cabang dengan validasi kuota `max_offices` dan proteksi Soft Lock pasca-downgrade.

## Capabilities

### New Capabilities
- `company-and-categories`: Pengelolaan informasi profil perusahaan serta manajemen kategori aset tetap yang dapat dikonfigurasi per perusahaan.
- `office-management`: Pengelolaan kantor cabang perusahaan beserta penegakan batas jumlah kantor sesuai paket langganan aktif.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah/melengkapi modul `companies` dan `offices` di `apps/api` serta layar Company Management dan Office Management di `apps/mobile`.
- Bergantung pada `01-platform-foundation` (RLS), `02-auth-and-rbac` (RBAC), dan `04-subscription-billing-and-super-admin` (`EntitlementGuard` `max_offices` & `soft_locked`).
