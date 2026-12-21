# apps/mobile

Aplikasi **React Native + Expo + TypeScript** (Expo Router) untuk AssetTrack.

Seluruh modul mobile `01` s.d. `09` beserta penyempurnaan UI/UX (`#160`–`#165`) sudah terimplementasi: autentikasi & deep-link verifikasi/reset, Home Dashboard (Office & Company), Asset List + Form + Detail + QR Scanner, Penyusutan, Peminjaman Antarkantor, Pusat Notifikasi, Manajemen Anggota & Kantor, Langganan & Riwayat Invoice, 10 Laporan & Ekspor CSV/PDF, Super Admin Console, Global Toast, Filter Overlay Modal berkategori, serta logo dan ikon vektor `@expo/vector-icons`.

## Struktur

```
apps/mobile/
├── app/                        # file-based routes (Expo Router)
│   ├── _layout.tsx             # SafeAreaProvider, AppProviders, ToastProvider, Stack root (fade)
│   ├── index.tsx               # entry: redirect sesuai role sesi
│   ├── +not-found.tsx
│   ├── (auth)/                 # publik (animation: fade)
│   │   ├── _layout.tsx
│   │   ├── login.tsx
│   │   ├── register.tsx        # form daftar + konfirmasi password
│   │   ├── forgot-password.tsx
│   │   ├── verify-email.tsx
│   │   ├── reset-password.tsx
│   │   └── accept-invitation.tsx
│   ├── (app)/                  # pengguna tenant (company/office, slide_from_right)
│   │   ├── _layout.tsx         # guard + stack detail (di atas tab bar)
│   │   ├── (tabs)/             # shell tab 5-slot
│   │   │   ├── _layout.tsx
│   │   │   ├── home.tsx        # Office & Company Dashboard (modul 09)
│   │   │   ├── assets.tsx      # Asset List + FilterOverlayModal
│   │   │   ├── borrowings.tsx  # Borrowing List & History (modul 08)
│   │   │   └── more.tsx        # Direktori menu role-aware
│   │   ├── profile.tsx         # Identitas, navigasi ganti password, tema ber-ikon, tombol Logout
│   │   ├── change-password.tsx # Layar terpisah Ubah Kata Sandi (#163)
│   │   ├── scan.tsx            # QR scanner modal (slide_from_bottom)
│   │   ├── users.tsx           # Anggota & Undangan + FilterOverlayModal
│   │   ├── invite-member.tsx
│   │   ├── assets/
│   │   │   ├── new.tsx         # form tambah aset (modul 06)
│   │   │   └── [id]/
│   │   │       ├── index.tsx   # detail aset + QR + penyusutan + riwayat (modul 06–07)
│   │   │       └── edit.tsx    # form edit aset (modul 06)
│   │   ├── borrowings/
│   │   │   ├── new.tsx         # ajukan peminjaman multi-aset (modul 08)
│   │   │   └── [id].tsx        # detail & aksi workflow peminjaman (modul 08)
│   │   ├── depreciation.tsx    # ringkasan penyusutan & nilai buku (modul 07)
│   │   ├── company.tsx         # Profil Perusahaan & Kategori (modul 05)
│   │   ├── offices.tsx         # Kantor Cabang (modul 05)
│   │   ├── notifications.tsx   # Pusat Notifikasi (modul 03)
│   │   ├── subscription.tsx    # Langganan & Upgrade Simulator (modul 04)
│   │   ├── invoices.tsx        # Layar terpisah Riwayat Invoice (#164)
│   │   └── reports.tsx         # 10 Laporan + filter + Ekspor CSV/PDF (modul 09)
│   └── (super-admin)/          # kondisional: hanya super_admin (slide_from_right)
│       ├── _layout.tsx
│       ├── companies.tsx
│       ├── companies/[id].tsx
│       └── plans.tsx
├── assets/images/              # logo.png (app icon/splash) & logo_with_name.png (Auth)
├── src/
│   ├── components/
│   │   ├── assets/             # kartu, badge, form, detail, galeri, QR, riwayat aset
│   │   ├── auth/               # AuthScreen (logo_with_name), AuthResult, PasswordField (ikon mata)
│   │   ├── borrowings/         # kartu, modal aksi workflow, dan modal QR receive
│   │   ├── dashboard/          # kartu KPI tabular-nums, distribusi kantor, pending, nilai buku, kuota
│   │   ├── navigation/         # AppTabBar (5 slot ikon vektor @expo/vector-icons + Barcode Scan FAB)
│   │   ├── notifications/      # badge unread & item notifikasi
│   │   ├── offices/            # kartu & modal CRUD kantor cabang
│   │   ├── reports/            # preview tabel/kartu & disclaimer penyusutan
│   │   ├── subscription/       # QuotaMeter, badge tier/invoice, checkout simulator modal
│   │   ├── ui/                 # 6 UI state + Button, Skeleton, ToastProvider, FilterOverlayModal
│   │   └── users/              # MemberCard, RoleBadge, ChoiceChips (ber-ikon), ChangeRoleModal
│   ├── constants/env.ts        # EXPO_PUBLIC_API_URL (build-time)
│   ├── hooks/                  # use-assets, use-borrowings, use-dashboard, use-depreciation, use-me, use-notifications, use-reports, use-subscription, use-super-admin, use-theme, use-unread-count
│   ├── lib/                    # api-client, api, formatters, services, toast, session, validation/
│   ├── providers/              # AppProviders (QueryClient + MutationCache toast, hidrasi auth)
│   ├── store/                  # auth-store, auth (hooks), theme-store, toast
│   └── theme/
│       ├── fonts.ts            # aset @expo-google-fonts yang dimuat root
│       └── tokens.ts           # warna, spacing, tipografi, badge (termasuk 9 status borrowing), tabular-nums
├── tests/                      # unit test Node (`npm test`, 224 test)
├── app.json                    # Expo config (scheme: assettrack, logo/splash/favicon)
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
| `FormMessage` | Pesan inline untuk validasi lokal / info persisten (mis. batas foto, recovery) |

Alur:

- **Login** — `signInWithPassword()` menyimpan token lalu `(auth)/_layout.tsx`
  mengarahkan ke `(app)` atau `(super-admin)` berdasarkan role.
- **Register** — mengirim nama, email, password + konfirmasi password, nama
  perusahaan, nama & kode kantor pertama; berhasil mendaftar berarti diarahkan
  memverifikasi email.
- **Verify Email** — tautan di email memverifikasi akun langsung lewat halaman
  API dan menawarkan deep link masuk; token dari deep link (`?token=`) tetap
  diverifikasi otomatis, sedangkan tanpa token pengguna bisa menempel token
  manual. Gagal memverifikasi memakai `ErrorState` dengan aksi coba lagi.
- **Lupa Kata Sandi** — selalu menampilkan pesan generik agar tidak membocorkan
  apakah sebuah email terdaftar.
- **Reset Kata Sandi** — tautan email membuka halaman API yang meneruskan token
  ke deep link aplikasi; form meminta token + kata sandi baru + konfirmasi dan
  validasi kecocokan dilakukan di klien sebelum memanggil API.
- **Terima Undangan** — token dari deep link (`?token=`) atau tempel manual,
  nama, kata sandi, dan konfirmasi; sukses mengaktifkan akun lalu mengarahkan
  ke Login (endpoint undangan tidak menerbitkan token sesi).

Semua aturan form ada di `src/lib/validation/auth.ts` dan dicerminkan dari
`apps/api/app/modules/auth/schemas.py` (panjang, komposisi password, kode kantor).
Skema undangan/terima undangan ada di `src/lib/validation/users.ts`.

## Shell Navigasi & Profile (task 3.4)

`app/(app)/_layout.tsx` adalah Stack yang menjaga sesi tenant dan memasang
`(tabs)` sebagai layar utama. Detail (anggota, undangan, profil, scanner, dan
modul yang belum dibangun) mendorong di atas tab bar sehingga selalu ada tombol
kembali.

`app/(app)/(tabs)/_layout.tsx` memakai `Tabs` dari `expo-router/js-tabs` dengan
`tabBar` kustom `src/components/navigation/app-tab-bar.tsx`:

| Slot | Route | Isi |
|---|---|---|
| Home | `(tabs)/home.tsx` | Office & Company Dashboard switcher sesuai role, KPI `tabular-nums`, pending borrowing, nilai buku, distribusi kantor, dan Quota Meter |
| Aset | `(tabs)/assets.tsx` | Asset List dengan pencarian, `FilterOverlayModal` berkategori, `ActiveFilterPills`, kartu dual-badge, dan pagination |
| **Barcode Scan FAB** | `(app)/scan.tsx` | Tombol tengah elevated ber-ikon barcode (`barcode-outline`), membuka scanner QR kamera menuju Asset Detail |
| Pinjam | `(tabs)/borrowings.tsx` | Daftar & riwayat peminjaman antarkantor (tab Masuk / Keluar / Aktif / Riwayat, banner Free Tier / Soft Lock) |
| Menu | `(tabs)/more.tsx` | Direktori role-aware seluruh area tenant |

Menu **More** hanya menampilkan pintu masuk yang sesuai role
(`src/lib/menu-access.ts`): manajemen perusahaan untuk `company_owner`/
`company_admin`, kantor & laporan untuk `company_owner`/`company_admin`/
`office_admin`, langganan hanya `company_owner`, ringkasan penyusutan untuk
semua role kecuali `super_admin`, notifikasi & profil untuk semua role tenant,
dan Anggota memakai matriks `canManageUsers` yang sama dengan layar Users.

### Profile, Ganti Password, & Logout

- **`app/(app)/profile.tsx`**: identitas akun + badge role, baris navigasi **Ubah Kata Sandi** (`/(app)/change-password`), pemilih tema `Light` / `Dark` / `System` ber-ikon (`sunny-outline` / `moon-outline` / `phone-portrait-outline`), dan tombol **Logout** mandiri dengan `ConfirmDialog`.
- **`app/(app)/change-password.tsx`**: layar terpisah berisi `current_password`, kata sandi baru, dan konfirmasi; validasi Zod (`changePasswordSchema`), memanggil `POST /auth/change-password`, mencabut refresh token perangkat lain, memperbarui token sesi ini, dan melaporkan hasil via global toast.

## Manajemen Anggota (task 3.3)

Menu **More** (`app/(app)/(tabs)/more.tsx`) menampilkan profil singkat, badge
role, dan pintu masuk **Anggota & Undangan**. Hanya `company_owner`,
`company_admin`, dan `office_admin` melihat pintu masuk itu; role lain mendapat
`EntitlementLockBanner` bertone `permission`.

| Layar | File | Isi |
|---|---|---|
| Daftar anggota | `app/(app)/users.tsx` | Pencarian, filter role/status, pagination, badge role + status, ubah role, aktif/nonaktifkan |
| Undang anggota | `app/(app)/invite-member.tsx` | Email + pilihan role sesuai kewenangan aktor + kantor untuk role office-scoped |
| Terima undangan | `app/(auth)/accept-invitation.tsx` | Token (deep link/manual), nama, kata sandi, konfirmasi |

Aturan UI (backend tetap sumber kebenaran):

- **Role badge** — `roleBadge` di `src/theme/tokens.ts` memetakan lima role ke
  warna style guide (Super Admin ungu, Company Owner primary, Company Admin
  info, Office Admin success, Inventory Manager netral).
- **Matriks role** — `src/lib/user-management.ts` mencerminkan
  `apps/api/app/core/rbac.py`: aktor tidak pernah bisa memberi role setara/lebih
  tinggi, `company_admin` tidak bisa memberi `company_admin`, dan `office_admin`
  hanya `inventory_manager` di kantornya. Form undangan hanya menampilkan role
  yang boleh diberikan.
- **Konfirmasi wajib** — ubah role dan nonaktifkan/aktifkan anggota selalu lewat
  `ConfirmDialog` (style guide state 5); penonaktifan memakai tone danger dan
  menjelaskan bahwa sesi aktif dicabut.
- **Kuota** — bila API membalas `403 USER_QUOTA_EXCEEDED`, layar menampilkan
  `EntitlementLockBanner` bertone `entitlement` berisi `used / limit` (dari
  `details`), baik saat mengirim undangan maupun saat re-aktivasi anggota.
- **State wajib** — `LoadingState` (skeleton), `EmptyState` (tanpa anggota /
  filter kosong), `ErrorState` (gagal muat + retry), dan `EntitlementLockBanner`
  (role tidak berwenang atau kuota penuh).

Pemilihan kantor memakai endpoint read-only `GET /api/v1/offices`; CRUD kantor
penuh akan dibangun pada modul `05-organization-and-offices`.

## Asset List (task 3.1)

`app/(app)/(tabs)/assets.tsx` mengganti placeholder tab **Aset** dengan
registry aset dari `GET /api/v1/assets`:

| Bagian | Implementasi |
|---|---|
| Daftar + pagination | `useAssetList()` (`useInfiniteQuery`, 20 aset/halaman) memanggil `GET /assets` dengan `limit`/`offset`; `onEndReached` memuat halaman berikutnya dan pull-to-refresh memuat ulang |
| Pencarian | `TextField` mengirim `search` (nama, kode, nomor seri, merek, model) saat Enter |
| Filter chip | Baris chip horizontal untuk kantor (`home_office_id`), kategori (`category_id`), kondisi fisik (`condition`), dan status operasional (`operational_status`); `FilterChipRow` menjaga touch target 44px. Chip kantor disembunyikan untuk `inventory_manager` karena scope-nya satu kantor dan endpoint direktori kantor tidak tersedia untuk role tersebut |
| Kartu aset | `AssetCard` menampilkan thumbnail, nama, kode + kategori `JetBrains Mono`, nilai buku `tabular-nums`, badge kondisi ber-titik solid dan badge status terpisah, serta baris `Milik: <home_office> → Lokasi saat ini: <current_office>` |
| Kuota & Soft Lock | `useSubscriptionState()` dipetakan oleh `assetLockFromSubscription()`; saat `soft_locked` atau `max_assets` habis, tombol tambah dinonaktifkan dan `EntitlementLockBanner` menjelaskan batasnya dengan tautan ke layar Langganan. Daftar aset lama tetap dapat dibaca |
| State wajib | `LoadingState` (skeleton), `EmptyState` (kosong / filter tidak cocok), `ErrorState` (gagal muat + retry), `EntitlementLockBanner` (kuota/Soft Lock), serta indikator halaman berikutnya dan error parsial di footer |

Helper murni di `src/lib/asset-format.ts` (badge fallback, format nilai buku,
baris kepemilikan, pemetaan filter ke query, dan lock kuota) diuji Node di
`tests/asset-format.test.ts`. Endpoint `GET /company/categories` kini dapat
dibaca semua role tenant agar chip kategori tersedia untuk `office_admin` dan
`inventory_manager`; mutasi kategori tetap khusus `company_owner` dan
`company_admin`.

## Asset Form (task 3.2)

`app/(app)/assets/new.tsx` dan `app/(app)/assets/[id]/edit.tsx` memakai satu
komponen `AssetFormScreen` (`src/components/assets/asset-form-screen.tsx`)
dengan React Hook Form + Zod:

| Bagian | Implementasi |
|---|---|
| Validasi inline | `src/lib/validation/asset.ts` mencerminkan kontrak `apps/api/app/modules/assets/schemas.py`: field wajib, panjang teks, format tanggal `YYYY-MM-DD`, angka rupiah digit, `residual_value <= purchase_price`, dan field penyusutan wajib saat `is_depreciable` |
| Kantor | `company_owner`/`company_admin` memilih dari kantor aktif; `office_admin`/`inventory_manager` terkunci ke `session.officeId` (read-only). `inventory_manager` tidak memanggil `GET /offices` |
| Kategori | Hanya kategori aktif yang bisa dipilih; kategori lama yang sudah nonaktif tetap terlihat saat edit (bertanda nonaktif) dan dipertahankan bila tidak diganti |
| Kondisi & status | `conditionChoiceOptions`/`statusChoiceOptions` menonaktifkan kombinasi yang ditolak `ConditionStatusValidator` (Damaged/Under Repair tidak boleh Available, Under Repair tidak boleh Borrowed, status terminal hanya untuk Office/Company Admin/Owner, Borrowed tidak bisa manual ke Available). Perubahan kondisi rusak otomatis memindahkan status ke Under Maintenance |
| Penyusutan | Field tanggal/harga/residu/umur ekonomis hanya tampil saat aset disusutkan; input uang digit-only dan nilai kosong dikirim sebagai `null` (residu `"0"`) |
| Foto | `expo-image-picker` kamera + galeri, validasi klien maksimal 5 foto dan 5 MB per JPEG/PNG/WebP, pratinjau, hapus, dan upload multipart field `file` |
| Kuota & Soft Lock | Error `ASSET_QUOTA_EXCEEDED`/`SUBSCRIPTION_SOFT_LOCKED` ditampilkan lewat `EntitlementLockBanner` dengan tautan Langganan; tombol simpan juga dinonaktifkan saat snapshot langganan terkunci |
| Alur create | Aset dibuat sekali, lalu foto diunggah. Jika sebagian foto gagal, aset tetap tersimpan dan panel pemulihan menawarkan retry foto, buka form edit, atau kembali ke daftar tanpa membuat aset duplikat |
| Alur edit | `PATCH /assets/{id}` lalu hapus foto yang ditandai dan unggah foto baru; kegagalan sebagian memakai panel pemulihan yang sama |

Plugin `expo-image-picker` di `app.json` menambahkan teks izin kamera/foto
(iOS) dan memblokir izin mikrofon yang tidak dipakai.

## Asset Detail (task 3.3)

`app/(app)/assets/[id]/index.tsx` (`AssetDetailScreen`) dapat dibuka dari
kartu daftar aset maupun deep link `assettrack://assets/<uuid>`:

| Bagian | Implementasi |
|---|---|
| Informasi & badge | `AssetDetailInfo` menampilkan nama, kode/kategori `JetBrains Mono`, badge kondisi ber-titik solid dan badge status terpisah, atribut identitas, serta kartu kepemilikan vs lokasi fisik (`home_office` vs `current_office`) |
| Galeri foto | `AssetPhotoGallery` memvalidasi JPEG/PNG/WebP, maks 5 foto / 5 MB, lalu upload/hapus langsung ke API; konfirmasi `ConfirmDialog` sebelum hapus foto; aset terarsip menjadi read-only |
| Ubah kondisi/status | `AssetConditionStatusCard` memakai ulang matriks dan aturan role form; transisi ke/dari status terminal (`retired`/`lost`) melewati `ConfirmDialog`. Form edit juga memakai konfirmasi yang sama sebelum menyimpan perubahan status terminal |
| Arsip | Tombol **Arsipkan Aset** meminta konfirmasi `ConfirmDialog` (soft delete). Aset `borrowed` dinonaktifkan dengan penjelasan; aset terarsip menampilkan banner info dan semua mutasi dikunci |
| Penyusutan | `DepreciationCard` membaca snapshot `AssetDetailResponse.depreciation` (metode, harga perolehan, residu, umur ekonomis, penyusutan tahunan/bulanan, akumulasi, nilai buku, catatan berhenti, disclaimer) dan siap dipakai ulang oleh modul 07 (koordinasi Dev 3) |
| QR Code | `AssetQrCard` merender `qr_payload` menjadi SVG (`qrcode` + `react-native-svg`). Di native, **Simpan Gambar** menulis SVG ke penyimpanan aplikasi (`expo-file-system`) dan **Bagikan Gambar** membuka share sheet (`expo-sharing`); di web keduanya mengunduh file. Tidak mengklaim simpan ke galeri foto karena `expo-media-library` belum terpasang |
| Riwayat aktivitas | Tab **Riwayat Aktivitas** memakai `useAssetActivityLogs()` (`useInfiniteQuery`, 20 baris/halaman, urut terbaru) dari `GET /assets/{id}/activity-logs`; tombol *Muat Lebih Banyak* menambahkan halaman tanpa mengubah baris lama |
| State wajib | `LoadingState`, `ErrorState` + coba lagi/kembali, empty state galeri/riwayat, `FormMessage` untuk error/sukses, serta `EntitlementLockBanner` tone permission untuk role yang tidak berhak |

