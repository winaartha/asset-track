# packages/api-client

Klien API TypeScript **type-safe** yang di-generate dari skema OpenAPI FastAPI
(`apps/api`).

## Cara kerja

1. `npm run generate:api-client` menjalankan `scripts/generate.mjs`.
2. Skrip memanggil `apps/api/scripts/export_openapi.py`, yang mengimpor
   `app.main:app` dan menulis `app.openapi()` ke JSON — **tanpa** menyalakan
   uvicorn, database, atau Docker (skema dibangun dari definisi route).
3. `openapi-typescript` mengubah skema tersebut menjadi
   `src/generated/schema.d.ts`.
4. `src/index.ts` me-re-export tipe DTO dan endpoint client yang siap dipakai
   `apps/mobile`.

`src/generated/schema.d.ts` **di-commit** supaya `npm run typecheck` dan build
mobile berjalan tanpa toolchain Python. Jalankan ulang codegen setiap kali
schema Pydantic/route berubah.

## Perintah

Dari root repo:

```bash
npm run generate:api-client            # ekspor schema FastAPI + generate tipe
npm run generate:api-client -- --check # exit 1 bila file generated sudah usang
npm run generate:api-client -- --input openapi.json
npm run generate:api-client -- --url http://localhost:8000/openapi.json
npm run generate:api-client -- --python C:\Python312\python.exe
```

Dari folder ini:

```bash
npm run generate
npm run generate:check
npm run typecheck
npm test
```

## Pemakaian di `apps/mobile`

`apps/mobile` sudah mendeklarasikan `@asset-track/api-client` sebagai
dependency workspace. `src/lib/api.ts` menyambungkan client hasil generate ke
HTTP client aplikasi (bearer token, refresh saat `401`, `ApiError`):

```ts
import { api } from "@/lib/api";

const health = await api.health.get();
//    ^? HealthResponse = { status: "ok" | "degraded"; environment: string; ... }
```

`API_ROUTES` berisi path relatif (tanpa `/api/v1`, karena prefix diurus HTTP
client). Nilainya di-*check* terhadap schema generated saat compile-time, jadi
route yang salah atau DTO yang berubah langsung gagal di `tsc`.

## Menambah endpoint baru

1. Tambahkan route + model Pydantic di `apps/api` (sertakan `response_model`
   agar schema-nya kaya).
2. `npm run generate:api-client`.
3. Tambahkan helper di `src/index.ts` (contoh pola `health`) dan gunakan lewat
   `api` di mobile.
4. Commit `src/generated/schema.d.ts` bersama perubahannya.
