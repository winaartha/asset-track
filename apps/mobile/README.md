# apps/mobile

Aplikasi **React Native + Expo + TypeScript** (Expo Router) untuk AssetTrack.

Fondasi navigasi (task `3.1`) dan data layer (task `3.2`) sudah tersedia: proyek
Expo, Expo Router, tiga route group utama, deep link scheme `assettrack://`,
TanStack Query, Zustand (auth + tema), token di secure storage, dan HTTP client
dengan bearer token + error envelope. Task `3.3` menambahkan tipe DTO/endpoint
type-safe dari OpenAPI (`@asset-track/api-client`). Task `3.4` menambahkan token
tema lengkap (light/dark) dan komponen reusable untuk enam UI state wajib.

Modul `02-auth-and-rbac` task `3.1` mengganti placeholder route `(auth)` dengan
layar Login, Register (perusahaan + kantor pertama), Verifikasi Email, Lupa Kata
Sandi, dan Reset Kata Sandi. Form memakai React Hook Form + Zod, pesan error
inline dari `TextField`, satu Primary CTA per layar, serta `LoadingState` /
`ErrorState` untuk proses verifikasi.

## Struktur

```
apps/mobile/
├── app/                        # file-based routes (Expo Router)
│   ├── _layout.tsx             # AppProviders + gate hidrasi sesi
│   ├── index.tsx               # entry: redirect sesuai role sesi
│   ├── +not-found.tsx
│   ├── (auth)/                 # publik
│   │   ├── _layout.tsx
│   │   ├── login.tsx
│   │   ├── register.tsx
│   │   ├── forgot-password.tsx
│   │   ├── verify-email.tsx
│   │   └── reset-password.tsx
│   ├── (app)/                  # pengguna tenant (company/office)
│   │   ├── _layout.tsx
│   │   ├── dashboard.tsx
│   │   └── assets.tsx
│   └── (super-admin)/          # kondisional: hanya super_admin
│       ├── _layout.tsx
│       └── companies.tsx
├── src/
│   ├── components/
│   │   ├── auth/               # AuthScreen, AuthResult, PasswordField, links
│   │   ├── placeholder-screen.tsx
│   │   └── ui/                 # 6 UI state components + Button/Skeleton
│   ├── constants/env.ts        # EXPO_PUBLIC_API_URL (build-time)
│   ├── hooks/use-theme.ts      # palet aktif (mode + preferensi OS)
│   ├── lib/
│   │   ├── api.ts              # endpoint typed dari @asset-track/api-client
│   │   ├── api-client.ts       # instance HTTP client aplikasi
│   │   ├── api-error.ts        # ApiError + parsing error envelope
│   │   ├── auth-service.ts     # login/register/verify/reset + sesi
│   │   ├── error-message.ts    # pesan ramah dari ApiError
│   │   ├── http.ts             # fetch wrapper (token, refresh, query)
│   │   ├── key-value.ts        # kontrak storage + memori
│   │   ├── runtime.ts          # singleton tokenStore
│   │   ├── session.ts          # tipe Session/Role + validasi
│   │   ├── storage.ts          # SecureStore (native) / localStorage (web)
│   │   ├── token-refresh.ts    # single-flight rotasi refresh token
│   │   ├── token-store.ts      # simpan access & refresh token
│   │   └── validation/auth.ts  # skema Zod form (auth)
│   ├── providers/              # AppProviders (QueryClient, hidrasi auth)
│   ├── store/                  # auth-store, auth (hooks), theme-store
│   └── theme/tokens.ts         # warna light/dark, spacing, tipografi, badge
├── tests/                      # unit test Node (`npm test`)
├── app.json                    # Expo config (scheme: assettrack)
├── tsconfig.json
├── tsconfig.test.json          # typecheck untuk tests/
└── package.json
```

## Menjalankan

Dari root repo:

```bash
npm run dev:mobile          # expo start
```

Atau di folder ini:

```bash
npm start                   # expo start
npm run android             # expo start --android
npm run ios                 # expo start --ios
npm run web                 # expo start --web
npm run typecheck           # tsc --noEmit (app)
npm run typecheck:test      # tsc -p tsconfig.test.json (tests)
npm test                    # unit test (node:test, tanpa emulator)
```

Backend API dibaca dari `EXPO_PUBLIC_API_URL` (lihat `.env.example`); nilai
di-inline saat build oleh Expo. Default `http://localhost:8000`.

- Emulator Android: `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`
- Perangkat fisik: pakai IP LAN mesin yang menjalankan API

