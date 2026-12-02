# Proposal

## Why

AssetTrack membutuhkan fondasi monorepo, infrastruktur kontainer lokal, kerangka Modular Monolith backend, kerangka aplikasi mobile Expo, dan mekanisme isolasi data multi-tenant (PostgreSQL RLS + application guard) sebelum modul bisnis apa pun dibangun agar tidak terjadi kebocoran data antartenant maupun utang arsitektur di fase berikutnya.

## What Changes

- Menyiapkan struktur monorepo (`apps/api`, `apps/mobile`, `packages/api-client`) dan orkestrasi layanan lokal (PostgreSQL, MinIO, Mailpit, Redis).
- Membangun kerangka FastAPI Modular Monolith, konfigurasi Alembic, error envelope standar, dan pipeline generasi tipe TypeScript dari OpenAPI.
- Membangun mekanisme penegakan konteks tenant berbasis `company_id` dan PostgreSQL Row-Level Security (RLS) menggunakan role database non-superuser.
- Membangun kerangka navigasi Expo Router beserta komponen dasar penanganan 6 UI states wajib.

## Capabilities

### New Capabilities
- `multi-tenant-rls`: Penegakan isolasi data antartenant di tingkat sesi database dan dependency aplikasi menggunakan `company_id` serta bypass terkontrol untuk operasi lintas-tenant.
- `monorepo-infrastructure`: Fondasi struktur proyek monorepo, konfigurasi environment, format respons/error API standar, health check, dan state UI dasar mobile.

### Modified Capabilities
<!-- Tidak ada capability sebelumnya karena proyek greenfield -->

## Impact

- Menjadi dependensi wajib bagi seluruh modul berikutnya (`02-auth-and-rbac` hingga `09-dashboards-and-reports`).
- Memengaruhi konfigurasi database PostgreSQL (`app_user` non-superuser), skema Alembic awal, middleware FastAPI, dan struktur dasar aplikasi Expo.