Helper murni di `src/lib/asset-detail.ts` (format aksi/aktor/waktu riwayat,
aturan arsip, konfirmasi status terminal, validasi cepat kondisi/status,
pemetaan error, parsing payload QR, nama file QR SVG, dan ringkasan penyusutan)
diuji Node di `tests/asset-detail.test.ts`.

**Integrasi scanner (task 3.4)** — `scan.tsx` memvalidasi payload QR di perangkat, memanggil `GET /api/v1/assets/by-qr/{payload}` melalui `useAssetQrLookup`, lalu menavigasikan langsung ke route `/(app)/assets/[id]/index` memakai `assetDetailTarget(asset.id)` dari `src/lib/asset-detail.ts`.

## Pusat Notifikasi (task 3.1)

`app/(app)/notifications.tsx` adalah inbox per pengguna dari endpoint
`/api/v1/notifications` (task `2.2`):

| Bagian | Implementasi |
|---|---|
| Daftar + pagination | `useNotificationList()` (`useInfiniteQuery`, 20 item/halaman) memanggil `GET /notifications` dengan `limit`/`offset` |
| Filter | `ChoiceChips` **Semua** / **Belum dibaca**; filter unread mengirim `is_read=false` ke API |
| Tandai satu | Aksi **Tandai dibaca** per kartu memanggil `PATCH /notifications/{id}/read`; kartu yang sudah dibaca tidak menampilkan aksi |
| Tandai semua | Tombol **Tandai semua (n)** memanggil `POST /notifications/read-all` saat masih ada unread |
| Badge unread | `useUnreadCount()` mem-poll `GET /notifications/unread-count` tiap 60 detik; badge tampil di header bell, tab **Menu**, dan baris Notifikasi di More |
| Refresh | Pull-to-refresh + `onEndReached` untuk halaman berikutnya |