## Data Layer

**Server state (TanStack Query)** — `AppProviders` membuat satu `QueryClient`
dengan default online-first: `staleTime` 30 dtk, `retry` 2, refetch saat
reconnect, tanpa refetch-on-window-focus.

**Client state (Zustand)**

| Store | Isi |
|---|---|
| `src/store/auth.ts` | `session` (`user`, `role`, `companyId`, `officeId`), `status` |
| `src/store/theme-store.ts` | `mode`: `light` \| `dark` \| `system` |

Guard rute memakai `useSession()` sehingga langsung re-render saat login/logout.
`status` bernilai `loading` sampai hidrasi selesai, jadi aplikasi tidak
"berkedip" ke halaman login saat sesi tersimpan dipulihkan.

**Token** — access & refresh token hanya disimpan di `expo-secure-store`
(terenkripsi di iOS/Android). Tidak pernah masuk ke state Zustand. Di web
(SecureStore tidak tersedia) adapter jatuh ke `localStorage`.

**HTTP client** — `apiClient` (`src/lib/api-client.ts`) membungkus `fetch`:

```ts
import { apiClient } from "@/lib/api-client";
import { ApiError } from "@/lib/api-error";

const page = await apiClient.get<Paginated<Asset>>("/assets", {
  query: { limit: 20, offset: 0 },
});
```

- `Authorization: Bearer <access token>` otomatis; `auth: false` untuk endpoint publik.
- `401` → satu kali refresh token lalu retry. Refresh memakai *single-flight*
  (`src/lib/token-refresh.ts`): request paralel yang sama-sama terkena `401`
  menunggu satu promise `/auth/refresh` dan menyimpan pasangan token hasil
  rotasi ke `tokenStore` (refresh berevolusi, jadi dua permintaan bersamaan
  tidak boleh memakai token lama).
- Bila refresh gagal / refresh token tidak ada / dicabut, token dibersihkan
  dan `signOut()` dipanggil; guard `(app)` dan `(super-admin)` otomatis
  mengarahkan pengguna kembali ke `/(auth)/login`.
- Semua kegagalan menjadi `ApiError` (`status`, `code`, `message`, `details`)
  sesuai envelope backend `{"error": {"code", "message", "details"}}`, termasuk
  respons non-JSON (proxy/gateway) dan kegagalan jaringan (`NETWORK_ERROR`).

**Typed API client** — tipe DTO dan endpoint di-generate dari OpenAPI FastAPI
ke `packages/api-client` (task `3.3`) dan dipakai lewat `src/lib/api.ts`:

```ts
import { api } from "@/lib/api";

const health = await api.health.get(); // HealthResponse
const session = await api.auth.login({ email, password }); // LoginResponse
```

Jalankan `npm run generate:api-client` dari root repo setelah schema API
berubah; `API_ROUTES` divalidasi terhadap schema generated saat compile-time.

## Layar Autentikasi

Route `(auth)` memakai `src/components/auth/`:

| Komponen | Fungsi |
|---|---|
| `AuthScreen` | Safe area, keyboard avoidance, kartu tengah, slot footer |
| `AuthResult` | State akhir alur (verifikasi terkirim, password diubah) + 1 CTA |
| `PasswordField` | `TextField` + tombol lihat/sembunyikan kata sandi |
| `TextLink` | Tautan navigasi agar tidak menambah Primary CTA |
| `FormMessage` | Feedback tingkat layar (kredensial salah, token kedaluwarsa) |

Alur:

- **Login** — `signInWithPassword()` menyimpan token lalu `(auth)/_layout.tsx`
  mengarahkan ke `(app)` atau `(super-admin)` berdasarkan role.
- **Register** — mengirim nama, email, password, nama perusahaan, nama & kode
  kantor pertama; berhasil mendaftar berarti diarahkan memverifikasi email.
- **Verify Email** — token dari deep link (`?token=`) diverifikasi otomatis;
  tanpa token, pengguna bisa menempel token manual. Gagal memverifikasi memakai
  `ErrorState` dengan aksi coba lagi.
- **Lupa Kata Sandi** — selalu menampilkan pesan generik agar tidak membocorkan
  apakah sebuah email terdaftar.
- **Reset Kata Sandi** — token + kata sandi baru + konfirmasi; validasi
  kecocokan dilakukan di klien sebelum memanggil API.

Semua aturan form ada di `src/lib/validation/auth.ts` dan dicerminkan dari
`apps/api/app/modules/auth/schemas.py` (panjang, komposisi password, kode kantor).

