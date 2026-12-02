# Tasks

## 1. Monorepo & Docker Infrastructure

- [x] 1.1 Inisialisasi struktur folder monorepo (`apps/api`, `apps/mobile`, `packages/api-client`) dan root workspace config
- [x] 1.2 Buat `docker-compose.yml` untuk PostgreSQL 16, MinIO (S3 lokal + console), Mailpit (SMTP lokal), dan Redis beserta `.env.example`
- [x] 1.3 Buat script SQL init PostgreSQL untuk membuat role non-superuser `app_user` (`NOBYPASSRLS`) dan hak akses schema

## 2. Backend Core & RLS Engine (`apps/api`)

- [x] 2.1 Setup proyek Python 3.12 + FastAPI + Pydantic v2 + SQLAlchemy 2.0 async + Alembic
- [x] 2.2 Implementasi `core/config.py`, `core/database.py`, serta helper `get_tenant_db()` (`SET LOCAL app.current_company_id`) dan `get_bypass_rls_db()` (`SET LOCAL app.bypass_rls = 'on'`)
- [ ] 2.3 Implementasi global exception handlers untuk format standar `{"error": {"code", "message", "details"}}` dan pagination schema (maks. 100 item)
- [ ] 2.4 Implementasi adapter dasar `core/storage.py` (S3/MinIO) dan `core/email.py` (SMTP/Mailpit async) serta endpoint `GET /api/v1/health`

## 3. Mobile Foundation & Type-Safe Client (`apps/mobile` & `packages/api-client`)

- [ ] 3.1 Inisialisasi proyek Expo TypeScript + Expo Router dengan route groups `(auth)`, `(app)`, dan `(super-admin)`
- [ ] 3.2 Setup TanStack Query, Zustand, `expo-secure-store`, dan Axios/Fetch client dengan interceptor token
- [ ] 3.3 Siapkan pipeline generasi tipe TypeScript dari OpenAPI FastAPI ke `packages/api-client`
- [ ] 3.4 Bangun komponen reusable UI states: `LoadingState`, `EmptyState`, `ErrorState`, `ConfirmDialog`, `EntitlementLockBanner`, dan form error wrapper

## 4. Verification & Testing

- [ ] 4.1 Tulis integration test pytest untuk memverifikasi `app_user` menegakkan RLS dan `SET LOCAL` tidak bocor antar request di pool
- [ ] 4.2 Verifikasi `GET /api/v1/health` mengembalikan `200 OK` dan seluruh container Docker Compose berjalan sehat