Query key notifikasi (`src/lib/notification-keys.ts`) selalu menyertakan
`userId` dan `companyId`, sehingga berganti akun/tenant tidak pernah memakai
cache inbox pengguna lain. Mutasi mark-read memperbarui cache halaman secara
optimistis lalu menginvalidasi badge unread.

**Deep link** — `src/lib/notification-link.ts` memetakan pasangan
`reference_type`/`reference_id`:

| `reference_type` | Tujuan |
|---|---|
| `borrowing_request` | `(app)/(tabs)/borrowings` |
| `asset` | `(app)/(tabs)/assets` |
| `subscription` | `(app)/subscription` |

Detail aset kini tersedia di `(app)/assets/[id]` (modul 06); tautan notifikasi
tetap diarahkan ke layar daftarnya, sedangkan detail peminjaman menyusul modul
`08` (bukan 404). Tipe referensi yang tidak
dikenal atau `reference_id` kosong menghasilkan `null`, sehingga kartu hanya
ditandai dibaca tanpa navigasi. `src/lib/notification-display.ts` menyediakan
label/ikon tipe, badge `99+`, dan waktu relatif berbahasa Indonesia yang
identik di Node, iOS, Android, dan web.

State wajib tetap memakai komponen bersama: `LoadingState` (skeleton),
`EmptyState` (inbox kosong / filter unread kosong dengan CTA ke semua
notifikasi), dan `ErrorState` (gagal muat + retry).