## Tema & Enam UI State

Token desain ada di `src/theme/tokens.ts` (mirror `docs/design/style-guide.html`):

- `lightColors` / `darkColors` — role warna (`background`, `surface`, `textPrimary`,
  `dangerBg`, `dangerBorder`, …) yang dibaca lewat `useTheme()`; root Stack,
  StatusBar, dan semua komponen ikut berganti saat mode berubah.
- `spacing` (skala 4px), `radii`, `typography` (display/h1–h3/body/bodySm/caption),
  `minTouchTarget = 44`.
- `assetConditionBadge` vs `assetStatusBadge` — mapping badge kondisi fisik vs
  status operasional, sesuai style guide.

Komponen state reusable di `src/components/ui/` (barrel: `@/components/ui`):

| State | Komponen | Catatan |
|---|---|---|
| 1. Loading | `LoadingState` + `Skeleton` | Skeleton shimmer seukuran kartu, tanpa layout shift |
| 2. Empty | `EmptyState` | Ikon, judul, deskripsi, CTA opsional |
| 3. Error | `ErrorState` | Pesan ramah + tombol *Retry* (bisa `retrying`) |
| 4. Form validation | `TextField` | Border/latar merah + pesan inline, min height 44 |
| 5. Confirmation | `ConfirmDialog` | Modal, tone danger/primary, backdrop & back membatalkan |
| 6. Permission/Entitlement | `EntitlementLockBanner` | Tone `entitlement` (warning+CTA) atau `permission` (netral) |

Contoh:

```tsx
import { ErrorState, TextField } from "@/components/ui";

<ErrorState onRetry={() => refetch()} retrying={isFetching} />
<TextField label="Email" error={errors.email} value={email} onChangeText={setEmail} />
```

## Route & Deep Link

Route group tidak tampil di URL, jadi pola tautannya:

| Deep link | Layar |
|---|---|
| `assettrack://login` | `(auth)/login` |
| `assettrack://register` | `(auth)/register` |
| `assettrack://verify-email?token=…` | `(auth)/verify-email` |
| `assettrack://reset-password` | `(auth)/reset-password` |
| `assettrack://dashboard` | `(app)/dashboard` |
| `assettrack://assets` | `(app)/assets` |
| `assettrack://companies` | `(super-admin)/companies` |

Scheme didaftarkan di `app.json` (`"scheme": "assettrack"`) dan dipakai untuk
QR Code serta notifikasi pada modul berikutnya.

### Guard rute

Setiap group punya `_layout.tsx` yang memeriksa sesi sebelum merender layar,
sehingga deep link langsung ke layar privat tetap aman:

| Kondisi sesi | `(auth)` | `(app)` | `(super-admin)` |
|---|---|---|---|
| `null` (belum login) | tetap | → `/(auth)/login` | → `/(auth)/login` |
| `super_admin` | → `/(super-admin)/companies` | → `/(super-admin)/companies` | tetap |
| user tenant | → `/(app)/dashboard` | tetap | → `/(app)/dashboard` |

## Catatan

- Belum ada layar login nyata (modul `02`). Selama `session` kosong, semua rute
  privat mengarah ke `(auth)/login`; begitu `signIn()` dipanggil, guard langsung
  membuka group yang sesuai.
- Login pada task `3.2` masih berupa seam: `useAuthStore().signIn(session, { accessToken, refreshToken })`
  dan `signOut()`. Modul `02` tinggal memanggil `apiClient.post("/auth/login", …)`
  lalu `setTokenRefreshHandler()`.
- Semua layar masih memakai `PlaceholderScreen` agar navigasi bisa diuji lebih
  dulu; UI sebenarnya dibangun per modul.

## Test

Test berjalan di Node murni (`node --test`, TypeScript di-strip otomatis) tanpa
emulator, dan menguji kode yang sama dengan yang dibundel Metro:

- `tests/http.test.ts` — bearer token, query, body JSON, refresh sekali pada
  `401`, sign-out saat refresh gagal, `204`, respons teks, envelope non-JSON,
  dan kegagalan jaringan (memakai server HTTP lokal sungguhan).
- `tests/auth-store.test.ts` — hidrasi, fail-closed saat blob sesi rusak atau
  refresh token hilang, `signIn`, `signOut`.
- `tests/token-store.test.ts`, `tests/session.test.ts`, `tests/api-error.test.ts`,
  `tests/theme-store.test.ts`.

