# Product Requirements Document (PRD): AssetTrack — Multi-Tenant Mobile Fixed Asset Management SaaS

**Versi Dokumen:** 1.0 (Final Planning Baseline)  
**Tanggal:** 2 Desember 2026  
**Bahasa Utama:** Indonesia (dengan istilah teknis standar industri dalam bahasa Inggris)  
**Target Platform:** Mobile Application (React Native + TypeScript + Expo) & Backend API (Python + FastAPI + PostgreSQL)

---

## Daftar Isi

1. [Product Overview](#1-product-overview)
2. [Product Vision](#2-product-vision)
3. [Business Objectives](#3-business-objectives)
4. [Target Users](#4-target-users)
5. [User Personas](#5-user-personas)
6. [User Stories](#6-user-stories)
7. [Functional Requirements](#7-functional-requirements)
8. [Non-Functional Requirements](#8-non-functional-requirements)
9. [Business Rules](#9-business-rules)
10. [Multi-Tenant Architecture Requirements](#10-multi-tenant-architecture-requirements)
11. [User Roles and Permissions](#11-user-roles-and-permissions)
12. [Asset Management Specifications](#12-asset-management-specifications)
13. [Asset Condition and Status Specifications](#13-asset-condition-and-status-specifications)
14. [Asset Depreciation Specifications](#14-asset-depreciation-specifications)
15. [Asset Borrowing Workflow](#15-asset-borrowing-workflow)
16. [Asset Transfer Workflow (Ditunda ke Fase 2)](#16-asset-transfer-workflow-ditunda-ke-fase-2)
17. [Subscription and Billing Specifications](#17-subscription-and-billing-specifications)
18. [Subscription Feature Comparison](#18-subscription-feature-comparison)
19. [Main User Flows](#19-main-user-flows)
20. [Edge Cases and Error Handling](#20-edge-cases-and-error-handling)
21. [Notification Requirements](#21-notification-requirements)
22. [Dashboard and Reporting Requirements](#22-dashboard-and-reporting-requirements)
23. [Mobile Application Requirements](#23-mobile-application-requirements)
24. [Backend Requirements](#24-backend-requirements)
25. [Database Requirements](#25-database-requirements)
26. [API Requirements](#26-api-requirements)
27. [Security Requirements](#27-security-requirements)
28. [Acceptance Criteria](#28-acceptance-criteria)
29. [MVP Scope](#29-mvp-scope)
30. [Future Features](#30-future-features)
31. [Development Roadmap](#31-development-roadmap)
32. [Risks and Technical Considerations](#32-risks-and-technical-considerations)
33. [Confirmed Decisions](#33-confirmed-decisions)
34. [Open Questions](#34-open-questions)

---

## 1. Product Overview

**AssetTrack** adalah platform **Mobile Fixed Asset Management berbasis SaaS Multi-Tenant** yang dirancang untuk membantu banyak perusahaan mengelola aset tetap (*fixed assets*) di satu atau beberapa kantor cabang secara terpusat melalui perangkat mobile.

Platform ini berfokus secara eksklusif pada **aset tetap beridentitas unik** (seperti laptop, komputer, monitor, printer, furnitur, kendaraan, dan peralatan operasional), **bukan** barang habis pakai (*consumable inventory*) atau manajemen stok. Setiap perusahaan beroperasi dalam ruang data yang terisolasi (*tenant isolation*), dapat memantau kondisi fisik dan status operasional aset secara terpisah, meminjamkan aset antarkantor dalam perusahaan yang sama tanpa mengubah kepemilikan, menghitung penyusutan nilai aset secara dinamis (*Straight-Line*), memindai QR Code, serta mengelola paket langganan (*Free*, *Pro*, dan *Enterprise*) berbasis *Feature Entitlement*.

---

## 2. Product Vision

> Menjadi platform manajemen aset tetap mobile-first yang ringan, aman, dan terstruktur bagi perusahaan multi-cabang di Indonesia agar setiap aset dapat dilacak keberadaan, kondisi, peminjaman, dan nilai bukunya secara real-time dalam satu genggaman.

---

## 3. Business Objectives

| ID | Sasaran Bisnis | Indikator Keberhasilan (Terukur pada Tahap Testing & Pilot) |
|---|---|---|
| BO-01 | Menyediakan fondasi SaaS multi-tenant yang aman dan terisolasi | 0 kebocoran data lintas perusahaan pada uji isolasi tenant dan PostgreSQL RLS. |
| BO-02 | Mempercepat pelacakan fisik dan status aset di tingkat kantor | Pemindaian QR Code membuka detail aset secara akurat dengan riwayat aktivitas lengkap. |
| BO-03 | Menertibkan sirkulasi peminjaman aset antarkantor | 100% transaksi peminjaman multi-aset memiliki alur persetujuan, serah terima, dan inspeksi pengembalian tanpa mengubah `home_office_id`. |
| BO-04 | Memberikan visibilitas nilai buku aset | Perhitungan penyusutan *Straight-Line* dinamis pro-rata harian konsisten pada detail aset dan laporan. |
| BO-05 | Memvalidasi model monetisasi SaaS berbasis *Feature Entitlement* | Pembatasan kuota (kantor, aset, user) serta skenario upgrade, downgrade (*Soft Lock*), dan gagal bayar (*Grace Period*) berjalan sesuai aturan paket. |

---

## 4. Target Users

Pengguna target dibagi menjadi tiga tingkatan sesuai hierarki platform:

1. **Pengelola Platform (Platform Level)**:
   - **Super Admin**: Pengelola internal platform SaaS yang memantau daftar perusahaan, konfigurasi paket, dan status langganan.
2. **Pengambil Keputusan & Operasional Perusahaan (Company Level)**:
   - **Company Owner**: Pemilik usaha atau penanggung jawab tertinggi perusahaan yang mengelola langganan, struktur cabang, dan seluruh aset perusahaan.
   - **Company Admin**: Manajer operasional / GA / IT pusat yang mengawasi seluruh kantor cabang dan koordinasi lintas kantor.
3. **Pengelola Operasional Cabang (Office Level)**:
   - **Office Admin**: Kepala cabang atau admin kantor yang bertanggung jawab atas aset, pengguna, dan persetujuan peminjaman di satu kantor.
   - **Inventory Manager**: Staf operasional aset di satu kantor yang melakukan pencatatan aset, pembaruan kondisi fisik, pemindaian QR, dan serah terima peminjaman.

---

## 5. User Personas

| Persona | Role | Latar Belakang & Tujuan | Pain Points Utama |
|---|---|---|---|
| **Raka (34 tahun)** | Company Owner (UKM Berkembang, 3 Cabang) | Pemilik agensi kreatif dengan kantor di Jakarta, Bandung, dan Surabaya. Ingin memantau total aset dan nilai bukunya tanpa spreadsheet manual. | Tidak tahu berapa laptop yang masih bagus, sering hilang jejak saat peralatan dipinjam antar cabang, dan sulit melihat nilai aset saat ini. |
| **Dina (29 tahun)** | Company Admin / GA Pusat | Mengkoordinasikan operasional cabang, pembuatan kantor baru, dan audit aset berkala. | Harus menghubungi admin tiap cabang lewat chat hanya untuk tahu ketersediaan monitor atau proyektor. |
| **Bima (27 tahun)** | Office Admin (Cabang Bali) | Mengelola operasional dan pengguna di kantor Bali serta menyetujui peminjaman keluar. | Sering terjadi dua cabang meminta aset yang sama, atau aset kembali dalam kondisi rusak tanpa catatan siapa peminjamnya. |
| **Sari (24 tahun)** | Inventory Manager (Cabang Jakarta) | Melakukan input aset baru, menempel QR Code, dan mengecek fisik barang datang/kembali. | Pencatatan nomor seri dan foto aset sering tercecer saat bekerja di gudang/ruang kerja menggunakan ponsel. |
| **Andi (30 tahun)** | Super Admin (Pengelola SaaS) | Mengelola operasional platform, memantau perusahaan baru, dan menyesuaikan konfigurasi paket untuk uji coba. | Butuh visibilitas status subscription seluruh perusahaan dari aplikasi yang sama tanpa akses langsung ke database. |

---

## 6. User Stories

### Autentikasi & Manajemen Tenant
- **US-01**: Sebagai calon **Company Owner**, saya ingin mendaftar akun dan otomatis membuat profil perusahaan dengan paket `Free`, agar saya bisa langsung mulai mencatat aset kantor pertama saya.
- **US-02**: Sebagai **Company Owner** atau **Office Admin**, saya ingin mengundang rekan tim dengan role tertentu, agar mereka dapat mengelola aset sesuai batas kewenangannya.
- **US-03**: Sebagai **Super Admin**, saya ingin melihat daftar perusahaan dan mengubah status atau limit paket untuk keperluan konfigurasi/testing, agar ekosistem SaaS terkontrol.

### Manajemen Aset & QR Code
- **US-04**: Sebagai **Inventory Manager**, saya ingin menambahkan aset tetap lengkap dengan foto, kode unik, kategori, kondisi, serta informasi pembelian/penyusutan, agar aset tercatat rapi.
- **US-05**: Sebagai **Inventory Manager**, saya ingin memindai QR Code pada fisik aset melalui kamera ponsel, agar saya langsung melihat detail aset, lokasi resmi, dan status terkininya.
- **US-06**: Sebagai **Office Admin**, saya ingin memisahkan kondisi fisik (*Damaged*) dari status operasional (*Under Maintenance*), agar aset yang rusak tidak dapat dipilih untuk dipinjam kantor lain.

### Peminjaman Antarkantor (Paid Tier)
- **US-07**: Sebagai **Office Admin / Inventory Manager** kantor peminjam, saya ingin mengajukan satu permintaan peminjaman yang berisi beberapa aset dari kantor lain beserta estimasi tanggal kembali, agar kebutuhan acara/operasional cabang terpenuhi.
- **US-08**: Sebagai **Office Admin** kantor asal, saya ingin menyetujui atau menolak permintaan peminjaman serta mencegah konflik bila ada kantor lain yang meminta aset yang sama, agar tidak terjadi *double booking*.
- **US-09**: Sebagai **Office Admin / Inventory Manager**, saya ingin memproses pengembalian sebagian (*partial return*) serta mencatat kondisi aktual tiap item saat diterima kembali, agar aset yang rusak saat dipinjam langsung masuk status pemeliharaan.

### Penyusutan, Dashboard, Laporan & Subscription
- **US-10**: Sebagai **Company Owner**, saya ingin melihat nilai perolehan, akumulasi penyusutan, dan nilai buku saat ini di dashboard perusahaan, agar saya memahami valuasi aset saat ini.
- **US-11**: Sebagai **Company Admin** (Paid Tier), saya ingin mengekspor laporan aset dan riwayat peminjaman dalam format CSV dan PDF, agar dapat dibagikan kepada manajemen.
- **US-12**: Sebagai **Company Owner**, saya ingin melakukan simulasi upgrade dari `Free` ke `Pro`/`Enterprise` maupun downgrade, agar saya dapat membuka fitur multi-kantor dan peminjaman antarkantor.

---

## 7. Functional Requirements

### A. Autentikasi, Pengguna, & RBAC
- **FR-01**: Sistem wajib mendukung registrasi akun baru yang sekaligus membuat satu entitas `Company`, satu `Subscription` awal (`Free Tier`), empat kategori aset bawaan, dan menetapkan pendaftar sebagai `Company Owner`.
- **FR-02**: Sistem wajib mendukung login menggunakan email dan password dengan mekanisme **JWT Access Token** dan **Refresh Token** (disimpan aman di perangkat mobile).
- **FR-03**: Sistem wajib menyediakan alur verifikasi email dan lupa/reset password melalui pengiriman token ke email (menggunakan adapter SMTP/Mailpit pada lingkungan lokal).
- **FR-04**: Satu akun pengguna (`email`) hanya dapat terhubung ke **satu perusahaan** (`Strict Single-Company`), kecuali `Super Admin` platform (`company_id = NULL`).
- **FR-05**: `Office Admin` dan `Inventory Manager` terikat secara ketat ke **satu kantor** (`office_id`), sedangkan `Company Owner` dan `Company Admin` memiliki cakupan ke seluruh kantor dalam perusahaannya.
- **FR-06**: Sistem wajib mendukung mekanisme undangan pengguna via email/token dengan validasi kuota `max_users` dari paket langganan perusahaan dan pencegahan *privilege escalation*.

### B. Manajemen Perusahaan, Kantor, & Kategori Aset
- **FR-07**: `Company Owner` dan `Company Admin` dapat melihat serta memperbarui profil perusahaan (nama, alamat, kontak, logo opsional).
- **FR-08**: `Company Owner` dan `Company Admin` dapat membuat, melihat, dan memperbarui kantor cabang selama belum mencapai batas `max_offices` paket langganan.
- **FR-09**: `Company Owner` dan `Company Admin` dapat mengelola kategori aset dinamis per perusahaan (CRUD kategori), dengan 4 kategori default (`Elektronik & IT`, `Furnitur`, `Kendaraan`, `Peralatan Kantor`) otomatis dibuat saat registrasi perusahaan.

### C. Manajemen Aset & QR Code
- **FR-10**: Pengguna berwenang dapat menambahkan aset tetap dengan validasi kuota `max_assets`, atribut wajib/opsional, serta unggah maksimal beberapa foto aset ke *Object Storage*.
- **FR-11**: Setiap aset memiliki kode aset (`asset_code`) unik dalam lingkup perusahaan dan UUID/kode QR unik yang dapat digenerate sebagai gambar QR Code di layar detail aset serta diunduh/dibagikan sebagai gambar satuan.
- **FR-12**: Aplikasi mobile wajib menyediakan **QR Code Scanner** menggunakan kamera perangkat untuk membaca QR aset milik perusahaan pengguna yang sedang login dan langsung membuka layar *Asset Detail*.
- **FR-13**: Pengguna dapat mencari aset (berdasarkan nama, `asset_code`, nomor seri) dan memfilter berdasarkan kantor, kategori, kondisi fisik, dan status operasional dengan *pagination*.
- **FR-14**: Sistem wajib mencatat seluruh perubahan penting pada aset (pembuatan, edit atribut, perubahan kondisi/status, peminjaman, pengembalian, edit nilai finansial) ke dalam **Asset Activity Log** yang tidak dapat diubah (*append-only*).

### D. Penyusutan Nilai Aset
- **FR-15**: Sistem wajib menghitung penyusutan secara **dinamis (*on-the-fly*)** menggunakan metode **Straight-Line** pro-rata harian berdasarkan `acquisition_cost`, `residual_value`, `useful_life_months`, dan `depreciation_start_date`.
- **FR-16**: Sistem wajib menyediakan flag `is_depreciable` untuk mengecualikan aset tertentu dari perhitungan penyusutan.
- **FR-17**: Sistem wajib menghentikan penyusutan secara otomatis ketika aset berstatus `Retired` atau `Lost` berdasarkan `depreciation_stopped_at`, serta menjaga nilai buku tidak pernah lebih rendah dari `residual_value`.

### E. Peminjaman Aset Antarkantor (Paid Tier)
- **FR-18**: Pengguna pada perusahaan berpaket `Pro`/`Enterprise` dapat membuat permintaan peminjaman multi-aset (`borrowing_requests` + `borrowing_items`) dari satu kantor asal (`source_office_id`) ke satu kantor peminjam (`target_office_id`) dalam perusahaan yang sama.
- **FR-19**: Sistem wajib menerapkan alur lengkap peminjaman: Pengajuan → Persetujuan/Penolakan (`Office Admin` asal atau override `Company Admin`/`Owner`) → Persiapan & Serah Terima → Konfirmasi Penerimaan Peminjam → Permintaan Pengembalian (penuh atau sebagian per item) → Konfirmasi Penerimaan & Inspeksi Kondisi oleh Kantor Asal → Selesai.
- **FR-20**: Peminjaman hanya memperbarui `current_office_id` sementara aset berada di kantor peminjam dan **dilarang mengubah `home_office_id`**.
- **FR-21**: Sistem wajib menangani permintaan kedaluwarsa (*expired*), pembatalan (*cancelled*), perpanjangan (*extension* dengan persetujuan ulang), keterlambatan (*overdue*), konflik beberapa kantor meminta aset sama (*lock saat approved*), serta pelaporan aset rusak atau hilang selama masa peminjaman.

### F. Subscription, Billing Simulator, & Super Admin
- **FR-22**: Sistem wajib mengelola 3 paket langganan (`Free`, `Pro`, `Enterprise`) berbasis **Feature Entitlement** yang dimiliki oleh perusahaan (`company_id`).
- **FR-23**: Sistem wajib menyediakan **Internal Billing Simulator** menggunakan *Payment Adapter Pattern* untuk menguji alur upgrade, downgrade, perpanjangan, pembatalan, riwayat invoice/pembayaran, simulasi bayar sukses, dan simulasi bayar gagal.
- **FR-24**: Sistem wajib menerapkan kebijakan **Soft Lock** saat perusahaan melebihi kuota pasca-downgrade dan **Grace Period 7 hari** (`past_due`) saat pembayaran perpanjangan gagal.
- **FR-25**: Aplikasi mobile menyediakan modul khusus **Super Admin** (hanya muncul jika role = `super_admin`) untuk melihat daftar perusahaan, memantau subscription, serta mengubah konfigurasi paket/limit dan status langganan perusahaan guna pengujian.

### G. Dashboard, Reporting, & Notifikasi
- **FR-26**: Sistem wajib menyediakan **Office Dashboard** (Free & Paid) dan **Company Dashboard** (akses penuh Paid Tier; ringkasan terbatas pada Free Tier).
- **FR-27**: Perusahaan dengan `Paid Tier` dapat mengakses 10 jenis laporan operasional/aset dan mengekspornya ke format **CSV dan PDF**.
- **FR-28**: Sistem wajib mengirimkan **In-App Notification** (Free & Paid) serta **Email Notification** (email autentikasi wajib untuk semua; email alert operasional/billing untuk Paid Tier).

---

## 8. Non-Functional Requirements

| Kategori | ID | Spesifikasi Terukur |
|---|---|---|
| **Security** | NFR-01 | Isolasi data multi-tenant ditegakkan pada dua lapis: Application-Level Authorization (`company_id` dari token/DB) dan **PostgreSQL Row-Level Security (RLS)** menggunakan role database non-superuser. |
| **Security** | NFR-02 | Password di-hash menggunakan Argon2id atau bcrypt; token refresh disimpan ter-hash di database dengan rotasi saat refresh; komunikasi produksi wajib HTTPS/TLS. |
| **Security** | NFR-03 | Upload foto aset divalidasi tipe MIME/magic bytes (`image/jpeg`, `image/png`, `image/webp`) dan ukuran maksimal (mis. 5 MB per foto), disimpan ke S3-compatible storage dengan nama file acak (UUID). |
| **Performance** | NFR-04 | Seluruh endpoint daftar (aset, peminjaman, notifikasi, log aktivitas, laporan) wajib mendukung pagination (`limit`/`offset` atau cursor) dengan batas maksimal 100 item per request. |
| **Performance** | NFR-05 | Query database utama wajib didukung composite index berawalan `company_id` (mis. `(company_id, home_office_id)`, `(company_id, operational_status)`). |
| **Performance** | NFR-06 | Waktu respons API standar untuk list/detail query ditargetkan < 500 ms pada dataset uji normal (hingga ribuan aset per perusahaan). |
| **Reliability** | NFR-07 | Seluruh mutasi transaksi peminjaman (approval, serah terima, pengembalian) dan billing wajib berjalan dalam **database transaction (ACID)** dengan *row-level locking* (`SELECT ... FOR UPDATE`) untuk mencegah race condition. |
| **Reliability** | NFR-08 | Kegagalan pengiriman email tidak boleh menggagalkan transaksi inti database (dijalankan asinkron via background task/worker dengan retry log). |
| **Maintainability** | NFR-09 | Backend disusun sebagai **Modular Monolith** dengan pemisahan layer `router → service → repository/model` dan migrasi skema dikelola 100% via **Alembic**. |
| **Maintainability** | NFR-10 | Kontrak API OpenAPI dari FastAPI digunakan untuk menghasilkan tipe TypeScript di frontend agar komunikasi API *type-safe*. |
| **Usability** | NFR-11 | Setiap layar mobile wajib menangani 6 state UI: *Loading*, *Empty*, *Error* (dengan retry), *Form Validation*, *Confirmation Dialog* (untuk aksi destruktif/kritikal), dan *Permission/Entitlement Lock State*. |

---

## 9. Business Rules

1. **BR-01 (Isolasi Tenant)**: Setiap data bisnis wajib memiliki `company_id`. Pengguna dilarang mengakses, memodifikasi, atau memindai QR aset milik perusahaan lain.
2. **BR-02 (Kepemilikan vs Lokasi)**: Peminjaman antarkantor hanya mengubah `current_office_id` aset. Hanya `home_office_id` yang merepresentasikan kantor pemilik resmi, dan tidak boleh berubah selama peminjaman.
3. **BR-03 (Konsistensi Kondisi & Status)**: Aset hanya boleh berada dalam status `Available` apabila kondisi fisiknya `Good`. Aset dengan kondisi `Damaged` atau `Under Repair` dilarang dimasukkan ke permintaan peminjaman baru.
4. **BR-04 (Transaksi Multi-Asset & Konflik)**: Satu permintaan peminjaman dapat berisi lebih dari satu aset dari `source_office_id` yang sama. Beberapa kantor diperbolehkan mengajukan permintaan untuk aset yang sama selama masih `pending_approval`. Begitu satu permintaan disetujui (`approved`), item aset terkait langsung terkunci, dan item yang bersaing pada permintaan lain otomatis berubah menjadi `rejected` disertai notifikasi.
5. **BR-05 (Kewenangan Persetujuan Peminjaman)**: Permintaan peminjaman hanya dapat disetujui atau ditolak oleh `Office Admin` dari `source_office_id`, atau oleh `Company Admin` / `Company Owner` dari perusahaan tersebut. `Inventory Manager` tidak memiliki hak persetujuan keluar.
6. **BR-06 (Pengembalian Sebagian & Insiden)**: Pengembalian diproses pada level item (`borrowing_items`). Jika saat inspeksi pengembalian item dinyatakan `Damaged`, aset otomatis berstatus `Under Maintenance` dengan lokasi kembali ke `home_office_id`. Jika dilaporkan `Lost`, aset menjadi `Lost`, penyusutan dihentikan, dan admin terkait menerima notifikasi.
7. **BR-07 (Kedaluwarsa & Perpanjangan)**: Permintaan `pending_approval` otomatis menjadi `expired` jika melewati `requested_start_date` (atau 7 hari sejak pengajuan jika `requested_start_date` belum lewat namun melebihi batas tunggu). Perpanjangan tanggal pengembalian wajib diajukan sebelum/saat masa pinjam dan disetujui kantor asal.
8. **BR-08 (Aturan Penyusutan)**: Metode awal adalah *Straight-Line* pro-rata harian mulai dari `depreciation_start_date` (default = `purchase_date`). Nilai buku minimum adalah `residual_value`. Penyusutan berhenti saat status menjadi `Retired` atau `Lost`. Perubahan `acquisition_cost`, `residual_value`, `useful_life`, atau `depreciation_start_date` memicu perhitungan ulang dari awal dan wajib dicatat di audit log.
9. **BR-09 (Disclaimer Akuntansi)**: Perhitungan penyusutan bersifat estimasi pengelolaan nilai aset internal dan tidak menggantikan standar akuntansi (PSAK) maupun ketentuan perpajakan resmi yang berlaku.
10. **BR-10 (Entitlement & Downgrade Soft Lock)**: Downgrade tidak pernah menghapus data. Jika jumlah kantor, aset, atau user melebihi batas paket baru, perusahaan masuk kondisi **Soft Lock** (dilarang membuat kantor baru, aset baru, user baru, atau permintaan peminjaman baru, namun tetap bisa membaca data dan menyelesaikan pengembalian pinjaman yang masih aktif).
11. **BR-11 (Grace Period Gagal Bayar)**: Jika perpanjangan langganan berbayar gagal dibayar, subscription masuk status `past_due` selama **7 hari**. Jika hingga hari ke-7 belum dibayar, subscription otomatis diturunkan ke `Free Tier` (terkena aturan BR-10 jika melebihi kuota).
12. **BR-12 (Anti Privilege Escalation)**: Pengguna hanya dapat mengundang atau mengubah role pengguna lain dengan tingkatan di bawah/setara wewenangnya dalam scope yang sah; tidak seorang pun di level company dapat menetapkan role `Super Admin`, dan `Office Admin` hanya dapat mengelola `Inventory Manager` di kantornya sendiri.

---

## 10. Multi-Tenant Architecture Requirements

### Pendekatan yang Dipilih: Shared Database + Shared Schema + `company_id` + Dual Enforcement

```
+-------------------------------------------------------------------+
|                   Mobile App (React Native / Expo)                |
+-------------------------------------------------------------------+
                                  | HTTPS (Bearer JWT)
                                  v
+-------------------------------------------------------------------+
|                     FastAPI Modular Monolith                      |
|  [Auth Middleware] -> Ekstrak user_id, role, company_id, office_id|
|  [Tenant Dependency] -> Set DB session:                           |
|       SET LOCAL app.current_company_id = '<uuid>';                |
|  [Entitlement Guard] -> Cek paket aktif & limit fitur             |
+-------------------------------------------------------------------+
                                  | SQLAlchemy Async
                                  v
+-------------------------------------------------------------------+
|               PostgreSQL (Shared Database & Schema)               |
|  - Non-superuser DB app role (wajib agar RLS aktif!)              |
|  - RLS Policy pada tabel tenant:                                  |
|    current_setting('app.bypass_rls', true) = 'on'                 |
|    OR company_id = nullif(current_setting('app.current_company_id', true), '')::uuid |
|  - Composite Indexes: (company_id, ...)                           |
+-------------------------------------------------------------------+
```

### Ketentuan Teknis Multi-Tenancy
1. **Kolom `company_id` Wajib pada Seluruh Tabel Tenant**: Tabel `offices`, `asset_categories`, `assets`, `asset_photos`, `asset_activity_logs`, `borrowing_requests`, `borrowing_items`, `subscriptions`, `invoices`, `notifications`, dan `user_invitations` wajib menyimpan `company_id` secara langsung (denormalisasi terkontrol) agar policy RLS dan indexing berjalan cepat tanpa `JOIN` berlapis.
2. **Eksekusi RLS di Connection Pool**: Karena SQLAlchemy menggunakan connection pool, pengesetan variabel sesi PostgreSQL **wajib memakai `SET LOCAL`** di dalam transaksi database per HTTP request (bukan `SET` global) agar konteks tenant tidak bocor ke request berikutnya di pool.
3. **Bypass RLS Terkontrol**: Endpoint yang memang bersifat lintas-tenant (login, register, verifikasi email, terima undangan, webhook/billing internal, dan endpoint `Super Admin`) menjalankan transaksi dengan `SET LOCAL app.bypass_rls = 'on'` melalui dependency khusus yang teraudit, bukan menonaktifkan RLS pada tabel.

---

## 11. User Roles and Permissions

### Daftar Role (Tanpa `Employee` / `Office Member`)

| Level | Role | Cakupan Akses | Deskripsi |
|---|---|---|---|
| **Platform** | `super_admin` | Seluruh Platform (`company_id = NULL`) | Mengelola daftar perusahaan, memantau subscription, konfigurasi paket & limit untuk operasional/testing. |
| **Company** | `company_owner` | 1 Perusahaan (Seluruh Kantor) | Pemilik penuh perusahaan, pengelola subscription/billing, kantor, user, laporan, dan override persetujuan. |
| **Company** | `company_admin` | 1 Perusahaan (Seluruh Kantor) | Pengelola operasional perusahaan, kantor, user (non-owner), seluruh aset, laporan, dan override peminjaman. |
| **Office** | `office_admin` | 1 Kantor (`office_id` tunggal) | Pengelola kantor, user kantor (`Inventory Manager`), aset kantornya, dan pemberi persetujuan peminjaman keluar. |
| **Office** | `inventory_manager` | 1 Kantor (`office_id` tunggal) | Pelaksana operasional aset (CRUD aset, kondisi, QR), pengajuan pinjaman, serah terima, dan inspeksi pengembalian. |

### Matriks Hak Akses (RBAC Matrix)

| Aksi / Modul | Super Admin | Company Owner | Company Admin | Office Admin | Inventory Manager |
|---|:---:|:---:|:---:|:---:|:---:|
| Kelola Paket & Status Perusahaan Platform | ✅ | ❌ | ❌ | ❌ | ❌ |
| Kelola Profil Perusahaan | ❌ | ✅ | ✅ | ❌ | ❌ |
| Kelola Subscription & Billing | ❌ | ✅ | ❌ *(Read-only)* | ❌ | ❌ |
| Tambah / Edit / Nonaktifkan Kantor | ❌ | ✅ | ✅ | Edit info kantor sendiri | ❌ |
| Kelola Kategori Aset Perusahaan | ❌ | ✅ | ✅ | ❌ *(Read-only)* | ❌ *(Read-only)* |
| Undang & Atur Role `Company Admin` / `Office Admin` | ❌ | ✅ | Hanya `Office Admin` & `Inv. Manager` | ❌ | ❌ |
| Undang & Atur Role `Inventory Manager` | ❌ | ✅ | ✅ | Hanya kantor sendiri | ❌ |
| Lihat Daftar Aset & Detail Aset | ❌ *(Metadata saja)* | Seluruh kantor | Seluruh kantor | Kantor sendiri + aset terkait pinjaman | Kantor sendiri + aset terkait pinjaman |
| Tambah / Edit / Arsipkan Aset | ❌ | Seluruh kantor | Seluruh kantor | Kantor sendiri (`home_office`) | Kantor sendiri (`home_office`) |
| Ubah Kondisi Fisik & Status `Under Maintenance` | ❌ | ✅ | ✅ | Kantor sendiri | Kantor sendiri |
| Ubah Status Aset ke `Retired` / `Lost` (atau Reaktivasi) | ❌ | ✅ | ✅ | Kantor sendiri | ❌ |
| Scan QR Code Aset Perusahaan | ❌ | ✅ | ✅ | ✅ | ✅ |
| Ajukan Permintaan Peminjaman Antarkantor | ❌ | ✅ | ✅ | Untuk kantornya | Untuk kantornya |
| Setujui / Tolak Peminjaman Keluar (`source_office`) | ❌ | ✅ *(Override)* | ✅ *(Override)* | Hanya aset kantornya | ❌ |
| Konfirmasi Penyerahan / Penerimaan / Pengembalian | ❌ | ✅ | ✅ | Kantor terkait | Kantor terkait |
| Lihat Dashboard & Laporan Perusahaan + Export | ❌ | ✅ | ✅ | Hanya laporan kantornya | Hanya lihat dasar |

---

## 12. Asset Management Specifications

### Atribut Aset (Wajib vs Opsional)

| Atribut | Tipe Data | Wajib/Opsional | Keterangan & Aturan |
|---|---|---|---|
| `id` (Asset ID) | UUID | Wajib (Sistem) | Primary key internal & referensi QR token. |
| `company_id` | UUID | Wajib (Sistem) | Identitas tenant pemilik aset. |
| `home_office_id` | UUID | Wajib | Kantor pemilik resmi aset. Tidak berubah saat peminjaman. |
| `current_office_id` | UUID | Wajib (Sistem) | Lokasi fisik saat ini (awalnya sama dengan `home_office_id`). |
| `category_id` | UUID | Wajib | Merujuk kategori milik perusahaan. |
| `asset_name` | String (150) | Wajib | Nama aset (mis. *MacBook Pro 14 M3*). |
| `asset_code` | String (50) | Wajib | Kode unik per perusahaan (mis. `AST-JKT-0001`), auto-generate atau manual. |
| `qr_payload` | String (100) | Wajib (Sistem) | Token/URI unik terenkode pada QR (mis. `assettrack://assets/<uuid>`). |
| `condition` | Enum | Wajib | `good`, `damaged`, `under_repair` (default: `good`). |
| `operational_status` | Enum | Wajib | `available`, `borrowed`, `under_maintenance`, `retired`, `lost` (default: `available`). |
| `is_depreciable` | Boolean | Wajib | Default `true`. Jika `false`, field penyusutan opsional. |
| `purchase_date` | Date | Wajib jika `is_depreciable=true` | Tanggal perolehan aset (juga menjadi default `depreciation_start_date`). |
| `purchase_price` | Numeric(15,2) | Wajib jika `is_depreciable=true` | Harga perolehan (`>= 0`). |
| `residual_value` | Numeric(15,2) | Wajib jika `is_depreciable=true` | Nilai sisa (`>= 0` dan `<= purchase_price`, default `0`). |
| `useful_life_months` | Integer | Wajib jika `is_depreciable=true` | Umur ekonomis dalam bulan (`> 0`, mis. 60 bulan untuk 5 tahun). |
| `depreciation_method` | Enum | Wajib (Sistem) | `straight_line` (MVP). |
| `depreciation_start_date` | Date | Opsional (Default `purchase_date`) | Tanggal mulai dihitungnya penyusutan. |
| `depreciation_stopped_at` | Date | Opsional (Sistem) | Diisi otomatis saat status menjadi `retired` atau `lost`. |
| `brand` | String (100) | Opsional | Merek (mis. *Apple*, *Dell*). |
| `model` | String (100) | Opsional | Tipe/model perangkat. |
| `serial_number` | String (100) | Opsional | Nomor seri pabrikan (unik opsional per company). |
| `warranty_expiration` | Date | Opsional | Tanggal habis masa garansi. |
| `description` | Text | Opsional | Catatan spesifikasi tambahan. |
| `photos` | Relasi `asset_photos` | Opsional | Hingga 5 foto per aset (URL S3/MinIO). |
| `archived_at` | Timestamp | Opsional (Sistem) | Soft-delete / arsip aset. |

*Catatan: `annual_depreciation`, `monthly_depreciation`, `accumulated_depreciation`, dan `current_book_value` dihitung secara dinamis oleh backend service saat detail/laporan diminta.*

---

## 13. Asset Condition and Status Specifications

Aplikasi memisahkan **Kondisi Fisik** (keadaan barang) dan **Status Operasional** (ketersediaan/siklus pakai) secara tegas:

### Definisi Kategori
- **Kondisi Fisik (`condition`) — Fixed Enum**:
  1. `good`: Kondisi fisik baik dan layak operasional.
  2. `damaged`: Mengalami kerusakan fisik/fungsi, perlu perbaikan atau peninjauan.
  3. `under_repair`: Sedang dalam proses perbaikan oleh teknisi/vendor.
- **Status Operasional (`operational_status`) — Fixed Enum**:
  1. `available`: Tersedia di kantor saat ini dan siap digunakan atau dipinjam.
  2. `borrowed`: Sedang dipinjam oleh kantor lain melalui transaksi peminjaman aktif.
  3. `under_maintenance`: Sedang ditahan dari penggunaan/peminjaman untuk pemeliharaan atau perbaikan.
  4. `retired`: Dipensiunkan / dihapusbukukan / dijual (tidak aktif lagi).
  5. `lost`: Hilang dan tidak berada dalam penguasaan perusahaan.

### Matriks Validasi Kombinasi & Aturan Transisi

| Kondisi \ Status | `available` | `borrowed` | `under_maintenance` | `retired` | `lost` |
|---|:---:|:---:|:---:|:---:|:---:|
| **`good`** | ✅ Diizinkan | ✅ Diizinkan | ✅ *(Servis berkala)* | ✅ | ✅ |
| **`damaged`** | ❌ Dilarang | ❌ *(Kecuali baru rusak saat dipinjam sebelum check-in)* | ✅ Diizinkan | ✅ | ✅ |
| **`under_repair`** | ❌ Dilarang | ❌ Dilarang | ✅ Diizinkan | ✅ | ✅ |

**Aturan Transisi Penting**:
1. Mengubah aset `available` menjadi `damaged` atau `under_repair` **otomatis memindahkan** `operational_status` ke `under_maintenance` (kecuali aset sedang `borrowed`, di mana perubahan dicatat saat inspeksi pengembalian).
2. Aset berstatus `borrowed` **tidak dapat** diedit secara manual status operasionalnya menjadi `available` dari halaman edit aset; perubahan status kembali harus melewati alur konfirmasi pengembalian peminjaman agar konsisten dengan `current_office_id`.
3. Aset berstatus `retired` atau `lost` tidak dapat dipilih dalam peminjaman dan hanya bisa direaktivasi ke `available`/`under_maintenance` oleh `Office Admin`, `Company Admin`, atau `Company Owner`.

---

## 14. Asset Depreciation Specifications

### Rumus Dasar (Straight-Line Pro-Rata Harian Dinamis)

Seluruh perhitungan uang menggunakan tipe presisi desimal (`Decimal` / `NUMERIC(15,2)`), bukan *floating-point*:

1. **Nilai yang Dapat Disusutkan (*Depreciable Base*)**:
   $$\text{Depreciable Base} = \max(0,\; \text{Acquisition Cost} - \text{Residual Value})$$
2. **Penyusutan Tahunan & Bulanan (Indikatif)**:
   $$\text{Useful Life Years} = \frac{\text{Useful Life Months}}{12}$$
   $$\text{Annual Depreciation} = \frac{\text{Depreciable Base}}{\text{Useful Life Years}}, \qquad \text{Monthly Depreciation} = \frac{\text{Depreciable Base}}{\text{Useful Life Months}}$$
3. **Perhitungan Dinamis *On-The-Fly* per Tanggal Evaluasi (`as_of_date`)**:
   - Tanggal akhir umur ekonomis: `end_of_life_date = depreciation_start_date + useful_life_months` (kalender).
   - `total_useful_days = (end_of_life_date - depreciation_start_date).days`
   - `effective_date = min(as_of_date, depreciation_stopped_at)` (jika ada `depreciation_stopped_at`).
   - Jika `is_depreciable == false` atau `effective_date <= depreciation_start_date`:
     - `accumulated_depreciation = 0.00`
     - `current_book_value = acquisition_cost`
   - Jika tidak:
     - `elapsed_days = min(total_useful_days, (effective_date - depreciation_start_date).days)`
     - `accumulated_depreciation = round(Depreciable Base * (elapsed_days / total_useful_days), 2)`
     - `current_book_value = max(residual_value, acquisition_cost - accumulated_depreciation)`

### Contoh Perhitungan (Mengikuti Kasus Referensi)
- **Harga Perolehan**: Rp15.000.000 | **Nilai Residu**: Rp1.000.000 | **Umur Ekonomis**: 60 bulan (5 tahun)
- **Depreciable Base**: Rp14.000.000
- **Penyusutan Tahunan**: Rp2.800.000/tahun | **Penyusutan Bulanan**: Rp233.333,33/bulan
- Pada hari ke-180 dari 1.826 hari (5 tahun):
  - Akumulasi Penyusutan = $\text{Rp14.000.000} \times \frac{180}{1826} \approx \text{Rp1.380.065,72}$
  - Nilai Buku Saat Ini = $\text{Rp15.000.000} - \text{Rp1.380.065,72} = \text{Rp13.619.934,28}$

### Business Rules Khusus Penyusutan
- **Aset Non-Depreciable**: Jika `is_depreciable = false`, nilai buku tetap sama dengan `acquisition_cost` (atau Rp0 jika tidak diisi).
- **Mencapai Nilai Residu**: Karena `elapsed_days` dibatasi maksimal `total_useful_days` dan hasil dikunci `>= residual_value`, nilai buku tidak akan pernah turun di bawah nilai residu.
- **Perubahan Parameter Finansial**: Mengedit `purchase_price`, `residual_value`, `useful_life_months`, atau `depreciation_start_date` memicu *retroactive recalculation* dan mencatat `old_value` & `new_value` ke dalam `asset_activity_logs`.
- **Aset Pensiun / Hilang**: Saat status berubah menjadi `Retired` atau `Lost`, `depreciation_stopped_at` diisi tanggal hari itu sehingga nilai buku membeku pada nilai terakhirnya.

---

## 15. Asset Borrowing Workflow

Fitur ini tersedia untuk perusahaan pada paket **`Pro`** dan **`Enterprise`**. Setiap permintaan (`borrowing_requests`) memiliki satu `source_office_id` (kantor pemilik aset), satu `target_office_id` (kantor peminjam), dan 1 atau lebih item (`borrowing_items`).

### Diagram Alur Status Peminjaman

```mermaid
stateDiagram-v2
    [*] --> pending_approval : Ajukan Permintaan (Multi-Asset)
    pending_approval --> approved : Disetujui Office Admin Asal / Company Admin
    pending_approval --> rejected : Ditolak / Kalah Konflik Aset
    pending_approval --> cancelled : Dibatalkan Peminjam
    pending_approval --> expired : Melewati Tanggal Mulai / Batas Tunggu

    approved --> ready_for_handover : Kantor Asal Siapkan Aset
    approved --> cancelled : Dibatalkan sebelum Serah Terima

    ready_for_handover --> borrowed : Kantor Peminjam Konfirmasi Terima
    borrowed --> return_requested : Peminjam Ajukan Pengembalian (Full/Partial)
    borrowed --> overdue : Melewati Tanggal Estimasi Kembali
    overdue --> return_requested : Peminjam Ajukan Pengembalian

    return_requested --> partially_returned : Sebagian Item Dikonfirmasi Kembali
    partially_returned --> return_requested : Ajukan Sisa Item
    partially_returned --> completed : Seluruh Item Selesai
    return_requested --> completed : Seluruh Item Dikonfirmasi Asal (Good/Damaged/Lost)
```

### Rincian Tahapan Transaksi
1. **Pengajuan (`pending_approval`)**: Peminjam (`Office Admin`/`Inventory Manager` di `target_office_id`, atau `Company Admin`/`Owner`) memilih `source_office_id`, memilih 1..N aset berstatus `available` & kondisi `good` yang tidak sedang terkunci oleh request `approved` lain, menentukan `requested_start_date`, `expected_return_date`, dan `reason`.
2. **Persetujuan (`approved`) & Resolusi Konflik**: `Office Admin` kantor asal (atau `Company Admin`/`Owner`) menyetujui permintaan dalam transaksi DB (`SELECT ... FOR UPDATE`). Item aset langsung dikunci; item yang meminta `asset_id` yang sama pada request lain berstatus `pending_approval` otomatis ditandai `rejected` (dan jika seluruh item pada request kompetitor tersebut ditolak, header request kompetitor otomatis berubah menjadi `rejected` disertai notifikasi konflik).
3. **Persiapan (`ready_for_handover`)**: Petugas kantor asal menandai aset siap diserahkan/dikirim (dapat disertai catatan serah terima).
4. **Konfirmasi Penerimaan Peminjam (`borrowed`)**: Petugas kantor peminjam mengonfirmasi penerimaan fisik (bisa dengan scan QR). Sistem memperbarui aset: `operational_status = borrowed`, `current_office_id = target_office_id`, sedangkan `home_office_id` tetap `source_office_id`.
5. **Perpanjangan (`Extension`)**: Saat `borrowed` atau `overdue`, peminjam dapat mengirim permintaan perpanjangan (`new_expected_return_date` + alasan). Jika disetujui kantor asal, `expected_return_date` diperbarui (jika sebelumnya `overdue` dan tanggal baru > hari ini, status kembali ke `borrowed`).
6. **Pengembalian & Inspeksi Kondisi (`return_requested` → `completed` / `partially_returned`)**:
   - Peminjam memilih item yang hendak dikembalikan (bisa sebagian item dulu).
   - Kantor asal mengonfirmasi penerimaan dan memilih **kondisi aktual per item**:
     - **`Good`**: `current_office_id` aset kembali ke `home_office_id`, `operational_status = available`.
     - **`Damaged`**: `current_office_id` aset kembali ke `home_office_id`, `condition = damaged`, `operational_status = under_maintenance`, catatan kerusakan tersimpan di item & activity log.
     - **`Lost`**: `operational_status = lost`, `depreciation_stopped_at = today`, item selesai dengan status `lost_during_loan`, notifikasi dikirim ke `Office Admin` asal dan `Company Admin`/`Owner`.
   - Header permintaan dinyatakan `completed` jika seluruh `borrowing_items` telah berstatus final (`returned_good`, `returned_damaged`, `lost`, `rejected`, atau `cancelled`).

---

## 16. Asset Transfer Workflow (Ditunda ke Fase 2)

> [!NOTE]
> Berdasarkan keputusan ruang lingkup produk, fitur **Asset Transfer (Perpindahan Kepemilikan Permanen Antarkantor)** **ditunda ke Fase 2 (Post-MVP)** untuk menjaga fokus dan ketajaman versi 1.0.

Meski ditunda, kesiapan arsitektur sudah dibangun sejak Versi 1.0:
- Skema aset memisahkan `home_office_id` (kepemilikan resmi) dan `current_office_id` (lokasi fisik).
- Pada Fase 2, alur Asset Transfer akan memungkinkan `Company Owner` / `Company Admin` (atau persetujuan dua kantor) memindahkan `home_office_id` dan `current_office_id` secara permanen ketika aset berstatus `Available`, disertai pencatatan khusus pada `asset_activity_logs`.

---

## 17. Subscription and Billing Specifications

### Arsitektur Subscription & Entitlement
- Subscription terikat ke **perusahaan (`company_id`)**, satu subscription aktif per perusahaan.
- Menggunakan pendekatan **Feature Entitlement** berbasis konfigurasi paket di database (`subscription_plans`), bukan *hardcoded if-else* di setiap fitur.
- Setiap kali `Company Owner` melakukan aksi berbatas kuota atau fitur premium, `EntitlementGuard` di FastAPI memeriksa limit & flag fitur dari plan aktif.

### Mekanisme Billing Simulator (Versi 1.0)
- Backend mengimplementasikan interface abstrak `PaymentProviderAdapter` dengan implementasi default `InternalSimulatorAdapter` (siap ditambah `MidtransAdapter` / `XenditAdapter` di Fase 2 tanpa mengubah logika bisnis billing).
- **Siklus Tagihan (`billing_cycle`)**: Bulanan (`monthly`, 30 hari).
- **Alur Transaksi**:
  1. `Company Owner` memilih paket baru (`Upgrade` atau `Downgrade`) di layar Subscription.
  2. Untuk **Upgrade** ke paket berbayar: sistem membuat `Invoice` berstatus `pending`, membuka layar *Checkout Simulator* (pilihan simulasi metode QRIS/VA), dengan dua tombol uji: **"Simulasikan Bayar Sukses"** dan **"Simulasikan Bayar Gagal"**.
  3. Jika sukses: invoice menjadi `paid`, subscription langsung aktif mengikuti paket & limit baru secara seketika, dan invoice masuk ke riwayat pembayaran.
  4. Jika gagal: invoice menjadi `failed`, subscription tetap pada paket sebelumnya (jika upgrade awal) atau masuk `past_due` (jika perpanjangan otomatis).
  5. Untuk **Perpanjangan**: `Company Owner` (atau job simulator/Super Admin untuk mempercepat skenario waktu saat testing) dapat memicu jatuh tempo perpanjangan untuk menguji skenario sukses maupun gagal bayar.
  6. Untuk **Pembatalan (`Cancel`)**: Subscription tetap aktif hingga `current_period_end`, lalu otomatis turun ke `Free Tier` pada akhir periode.
  7. Untuk **Downgrade**: Dijadwalkan aktif pada akhir periode berjalan (atau langsung berlaku jika pengguna memilih konfirmasi instan saat testing), tanpa menghapus data apa pun (**Soft Lock**, BR-10).

---

## 18. Subscription Feature Comparison

| Fitur / Kuota | Free Tier | Pro Tier | Enterprise Tier |
|---|---|---|---|
| **Harga (Referensi IDR/Bulan)** | **Rp0** | **Rp149.000** | **Rp499.000** |
| **Maks. Perusahaan per Akun** | 1 *(Strict Single-Company)* | 1 *(Strict Single-Company)* | 1 *(Strict Single-Company)* |
| **Maks. Kantor (`max_offices`)** | **1** | **5** | **Unlimited** *(atau cap teknis sangat tinggi, mis. 999)* |
| **Maks. Aset (`max_assets`)** | **25** | **500** | **Unlimited** |
| **Maks. Pengguna (`max_users`)** | **3** | **25** | **Unlimited** |
| **Manajemen Aset, Foto & QR Code** | ✅ | ✅ | ✅ |
| **Kondisi vs Status Operasional** | ✅ | ✅ | ✅ |
| **Penyusutan Straight-Line Dinamis** | ✅ *(Dasar per aset)* | ✅ *(Lengkap + ringkasan perusahaan)* | ✅ *(Lengkap + ringkasan perusahaan)* |
| **Peminjaman Aset Antarkantor** | ❌ | ✅ *(Multi-asset & partial return)* | ✅ *(Multi-asset & partial return)* |
| **Dashboard Kantor** | ✅ *(Dasar)* | ✅ *(Lengkap)* | ✅ *(Lengkap)* |
| **Dashboard Perusahaan Lintas Kantor** | ❌ *(Ringkasan sangat terbatas 1 kantor)* | ✅ *(Lengkap)* | ✅ *(Lengkap)* |
| **Laporan Operasional & Keuangan** | Dasar *(Daftar aset, kondisi, aktivitas dasar in-app)* | **10 Laporan Lengkap** | **10 Laporan Lengkap** |
| **Export Laporan (CSV & PDF)** | ❌ | ✅ | ✅ |
| **Notifikasi In-App** | ✅ | ✅ | ✅ |
| **Notifikasi Email Operasional & Billing** | ❌ *(Hanya email auth wajib)* | ✅ | ✅ |

---

## 19. Main User Flows

### Flow 1: Onboarding & Registrasi Perusahaan Baru
1. User membuka app → Tap **Daftar** → Isi Nama, Email, Password, dan Nama Perusahaan (beserta nama Kantor Pertama, mis. *Kantor Pusat*).
2. Backend membuat User (`company_owner`), Company, Subscription (`Free Tier`, status `active`), Office pertama, 4 Kategori default, dan mengirim Email Verifikasi.
3. User memverifikasi email → Login → Masuk ke Office Dashboard.

### Flow 2: Tambah Aset & Scan QR Code
1. `Inventory Manager` / `Office Admin` tap **+ Tambah Aset** → Backend cek kuota `max_assets` → Isi field wajib, pilih foto dari kamera/galeri, isi data pembelian/penyusutan → Simpan.
2. Backend mengunggah foto ke S3/MinIO, menyimpan aset dengan `qr_payload`, mencatat log `ASSET_CREATED`, dan mengembalikan detail aset beserta QR Code.
3. User lain membuka **QR Scanner** → Arahkan kamera ke label QR → App decode `qr_payload` → Memanggil `GET /api/v1/assets/by-qr/{code}` → Jika milik perusahaan yang sama, langsung membuka **Asset Detail**.

### Flow 3: Upgrade Paket (Simulator) & Peminjaman Antarkantor
1. `Company Owner` membuka menu **Subscription** → Pilih paket **Pro** → Tap **Upgrade** → Di layar *Checkout Simulator*, pilih **Simulasikan Bayar Sukses** → Paket aktif seketika.
2. `Company Owner` menambahkan *Kantor Cabang Bali* dan *Kantor Cabang Jakarta*, lalu mengundang `Office Admin` untuk tiap kantor.
3. `Office Admin Jakarta` membuat permintaan peminjaman 2 laptop dari *Bali* → `Office Admin Bali` menerima notifikasi → Setujui (*Approve*) → Tandai siap diserahkan → `Office Admin Jakarta` konfirmasi terima → Kedua laptop kini berstatus `Borrowed` dengan `current_office_id = Jakarta` dan `home_office_id = Bali`.
4. Setelah selesai, Jakarta mengajukan pengembalian (mis. 1 laptop dulu atau keduanya) → Bali memeriksa kondisi fisik → Konfirmasi kembali → Aset kembali ke `Available` (jika `Good`) atau `Under Maintenance` (jika `Damaged`).

---

## 20. Edge Cases and Error Handling

| Skenario Edge Case | Perilaku Sistem yang Diharapkan |
|---|---|
| **Dua kantor menyetujui/meminta aset yang sama bersamaan** | Database menggunakan `SELECT ... FOR UPDATE` saat approval. Request pertama yang commit mengunci aset; request kedua mendapat HTTP `409 Conflict` dengan pesan aset sudah dialokasikan, dan request kompetitor lain otomatis `rejected`. |
| **User memindai QR Code milik perusahaan lain / QR tidak dikenal** | Backend memverifikasi `company_id` lewat RLS dan query; mengembalikan `404 Not Found` (tanpa membocorkan apakah aset itu ada di perusahaan lain). UI menampilkan pesan *"QR Code aset tidak ditemukan pada perusahaan Anda"*. |
| **Aset rusak saat sedang dipinjam** | Saat inspeksi pengembalian oleh kantor asal, item ditandai `Damaged` dengan catatan. Sistem mengembalikan `current_office_id` ke kantor asal, mengubah `condition = damaged` & `operational_status = under_maintenance`, dan mengirim notifikasi ke admin terkait. |
| **Aset hilang saat dipinjam** | Item ditandai `Lost`, `operational_status` aset berubah ke `lost`, `depreciation_stopped_at` diisi tanggal hari itu, transaksi item selesai dengan `lost_during_loan`, dan notifikasi prioritas dikirim ke `Office Admin` asal + `Company Admin`/`Owner`. |
| **Perusahaan melebihi kuota setelah Downgrade** | Data lama tetap utuh. Request `POST /offices`, `POST /assets`, `POST /invitations`, dan `POST /borrowings` ditolak dengan HTTP `403 Forbidden` (`error_code: QUOTA_EXCEEDED_SOFT_LOCK`) + prompt informasi upgrade. Pengembalian pinjaman yang sudah aktif tetap diizinkan. |
| **Pengguna mencoba mengubah role ke level lebih tinggi (Privilege Escalation)** | Backend menolak dengan HTTP `403 Forbidden` dan mencatat percobaan ke security log. |
| **Upload foto gagal atau file bukan gambar/terlalu besar** | Validasi ukuran & magic bytes sebelum upload ke S3/MinIO mengembalikan `422 Unprocessable Entity` / `413 Payload Too Large` dengan pesan jelas di form mobile. |
| **Token JWT kadaluwarsa saat user memakai aplikasi** | Axios/Fetch interceptor di mobile otomatis memanggil `POST /auth/refresh` satu kali (single-flight lock). Jika refresh token juga invalid/kadaluwarsa, sesi dibersihkan dan user diarahkan ke layar Login. |
| **Pembayaran perpanjangan gagal** | Subscription berpindah ke status `past_due` selama 7 hari (Grace Period) dengan banner peringatan di dashboard dan email/in-app alert; jika tetap gagal setelah 7 hari, otomatis turun ke `Free Tier`. |

---

## 21. Notification Requirements

### Channel Versi 1.0
1. **In-App Notification** (Free & Paid Tier): Disimpan di tabel `notifications`, mendukung status `unread`/`read`, mark all as read, dan *deep linking* ke detail peminjaman/aset/subscription terkait.
2. **Email Notification** (SMTP lokal / Mailpit di environment dev/testing):
   - *Wajib (Semua Tier)*: Verifikasi email registrasi, reset password, undangan pengguna.
   - *Operasional & Billing (Paid Tier)*: Event peminjaman, keterlambatan, aset rusak/hilang, subscription hampir kedaluwarsa, pembayaran berhasil/gagal.
3. *(Push Notification via Expo Push disiapkan secara arsitektural lewat interface `NotificationChannel`, diimplementasikan pada Fase 2).*

### Matriks Pemicu Notifikasi

| Event | Penerima | In-App | Email |
|---|---|:---:|:---:|
| Permintaan peminjaman baru | `Office Admin` kantor asal (+ `Company Admin`) | ✅ | ✅ *(Paid)* |
| Peminjaman disetujui / ditolak / kalah konflik | Pembuat request & `Office Admin` peminjam | ✅ | ✅ *(Paid)* |
| Aset siap diserahkan | `Office Admin` & `Inventory Manager` peminjam | ✅ | ✅ *(Paid)* |
| Aset diterima peminjam | `Office Admin` kantor asal | ✅ | ✅ *(Paid)* |
| Pengingat pengembalian (H-1 / H-0) | `Office Admin` & pembuat request kantor peminjam | ✅ | ✅ *(Paid)* |
| Pengembalian terlambat (`Overdue`) | Peminjam, `Office Admin` asal, `Company Admin` | ✅ | ✅ *(Paid)* |
| Aset dilaporkan rusak / hilang | `Office Admin` asal, `Company Admin`, `Company Owner` | ✅ | ✅ *(Paid)* |
| Subscription hampir kedaluwarsa (H-3) | `Company Owner` | ✅ | ✅ *(Paid)* |
| Pembayaran berhasil / gagal | `Company Owner` | ✅ | ✅ *(Paid)* |

---

## 22. Dashboard and Reporting Requirements

### A. Company Dashboard (Akses Penuh di Paid Tier; Ringkasan Dasar 1 Kantor di Free Tier)
Menampilkan metrik real-time per perusahaan:
- Total kantor aktif, total aset perusahaan, dan grafik/daftar distribusi aset per kantor.
- Ringkasan status operasional (tersedia, sedang dipinjam, dalam pemeliharaan, rusak/hilang).
- Permintaan peminjaman menunggu persetujuan & jumlah aset terlambat dikembalikan.
- Total nilai perolehan aset, total akumulasi penyusutan, dan total nilai buku saat ini.
- Ringkasan aktivitas terbaru & status paket subscription + penggunaan kuota (`offices`, `assets`, `users`).

### B. Office Dashboard (Free & Paid Tier)
Menampilkan metrik real-time per kantor (`office_id`):
- Total aset kantor (aset milik kantor vs aset yang sedang berada secara fisik di kantor).
- Jumlah aset `Available`, `Borrowed` (dipinjam keluar / dipinjam dari kantor lain), `Under Maintenance`, dan kondisi `Damaged`.
- Daftar permintaan peminjaman masuk/keluar yang butuh tindakan & permintaan pengembalian.
- Aktivitas aset terbaru di kantor tersebut.

### C. 10 Jenis Laporan & Ketentuan Export (Paid Tier: CSV & PDF)

| No | Nama Laporan | Filter Utama | Free Tier | Paid Tier (`CSV` & `PDF`) |
|---|---|---|---|---|
| 1 | Laporan Seluruh Aset | Kategori, Kondisi, Status | In-app dasar | ✅ Lengkap + Export |
| 2 | Laporan Aset per Kantor | Kantor (`home`/`current`), Kategori | Terbatas 1 kantor | ✅ Lengkap + Export |
| 3 | Laporan Kondisi Aset | `Good`, `Damaged`, `Under Repair` | In-app dasar | ✅ Lengkap + Export |
| 4 | Laporan Riwayat Peminjaman | Rentang tanggal, Kantor asal/tujuan, Status | ❌ | ✅ Lengkap + Export |
| 5 | Laporan Pengembalian Aset | Rentang tanggal, Kondisi kembali | ❌ | ✅ Lengkap + Export |
| 6 | Laporan Perpindahan Lokasi Fisik (via Pinjaman) | Rentang tanggal, Aset, Kantor | ❌ | ✅ Lengkap + Export *(Note: Transfer permanen di Fase 2)* |
| 7 | Laporan Aset Hilang atau Rusak | Status `Lost`/`Damaged`, Kantor, Tanggal | ❌ | ✅ Lengkap + Export |
| 8 | Laporan Riwayat Aktivitas (Audit Trail) | Rentang tanggal, Aset, Aktor | In-app dasar (terbatas) | ✅ Lengkap + Export |
| 9 | Laporan Penyusutan Aset | Kantor, Kategori, Tahun/Tanggal evaluasi | ❌ | ✅ Lengkap + Export |
| 10 | Laporan Nilai Buku Aset | Kantor, Kategori, Tanggal evaluasi | ❌ | ✅ Lengkap + Export |

---

## 23. Mobile Application Requirements

### Teknologi & Pola Arsitektur Mobile
- **Framework**: React Native + TypeScript + **Expo** (dengan **Expo Development Build / CNG** bila modul native dibutuhkan saat testing, kompatibel dengan workflow Expo modern).
- **Navigasi**: **Expo Router** (file-based routing dengan Route Groups: `(auth)`, `(app)/(tabs)`, `(super-admin)` untuk pemisahan alur autentikasi, tenant user, dan Super Admin secara bersih serta mendukung *deep linking*).
- **Server State & Caching**: **TanStack Query (React Query)** untuk fetch, caching, pagination (*infinite scroll*), optimistic/invalidation state, loading & error state.
- **Client State**: **Zustand** untuk session auth, informasi user/role aktif, dan tema/preferensi ringan, dikombinasikan dengan **`expo-secure-store`** untuk menyimpan Access & Refresh Token.
- **Form & Validasi**: **React Hook Form + Zod** (konsisten dengan skema validasi backend).
- **Kamera & Media**: `expo-camera` (QR Scanner), `expo-image-picker` (foto aset), `react-native-qrcode-svg` + `expo-sharing`/`expo-media-library` (tampil & simpan/share QR satuan), `expo-file-system` + `expo-sharing` (unduh & buka file export CSV/PDF).

### Peta 15 Modul Layar (+ Layar Super Admin)
1. **Authentication**: Login, Register (+ buat company & office pertama), Verify Email, Forgot/Reset Password.
2. **Company Management**: Profil perusahaan, kelola kategori aset.
3. **Office Management**: Daftar kantor, tambah/edit kantor, detail kantor.
4. **Dashboard**: Company Dashboard & Office Dashboard (switcher/tab sesuai role).
5. **Asset Management**: Daftar aset (search, filter chip, status/condition badge), tambah/edit/arsipkan aset, upload foto.
6. **Asset Detail**: Info lengkap, lokasi resmi vs fisik, kondisi & status, kartu nilai buku/penyusutan, QR Code preview & share, tab riwayat aktivitas.
7. **QR Code Scanner**: Kamera full-screen dengan overlay pemindai & penanganan izin kamera.
8. **Borrowing Management**: Daftar pinjaman masuk/keluar, buat permintaan multi-aset, persetujuan/tolak, serah terima, ajukan perpanjangan, proses pengembalian penuh/sebagian + inspeksi kondisi.
9. **Borrowing History**: Arsip transaksi peminjaman selesai/ditolak/kedaluwarsa/dibatalkan.
10. **Depreciation**: Ringkasan penyusutan perusahaan/kantor, kalkulator/rincian penyusutan per aset + disclaimer.
11. **Notifications**: Daftar notifikasi In-App, filter unread, deep link ke item terkait.
12. **Reports**: Pilihan 10 laporan, filter parameter, preview data, tombol Export CSV & PDF (dengan paywall prompt jika Free Tier).
13. **User Management**: Daftar anggota perusahaan/kantor, undang pengguna, ubah role, nonaktifkan user.
14. **Subscription Management**: Info paket & meteran kuota saat ini, perbandingan 3 paket, Billing Simulator Checkout, riwayat invoice/pembayaran.
15. **Profile & Settings**: Profil pengguna, ubah password, info akun/perusahaan, logout.
16. **Super Admin Module** *(Conditional Route jika `role === 'super_admin'`)*: Daftar perusahaan tenant, detail subscription perusahaan, ubah paket/status/limit untuk testing, konfigurasi daftar plan.

---

## 24. Backend Requirements

- **Runtime & Framework**: **Python 3.12+** + **FastAPI** (async), **Pydantic v2** (validasi DTO request/response & settings), **SQLAlchemy 2.0 (async)**, **Alembic** (migrasi DB).
- **Struktur Proyek (Monorepo + Modular Monolith)**:
  ```text
  asset-track/
  ├── apps/
  │   ├── mobile/                 # React Native (Expo + TypeScript)
  │   └── api/                    # FastAPI Modular Monolith
  │       ├── alembic/
  │       └── app/
  │           ├── main.py         # entrypoint FastAPI
  │           ├── core/           # config, security, db/rls, dependencies, storage, email
  │           └── modules/
  │               ├── auth/
  │               ├── companies/
  │               ├── offices/
  │               ├── assets/
  │               ├── depreciation/
  │               ├── borrowings/
  │               ├── subscriptions/  # plans, entitlements, billing simulator adapter
  │               ├── reports/        # csv & reportlab pdf generators
  │               ├── notifications/
  │               └── super_admin/
  └── packages/                   # Shared OpenAPI generated TS client/types
      └── api-client/
  ```
- **Background Tasks & Scheduler**:
  - Untuk email asinkron: FastAPI `BackgroundTasks` (atau **ARQ + Redis** bila ingin antrean retry yang lebih tangguh).
  - Untuk pengecekan otomatis harian (`borrowing_requests` kedaluwarsa, status `overdue`, pengingat jatuh tempo H-1/H-0, subscription `past_due` berakhir setelah 7 hari): Scheduled job harian menggunakan **APScheduler / Celery Beat / ARQ cron** (sekaligus endpoint/CLI trigger manual untuk mempermudah pengujian skenario waktu saat testing!).
- **PDF & CSV Generation**:
  - CSV menggunakan modul standar Python `csv` / `io.StringIO` (streaming response).
  - PDF menggunakan **`ReportLab`** (pure Python, ringan tanpa ketergantungan native GTK/Pango yang rentan bermasalah di Windows/container).
- **Object Storage**: Interface storage kompatibel S3 (`boto3` / `aioboto3`) terhubung ke **MinIO** pada lingkungan Docker lokal (dan siap diarahkan ke AWS S3 / Cloudflare R2 di produksi).

---

## 25. Database Requirements

### Engine & Prinsip Desain
- **Database**: **PostgreSQL 16+** dengan tipe data presisi (`UUID` v4/v7, `NUMERIC(15,2)` untuk seluruh nilai uang, `TIMESTAMPTZ` UTC untuk seluruh waktu).
- **Keamanan Role DB**: Aplikasi terhubung dengan user database non-superuser (`app_user`) agar kebijakan PostgreSQL RLS wajib dievaluasi pada setiap query.

### Skema Entitas Utama (ERD Konseptual)

```mermaid
erDiagram
    subscription_plans ||--o{ subscriptions : "defines"
    companies ||--|| subscriptions : "has"
    companies ||--o{ offices : "owns"
    companies ||--o{ users : "employs"
    offices ||--o{ users : "assigned_to"
    companies ||--o{ asset_categories : "configures"
    companies ||--o{ assets : "owns"
    offices ||--o{ assets : "home_office"
    offices ||--o{ assets : "current_office"
    asset_categories ||--o{ assets : "categorizes"
    assets ||--o{ asset_photos : "has"
    assets ||--o{ asset_activity_logs : "records"
    companies ||--o{ borrowing_requests : "scopes"
    borrowing_requests ||--|{ borrowing_items : "contains"
    assets ||--o{ borrowing_items : "referenced_in"
    subscriptions ||--o{ invoices : "generates"
    companies ||--o{ notifications : "receives"
```

### Tabel Inti & Indeks Kunci
1. `subscription_plans` (`id`, `code`, `name`, `price_monthly`, `max_offices`, `max_assets`, `max_users`, `entitlements_json`, `is_active`).
2. `companies` (`id`, `name`, `email`, `phone`, `address`, `status`, `created_at`).
3. `subscriptions` (`id`, `company_id`, `plan_id`, `status` [`active`, `past_due`, `cancelled`, `expired`], `current_period_start`, `current_period_end`, `grace_period_ends_at`, `pending_downgrade_plan_id`, `soft_locked`).
4. `invoices` (`id`, `company_id`, `subscription_id`, `amount`, `status` [`pending`, `paid`, `failed`], `payment_provider`, `payment_method_label`, `external_reference`, `paid_at`, `created_at`).
5. `offices` (`id`, `company_id`, `name`, `code`, `address`, `city`, `is_primary`, `is_active`).
6. `users` (`id`, `company_id` nullable for `super_admin`, `office_id` nullable for company-level, `name`, `email` unique, `password_hash`, `role`, `is_email_verified`, `is_active`).
7. `refresh_tokens` & `user_invitations` (`token_hash`, `expires_at`, `revoked_at`).
8. `asset_categories` (`id`, `company_id`, `name`, `description`).
9. `assets` (`id`, `company_id`, `home_office_id`, `current_office_id`, `category_id`, `asset_code`, `qr_payload`, `asset_name`, `brand`, `model`, `serial_number`, `condition`, `operational_status`, `is_depreciable`, `purchase_date`, `purchase_price`, `residual_value`, `useful_life_months`, `depreciation_start_date`, `depreciation_stopped_at`, `warranty_expiration`, `description`, `archived_at`).
10. `asset_photos`, `asset_activity_logs`, `borrowing_requests`, `borrowing_items`, `notifications`.

**Index Wajib**:
- Unique index per company: `UNIQUE(company_id, asset_code)` pada `assets` (where `archived_at IS NULL`), serta `UNIQUE(qr_payload)`.
- Composite indexes: `(company_id, home_office_id)`, `(company_id, current_office_id)`, `(company_id, operational_status)`, `(company_id, condition)`, `(company_id, source_office_id, status)`, `(company_id, target_office_id, status)`, `(user_id, is_read, created_at)`.

---

## 26. API Requirements

- **Gaya API**: RESTful JSON API dengan prefix `/api/v1/...`, dokumentasi otomatis Swagger UI (`/docs`) & OpenAPI schema (`/openapi.json`).
- **Format Respons Standar**: Konsisten dengan struktur envelope atau schema Pydantic terprediksi serta struktur error standar:
  ```json
  {
    "error": {
      "code": "QUOTA_EXCEEDED_SOFT_LOCK",
      "message": "Batas maksimal kantor untuk paket Free telah tercapai.",
      "details": { "limit": 1, "current": 1, "upgrade_required": true }
    }
  }
  ```
- **Kelompok Endpoint Utama**:
  - `/api/v1/auth/*`: register, login, refresh, logout, verify-email, forgot-password, reset-password, me.
  - `/api/v1/company/*`: profil perusahaan, kategori aset, dashboard perusahaan.
  - `/api/v1/offices/*`: CRUD kantor, dashboard kantor.
  - `/api/v1/users/*` & `/api/v1/invitations/*`: kelola anggota, kirim/terima undangan, ubah role.
  - `/api/v1/assets/*`: CRUD aset, upload/hapus foto, detail penyusutan, activity logs, lookup QR (`by-qr/{payload}`).
  - `/api/v1/borrowings/*`: create request, list (incoming/outgoing), detail, approve, reject, cancel, mark-ready, confirm-receive, request-extension, approve-extension, request-return (partial/full), confirm-return (with per-item condition).
  - `/api/v1/subscriptions/*`: list plans, current subscription & quota usage, initiate-checkout, simulate-payment-callback, downgrade, cancel, invoices.
  - `/api/v1/reports/*`: query 10 jenis laporan + `?format=csv|pdf`.
  - `/api/v1/notifications/*`: list, unread-count, mark-read, mark-all-read.
  - `/api/v1/super-admin/*`: list companies, update company status, adjust subscription/plan overrides, manage plans.

---

## 27. Security Requirements

1. **Multi-Tenant Isolation (Zero Cross-Tenant Access)**: Ditegakkan melalui middleware auth + PostgreSQL RLS + uji integrasi otomatis lintas tenant.
2. **RBAC & Anti-Privilege Escalation**: Validasi role dilakukan di backend pada setiap endpoint; frontend hanya menyembunyikan menu sebagai UX, bukan pengaman utama.
3. **Proteksi OWASP Top 10**:
   - *Broken Access Control*: Verifikasi kepemilikan `company_id` dan `office_id` pada setiap resource ID.
   - *Injection*: Query parametris SQLAlchemy ORM (tanpa raw string SQL concatenation).
   - *Broken Authentication*: Rate limiting pada endpoint login, forgot password, dan verify email; hash refresh token; rotasi token.
   - *Security Misconfiguration*: Nonaktifkan debug traceback pada mode produksi; CORS dikonfigurasi ketat; kredensial via environment variables.
   - *Insecure File Upload*: Validasi ekstensi, ukuran, dan magic bytes gambar; nonaktifkan eksekusi script di bucket storage; beri URL presigned/terkontrol.
4. **Audit Logging**: Setiap aksi sensitif (perubahan role, penghapusan/arsip aset, persetujuan pinjaman, perubahan nilai perolehan, simulasi billing) tercatat dengan `actor_user_id` dan `timestamp`.

---

## 28. Acceptance Criteria

| ID | Skenario Uji | Kriteria Lulus (Pass Criteria) |
|---|---|---|
| **AC-01** | **Isolasi Tenant & RLS** | User Company A tidak dapat membaca, mengubah, atau memindai QR aset milik Company B melalui API langsung meskipun mengetahui UUID aset B (mengembalikan `403`/`404`). |
| **AC-02** | **Validasi Kondisi vs Status** | Sistem menolak pembuatan atau peminjaman aset yang berstatus kondisi `Damaged` atau `Under Repair` dengan HTTP `422` / pesan validasi spesifik. |
| **AC-03** | **Konflik Peminjaman Bersamaan** | Dua kantor (Jakarta & Surabaya) mengajukan peminjaman untuk Laptop X dari Bali. Saat Bali menyetujui request Jakarta, Laptop X terkunci untuk Jakarta dan request Surabaya otomatis ditolak dengan notifikasi konflik. |
| **AC-04** | **Peminjaman Multi-Asset & Partial Return** | Request berisi 2 aset disetujui dan diterima peminjam (`current_office_id` berubah, `home_office_id` tetap). Peminjam mengembalikan 1 aset terlebih dahulu (`Good` → kembali `Available`) sementara item ke-2 masih `Borrowed` (header menjadi `partially_returned`), lalu item ke-2 dikembalikan dengan kondisi `Damaged` (aset menjadi `Under Maintenance`). |
| **AC-05** | **Perhitungan Penyusutan Dinamis** | Aset harga Rp15.000.000, residu Rp1.000.000, umur 60 bulan menghitung akumulasi penyusutan & nilai buku pro-rata harian akurat, berhenti saat diubah ke `Retired`/`Lost`, dan tidak pernah kurang dari Rp1.000.000. |
| **AC-06** | **Subscription Quota & Upgrade** | Perusahaan `Free Tier` berhasil membuat 1 kantor dan ditolak saat mencoba membuat kantor ke-2. Setelah upgrade via Billing Simulator ke `Pro`, perusahaan langsung berhasil membuat kantor ke-2 dan mengajukan peminjaman antarkantor. |
| **AC-07** | **Downgrade Soft Lock & Gagal Bayar** | Perusahaan dengan 2 kantor & 30 aset yang downgrade ke `Free Tier` tidak kehilangan data, diblokir saat membuat aset/kantor/pinjaman baru, namun tetap bisa menyelesaikan pengembalian pinjaman yang masih aktif. Simulasi gagal bayar perpanjangan memicu status `past_due` (7 hari) sebelum turun ke `Free`. |
| **AC-08** | **RBAC & Anti-Escalation** | `Inventory Manager` ditolak (`403`) saat mencoba menyetujui peminjaman atau mengundang user; `Office Admin` ditolak saat mencoba mengakses/mengubah aset milik kantor lain di luar peminjaman atau menetapkan role `Company Admin`. |
| **AC-09** | **Laporan & Export** | Akun `Paid Tier` berhasil melihat 10 laporan dengan filter dan mengunduh file `.csv` dan `.pdf` yang terbaca valid; akun `Free Tier` mendapat batasan entitlement saat mencoba ekspor. |

---

## 29. MVP Scope

Seluruh cakupan **Versi 1.0** yang wajib selesai hingga tahap pengujian akhir:
1. Autentikasi lengkap (Register Company+Owner, Login JWT/Refresh, Verify Email & Reset Password via SMTP/Mailpit, Undangan User).
2. Multi-Tenant Shared Schema + `company_id` + PostgreSQL RLS + 5 Role RBAC (`Super Admin`, `Company Owner`, `Company Admin`, `Office Admin`, `Inventory Manager`).
3. Manajemen Perusahaan, Manajemen Kantor, dan Manajemen Kategori Aset dinamis + default seeder.
4. Manajemen Aset Tetap lengkap (atribut wajib/opsional, foto ke MinIO/S3, QR Code generator & scanner kamera, search/filter/pagination, activity log).
5. Pemisahan Kondisi Fisik & Status Operasional dengan state machine validasi ketat.
6. Perhitungan Penyusutan *Straight-Line* pro-rata harian dinamis + audit trail perubahan nilai + disclaimer.
7. Peminjaman Aset Antarkantor (Paid Tier) mendukung *multi-asset*, persetujuan + anti-konflik, serah terima, perpanjangan, pengembalian sebagian, dan inspeksi rusak/hilang.
8. Subscription 3 Tier (`Free`, `Pro`, `Enterprise`) berbasis Feature Entitlement + Internal Billing Simulator (Adapter Pattern) + Soft Lock & Grace Period 7 hari.
9. Dashboard (Company & Office), 10 Laporan lengkap + Export CSV & PDF (Paid Tier), Notifikasi In-App + Email lokal.
10. Layar khusus **Super Admin** di dalam aplikasi mobile yang sama.

---

## 30. Future Features

Fitur yang sengaja dipisahkan ke **Fase 2+** pasca-MVP:
1. **Asset Transfer** (perpindahan kepemilikan permanen `home_office_id` antarkantor).
2. **Integrasi Payment Gateway Live** (`MidtransAdapter` / `XenditAdapter` + Web Billing Portal) & In-App Purchase jika rilis komersial di Play Store/App Store.
3. **Expo Push Notification** (pengujian pada perangkat fisik / EAS Build).
4. **Metode Penyusutan Tambahan** (*Declining Balance* / Saldo Menurun) & *Monthly Closing Snapshot Ledger*.
5. **Custom Asset Condition** & *Custom Dynamic Fields* per perusahaan.
6. **Cetak Stiker QR Code Massal (Layout PDF Label)** & **Bulk Import Aset (CSV/Excel)**.
7. **Preventive Maintenance Scheduling** (jadwal perawatan berkala & riwayat biaya servis).
8. **Offline-First Mode** dengan antrean sinkronisasi lokal.

---

## 31. Development Roadmap

Disusun secara bertahap dan logis menuju tahap pengujian tugas akhir:

| Fase | Fokus Pekerjaan | Deliverable Utama |
|---|---|---|
| **Fase 1: Fondasi & Infrastruktur** | Setup Monorepo (`apps/api`, `apps/mobile`), Docker Compose (PostgreSQL, MinIO, Mailpit, Redis), Alembic, mekanisme PostgreSQL RLS, Auth JWT + Email Verifikasi/Reset. | API Auth & Multi-Tenant Skeleton berjalan + lulus uji isolasi tenant awal. |
| **Fase 2: Core Organisasi & Asset Management** | Modul Company, Offices, Categories, Users/Invitations + RBAC Guard, Asset CRUD + Upload Foto S3/MinIO, QR Payload + QR Scanner, Kondisi & Status State Machine, Activity Log. | Pengelolaan aset end-to-end berjalan di mobile & API. |
| **Fase 3: Penyusutan & Peminjaman Antarkantor** | Service Penyusutan Straight-Line dinamis, Borrowing Request Multi-Asset + Row Locking anti-konflik, Serah Terima, Perpanjangan, Partial Return & Inspeksi Kondisi, Job Kedaluwarsa/Overdue. | Seluruh alur transaksi peminjaman & penyusutan teruji. |
| **Fase 4: Subscription, Billing, Reporting & Super Admin** | Entitlement Guard, 3 Tier Plans, Billing Simulator Adapter + Soft Lock/Grace Period, Office & Company Dashboard, 10 Laporan + Export CSV/PDF, In-App & Email Notification, Layar Super Admin. | Aplikasi feature-complete Versi 1.0. |
| **Fase 5: Pengujian Terpadu & Polishing** | Unit test & integration test FastAPI (pytest), uji E2E skenario AC-01 s.d. AC-09 di mobile emulator/device, validasi OpenAPI type-safety, perbaikan UI/UX loading/empty/error states. | Aplikasi siap demo & evaluasi Tugas Akhir. |

---

## 32. Risks and Technical Considerations

| Risiko / Tantangan | Dampak | Mitigasi Teknis |
|---|---|---|
| **RLS Terlewati oleh Superuser DB** | Kebocoran data lintas tenant tidak terdeteksi selama dev. | Pastikan string koneksi aplikasi menggunakan user PostgreSQL non-superuser tanpa hak `BYPASSRLS` sejak hari pertama. |
| **Konteks RLS Bocor pada Connection Pool** | Request user A membaca data tenant B jika koneksi pool masih menyimpan sesi lama. | Gunakan `SET LOCAL` di dalam blok transaksi eksplisit pada dependency DB per request dan reset saat transaksi selesai. |
| **Race Condition Approval Peminjaman** | Satu aset disetujui untuk dua peminjam secara bersamaan. | Gunakan `SELECT ... FOR UPDATE` pada baris `assets` saat memproses endpoint `approve`. |
| **Presisi Pembulatan Mata Uang** | Selisih Rp1 pada penyusutan atau total nilai buku. | Gunakan `Decimal` Python dan `NUMERIC(15,2)` PostgreSQL dengan aturan pembulatan konsisten (`ROUND_HALF_UP`). |
| **Ketergantungan Library PDF di Windows/Linux** | Error build container atau font missing saat generate PDF laporan. | Pilih **`ReportLab`** (pure Python) dibanding WeasyPrint yang bergantung pada binary GTK/Pango eksternal. |
| **Pengujian Job Terjadwal Saat Demo** | Sulit menunggu 7 hari atau H-1 untuk mendemokan `expired`, `overdue`, dan `past_due`. | Sediakan endpoint/CLI/opsi Super Admin khusus lingkungan dev/testing untuk memicu evaluasi job scheduler atau mempercepat simulasi tanggal jatuh tempo. |

---

## 33. Confirmed Decisions

Seluruh keputusan berikut telah dikonfirmasi bersama selama Tahap 1–3:

1. **Target & Billing**: Tugas kuliah hingga tahap testing → memakai **Internal Billing Simulator** dengan arsitektur *Payment Adapter Pattern* (siap di-swap ke Midtrans/Xendit).
2. **Keanggotaan User**: **Strict Single-Company** (`1 user = 1 company`, kecuali `Super Admin` platform dengan `company_id = NULL`).
3. **Penugasan Kantor Staff**: **1 User = 1 Kantor** untuk `Office Admin` dan `Inventory Manager`; sedangkan `Company Owner` & `Company Admin` akses seluruh kantor.
4. **Batas Kewenangan Kantor**: `Office Admin` mengelola kantor, user kantor (`Inventory Manager`), dan approval peminjaman keluar; `Inventory Manager` mengelola operasional aset dan serah-terima/pengembalian tanpa hak approval peminjaman atau kelola user/kantor.
5. **Struktur Peminjaman**: Mendukung **Multi-Asset Request** (`borrowing_requests` + `borrowing_items`) dan **Partial Return**; **Asset Transfer (permanen)** ditunda ke Fase 2, sementara `home_office_id` & `current_office_id` tetap dipisah sejak awal.
6. **Free Tier Positioning**: Free Tier fokus pada pengelolaan 1 kantor; Peminjaman Antarkantor menjadi pendorong upgrade ke Paid Tier.
7. **Paket Subscription**: **3 Tier** (`Free`, `Pro`, `Enterprise`) berbasis *Feature Entitlement*.
8. **Downgrade & Pembayaran Gagal**: **Soft Lock** (tanpa hapus data, pengembalian pinjaman aktif tetap jalan) dan **Grace Period 7 hari** (`past_due`).
9. **Kondisi & Status Aset**: Kategori kondisi baku (*fixed*: `Good`, `Damaged`, `Under Repair`), aset `Damaged` tidak boleh `Available` atau dipinjam.
10. **Konflik & Override Peminjaman**: Aset dikunci saat **Approved**; `Company Admin`/`Owner` dapat melakukan override persetujuan.
11. **Penyusutan**: Dihitung **dinamis (*on-the-fly*)** metode *Straight-Line* **pro-rata harian** mulai `depreciation_start_date`, dengan audit trail perubahan parameter & berhenti saat `Retired`/`Lost`.
12. **Super Admin & Konektivitas Mobile**: Layar **Super Admin** berada di aplikasi mobile yang sama; aplikasi dirancang **online-first** dengan caching bacaan dasar.
13. **Notifikasi & Reporting**: Versi 1.0 menggunakan **In-App + Email lokal (SMTP/Mailpit)** (Push Notification ditunda ke Fase 2); Paid Tier mendukung **10 laporan + Export CSV & PDF**.
14. **Kategori & QR Code**: Kategori aset **dinamis per perusahaan** (+ 4 kategori default saat registrasi); QR Code ditampilkan & disimpan satuan (cetak stiker massal ditunda ke Fase 2).

---

## 34. Open Questions

Tidak ada pertanyaan bisnis utama yang menggantung untuk memulai implementasi Versi 1.0. Beberapa detail implementasi teknis minor yang dapat diputuskan saat mulai coding (Fase 1):
1. Penentuan nama paket/domain email pengirim simulasi dan konfigurasi batas maksimal foto per aset (rekomendasi awal: maksimal **5 foto** per aset, masing-masing maks. **5 MB**).
2. Penentuan konvensi format auto-generate `asset_code` default per perusahaan (rekomendasi awal: `AST-{KODE_KANTOR}-{URUTAN_4_DIGIT}`, misalnya `AST-JKT-0001`, tetap dapat diubah manual selama unik dalam perusahaan).