## Tema & Enam UI State

Token desain ada di `src/theme/tokens.ts` (mirror `docs/design/style-guide.html`):

- `lightColors` / `darkColors` — role warna (`background`, `surface`, `textPrimary`,
  `dangerBg`, `dangerBorder`, …) yang dibaca lewat `useTheme()`; root Stack,
  StatusBar, dan semua komponen ikut berganti saat mode berubah.
- `spacing` (skala 4px), `radii`, `typography` (display/h1–h3/body/bodySm/caption),
  `minTouchTarget = 44`.
- `fontFamilies` + `src/theme/fonts.ts` — `Plus Jakarta Sans` untuk display,
  `Inter` untuk body, `JetBrains Mono` untuk angka/kode. `app/_layout.tsx`
  memuatnya lewat `useFonts` dan menahan splash sampai siap; setiap token
  `typography` membawa `fontFamily` agar iOS/Android tidak menyintesis bold.
- `tabularNums` — helper `fontVariant: ["tabular-nums"]` untuk nominal/kuota
  agar digit tidak bergeser saat nilai berubah.
- `assetConditionBadge` vs `assetStatusBadge` — mapping badge kondisi fisik vs
  status operasional, sesuai style guide.
- `rbacRoleBadge` (`roleBadge`) — mapping lima role RBAC ke label/warna/border
  badge, dipakai `RoleBadge` di layar anggota, Home, dan menu More.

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

