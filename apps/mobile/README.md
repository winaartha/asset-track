# apps/mobile

Aplikasi **React Native + Expo + TypeScript** (Expo Router) untuk AssetTrack.

Fondasi navigasi (task `3.1`) sudah tersedia: proyek Expo, Expo Router, tiga
route group utama, dan deep link scheme `assettrack://`. State management
(TanStack Query/Zustand/secure-store) menyusul pada task `3.2`, komponen UI
pada task `3.4`.

## Struktur

```
apps/mobile/
├── app/                        # file-based routes (Expo Router)
│   ├── _layout.tsx             # root Stack + StatusBar
│   ├── index.tsx               # entry: redirect sesuai role sesi
│   ├── +not-found.tsx
│   ├── (auth)/                 # publik
│   │   ├── _layout.tsx
│   │   ├── login.tsx
│   │   ├── register.tsx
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
│   ├── components/             # komponen bersama
│   ├── constants/theme.ts      # token dari docs/design/style-guide.html
│   └── lib/session.ts          # seam sesi/role untuk guard rute
├── app.json                    # Expo config (scheme: assettrack)
├── tsconfig.json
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
npm run typecheck           # tsc --noEmit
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

- Autentikasi belum ada (modul `02`); `src/lib/session.ts` selalu mengembalikan
  sesi kosong sehingga rute mengarah ke `(auth)/login`. Ganti isinya pada task
  `3.2` tanpa mengubah guard di layout.
- Semua layar masih memakai `PlaceholderScreen` agar navigasi bisa diuji lebih
  dulu; UI sebenarnya dibangun per modul.
