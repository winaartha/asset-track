# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 2, 10, 23, 24, 25, dan 26. Proyek ini dibangun dari nol sebagai monorepo agar kontrak API FastAPI (OpenAPI) tersinkronisasi ke aplikasi mobile React Native TypeScript secara type-safe, serta menjaga isolasi multi-tenant sejak migrasi database pertama.

## Goals / Non-Goals

**Goals:**
- Menyusun monorepo `apps/api` (FastAPI Modular Monolith), `apps/mobile` (Expo + Expo Router), dan `packages/api-client` (hasil codegen OpenAPI).
- Mengonfigurasi Docker Compose untuk PostgreSQL 16+, MinIO (S3-compatible), Mailpit (SMTP lokal), dan Redis.
- Menegakkan PostgreSQL RLS pada koneksi async SQLAlchemy 2.0 menggunakan role DB non-superuser (`app_user`).
- Menyediakan kerangka exception handler global, pagination helper, dan UI state primitives di mobile.

**Non-Goals:**
- Belum mengimplementasikan tabel atau endpoint domain bisnis (auth, asset, borrowing, subscription) — semua dibangun pada modul `02`–`09`.
- Tidak membangun arsitektur microservices maupun mekanisme offline sync queue.

## Decisions

1. **Shared Database + Shared Schema + RLS dengan Role Non-Superuser (`app_user`)**
   - *Rasional*: PostgreSQL secara default membypass RLS untuk pemilik tabel atau role `SUPERUSER`/`BYPASSRLS`. Karena itu migrasi Alembic dijalankan dengan role migration/owner, sedangkan runtime FastAPI terhubung memakai `app_user` (`NOBYPASSRLS`) dengan `FORCE ROW LEVEL SECURITY` pada seluruh tabel tenant.
   - *Alternatif*: Database-per-tenant (ditolak karena overhead migrasi Alembic dan pooling ratusan database) atau Schema-per-tenant (ditolak karena kerumitan koneksi dinamis SQLAlchemy).

2. **Context Binding via `SET LOCAL` per Transaksi**
   - *Rasional*: Dalam connection pool async, `SET` bersifat session-scoped dan berisiko bocor ke request lain. Penggunaan `SET LOCAL app.current_company_id = :cid` menjamin reset otomatis saat `COMMIT` atau `ROLLBACK`.
   - *Template Policy SQL*:
     ```sql
     CREATE POLICY tenant_isolation_policy ON <table_name>
     USING (
       current_setting('app.bypass_rls', true) = 'on'
       OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid
     )
     WITH CHECK (
       current_setting('app.bypass_rls', true) = 'on'
       OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid
     );
     ```

3. **Monorepo + OpenAPI TypeScript Codegen**
   - *Rasional*: `openapi-typescript` / `orval` membaca `/openapi.json` dari FastAPI dan menghasilkan DTO TypeScript + hooks untuk TanStack Query sehingga mencegah mismatch tipe antara backend dan mobile.

4. **Expo (CNG / Dev Client) + Expo Router + TanStack Query + Zustand**
   - *Rasional*: Expo Router menyediakan route groups `(auth)`, `(app)`, dan `(super-admin)` serta deep linking siap pakai untuk QR dan notifikasi.

## Risks / Trade-offs

- **RLS memblokir query awal bila session variable belum diset** → Mitigasi: seluruh dependency DB di FastAPI wajib melewati `get_tenant_db()` (set `company_id`) atau `get_public_or_platform_db()` (set `bypass_rls='on'` secara eksplisit dan teraudit).
- **Keterlambatan sinkronisasi OpenAPI ke mobile** → Mitigasi: sediakan skrip monorepo (`generate:api-client`) yang dijalankan tiap ada perubahan schema Pydantic.