## Global Toast & Animasi Transisi (issue #161)

**Toast/Alert global** — `ToastProvider` (`src/components/ui/toast.tsx`) dipasang
di `app/_layout.tsx` di dalam `SafeAreaProvider` + `AppProviders`, sehingga
setiap mutasi server memberi umpan balik mengambang tanpa menggeser layout:

- **Sukses** — toast hijau, otomatis hilang setelah 3,5 detik (`duration: 3500`).
- **Info** — toast biru untuk aksi tanpa perubahan server, hilang setelah 4 detik.
- **Error** — toast merah dengan tombol **Tutup** eksplisit dan bertahan sampai
  ditutup (`duration: null`).
- Maksimal 3 toast terlihat; toast identik yang berulang menggantikan yang lama;
  viewport menghormati safe-area atas dan memakai `useNativeDriver` di native.

Sumber umpan balik:

- **Otomatis lewat TanStack Query** — `MutationCache` global di
  `src/providers/app-providers.tsx` membaca `meta.toast` setiap `useMutation`:

```ts
useMutation({
  mutationFn: saveThing,
  meta: {
    toast: {
      success: "Perubahan berhasil disimpan.", // string | false
      error: "Perubahan gagal disimpan.",      // string | false
    },
  },
});
```

  Tanpa `meta.toast`, mutasi tetap mendapat toast generik
  (`"Perubahan berhasil disimpan."` / `"Perubahan gagal diproses. Silakan coba lagi."`).
  `toast: false` mematikan keduanya untuk alur yang menangani sendiri (mis. upload
  foto batch atau lookup QR yang punya UI lokal).
- **Manual** — `toast.success/error/info` atau `showToast` dari `@/store/toast`
  untuk mutasi yang memanggil service langsung (auth, ubah password, undangan,
  anggota) atau alur yang menyusun pesan dari hasil (export laporan, simulator
  checkout, upload/hapus foto batch).

Aturan konsistensi: kesalahan validasi field tetap inline di `TextField`
(termasuk validasi tanggal), kegagalan GET awal tetap memakai `ErrorState`,
banner kuota/Soft Lock/permission (`EntitlementLockBanner`) dan panel recovery
foto tetap persisten, serta modal/konfirmasi native ditutup lebih dulu agar
toast global terlihat. Kontrak murni ada di `src/lib/toast.ts`, store Zustand di
`src/store/toast.ts`.

**Animasi stack Expo Router:**

| Layout | `animation` | Alasan |
|---|---|---|
| `app/_layout.tsx` | `fade` | Perpindahan antar-group (`(auth)`/`(app)`/`(super-admin)`) |
| `app/(auth)/_layout.tsx` | `fade` | Transisi ringan antar-layar auth |
| `app/(app)/_layout.tsx` | `slide_from_right` | Push detail/form di atas tab bar; `scan.tsx` memakai `presentation: "modal"` + `slide_from_bottom` |
| `app/(super-admin)/_layout.tsx` | `slide_from_right` | Push daftar → detail perusahaan / paket |

## Route & Deep Link

Route group tidak tampil di URL, jadi pola tautannya:

| Deep link | Layar |
|---|---|
| `assettrack://login` | `(auth)/login` |
| `assettrack://register` | `(auth)/register` |
| `assettrack://verify-email?token=…` | `(auth)/verify-email` |
| `assettrack://reset-password?token=…` | `(auth)/reset-password` |
| `assettrack://accept-invitation?token=…` | `(auth)/accept-invitation` |
| `assettrack://home` | `(app)/(tabs)/home` |
| `assettrack://assets` | `(app)/(tabs)/assets` |
| `assettrack://assets/<uuid>` | `(app)/assets/[id]` (Asset Detail) |
| `assettrack://borrowings` | `(app)/(tabs)/borrowings` |
| `assettrack://borrowings/new` | `(app)/borrowings/new` |
| `assettrack://borrowings/<uuid>` | `(app)/borrowings/[id]` |
| `assettrack://more` | `(app)/(tabs)/more` |
| `assettrack://scan` | `(app)/scan` |
| `assettrack://profile` | `(app)/profile` |
| `assettrack://change-password` | `(app)/change-password` |
| `assettrack://users` | `(app)/users` |
| `assettrack://invite-member` | `(app)/invite-member` |
| `assettrack://notifications` | `(app)/notifications` |
| `assettrack://subscription` | `(app)/subscription` |
| `assettrack://invoices` | `(app)/invoices` |
| `assettrack://depreciation` | `(app)/depreciation` |
| `assettrack://reports` | `(app)/reports` |
| `assettrack://company` | `(app)/company` |
| `assettrack://offices` | `(app)/offices` |
| `assettrack://companies` | `(super-admin)/companies` |
| `assettrack://companies/<uuid>` | `(super-admin)/companies/[id]` |
| `assettrack://plans` | `(super-admin)/plans` |

Scheme didaftarkan di `app.json` (`"scheme": "assettrack"`) bersama aset logo di `assets/images/` (`logo.png`, `logo_with_name.png`).

### Guard rute

Setiap group punya `_layout.tsx` yang memeriksa sesi sebelum merender layar,
sehingga deep link langsung ke layar privat tetap aman:

| Kondisi sesi | `(auth)` | `(app)` | `(super-admin)` |
|---|---|---|---|
| `null` (belum login) | tetap | → `/(auth)/login` | → `/(auth)/login` |
| `super_admin` | → `/(super-admin)/companies` | → `/(super-admin)/companies` | tetap |
| user tenant | → `/(app)/(tabs)/home` | tetap | → `/(app)/(tabs)/home` |

## Catatan

- Seluruh layar utama modul `01`–`09` sudah aktif (Auth, Home Dashboard, Aset + QR Scanner, Peminjaman Antarkantor, Penyusutan, Notifikasi, Anggota, Perusahaan & Kantor, Langganan & Riwayat Invoice, Laporan + Ekspor CSV/PDF, dan Super Admin Console).
- Layanan ubah kata sandi (`app/(app)/change-password.tsx`) memakai endpoint `POST /auth/change-password`; setelah sukses perangkat ini tetap login dengan token baru, sedangkan refresh token perangkat lain dicabut.
- Daftar Anggota (`users.tsx`) dan Daftar Aset (`(tabs)/assets.tsx`) memakai `FilterOverlayModal` popup berkategori dan `ActiveFilterPills` untuk menjaga ruang daftar tetap lega.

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
- `tests/user-management.test.ts` — matriks role anti-escalation, default role
  paling rendah, badge role, dan parsing detail `USER_QUOTA_EXCEEDED`.
- `tests/asset-form.test.ts` — helper form aset: role/office, matriks kondisi-status, normalisasi status, kunci status terminal, konversi uang, pemetaan detail, payload create/update, validasi foto, dan banner kuota/Soft Lock.
- `tests/asset-validation.test.ts` — skema Zod create/edit: field wajib, tanggal, penyusutan, residu, aturan matriks, borrowed return, dan status terminal per role.
- `tests/user-validation.test.ts` — skema undangan per peran aktor, aturan
  kantor untuk role office-scoped, dan validasi terima undangan.
- `tests/change-password-validation.test.ts` — konfirmasi cocok, penolakan
  reuse kata sandi lama, dan kebijakan password global.
- `tests/auth-validation.test.ts` — registrasi wajib konfirmasi kata sandi yang
  sama, aturan password/kode kantor, dan validasi reset kata sandi.
- `tests/menu-access.test.ts` — gating role untuk perusahaan, kantor, laporan,
  langganan, dan notifikasi.
- `tests/notification-display.test.ts` — label/ikon tipe, badge `99+`, dan waktu
  relatif (termasuk tanggal masa depan/validasi input).
- `tests/notification-link.test.ts` — pemetaan `reference_type`/`reference_id`
  ke rute aman dan fallback `null` untuk referensi tak dikenal.
- `tests/theme-tokens.test.ts` — badge role (`rbacRoleBadge`), `fontFamily`
  tipografi, dan helper `tabularNums`.
- `tests/borrowing-detail.test.ts`, `tests/borrowing-format.test.ts`, `tests/borrowing-validation.test.ts` — workflow status peminjaman, aturan role approve/handover/return, validasi tanggal & inspeksi kembali.
- `tests/company-validation.test.ts`, `tests/office-validation.test.ts` — validasi profil perusahaan, kategori aset, dan kantor cabang.
- `tests/dashboard-format.test.ts`, `tests/depreciation-format.test.ts`, `tests/report-format.test.ts` — kalkulasi distribusi kantor, KPI nilai buku, disclaimer penyusutan, katalog 10 laporan, filter query, dan metadata ekspor CSV/PDF.
- `tests/qr-scan.test.ts`, `tests/query-cache-reset.test.ts` — parsing payload QR (`assettrack://assets/<uuid>`) dan pembersihan cache TanStack Query saat ganti user/sign-out.
- `tests/subscription-format.test.ts`, `tests/super-admin-format.test.ts` — quota meter, periode billing/Soft Lock, badge invoice, dan override/paket Super Admin.
- `tests/toast.test.ts` — aturan toast (auto-dismiss, sticky error, dedupe,
  batas 3), kontrak `meta.toast`, dan store toast.

