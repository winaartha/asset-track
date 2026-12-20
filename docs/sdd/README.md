# Software Design Document (SDD) — AssetTrack (OpenSpec Modular Architecture)

Dokumen ini menjadi peta induk **Software Design Document (SDD)** yang memecah spesifikasi lengkap [prd.md](../../prd.md) ke dalam **9 modul OpenSpec** di bawah direktori `openspec/changes/`, mencakup **17 capability terpisah** yang sudah **diurutkan berdasarkan urutan pengerjaan teknis (Topological Build Order)** tanpa ketergantungan mundur.

---

## 1. Urutan Pengerjaan Modul OpenSpec (`01` → `09`)

| Urutan | Modul OpenSpec (`openspec/changes/...`) | Capabilities (`specs/<cap>/spec.md`) | Dokumen Desain & Task |
|---|---|---|---|
| **01** | [01-platform-foundation](../../openspec/changes/archive/2026-12-05-01-platform-foundation/proposal.md) *(archived)* | [`multi-tenant-rls`](../../openspec/specs/multi-tenant-rls/spec.md), [`monorepo-infrastructure`](../../openspec/specs/monorepo-infrastructure/spec.md) | [design.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/tasks.md) |
| **02** | [02-auth-and-rbac](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/proposal.md) *(archived)* | [`user-authentication`](../../openspec/specs/user-authentication/spec.md), [`rbac-and-invitations`](../../openspec/specs/rbac-and-invitations/spec.md) | [design.md](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/tasks.md) |
| **03** | [03-notifications-center](../../openspec/changes/archive/2026-12-16-03-notifications-center/proposal.md) *(archived)* | [`notifications-center`](../../openspec/specs/notifications-center/spec.md) | [design.md](../../openspec/changes/archive/2026-12-16-03-notifications-center/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-16-03-notifications-center/tasks.md) |
| **04** | [04-subscription-billing-and-super-admin](../../openspec/changes/archive/2026-12-20-04-subscription-billing-and-super-admin/proposal.md) *(archived)* | [`subscription-entitlements`](../../openspec/specs/subscription-entitlements/spec.md), [`billing-simulator`](../../openspec/specs/billing-simulator/spec.md), [`super-admin-console`](../../openspec/specs/super-admin-console/spec.md) | [design.md](../../openspec/changes/archive/2026-12-20-04-subscription-billing-and-super-admin/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-20-04-subscription-billing-and-super-admin/tasks.md) |
| **05** | [05-organization-and-offices](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/proposal.md) *(archived)* | [`company-and-categories`](../../openspec/specs/company-and-categories/spec.md), [`office-management`](../../openspec/specs/office-management/spec.md) | [design.md](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/tasks.md) |
| **06** | [06-asset-management-and-qr](../../openspec/changes/archive/2026-12-20-06-asset-management-and-qr/proposal.md) *(archived)* | [`asset-registry`](../../openspec/specs/asset-registry/spec.md), [`asset-condition-status`](../../openspec/specs/asset-condition-status/spec.md), [`qr-code-tracking`](../../openspec/specs/qr-code-tracking/spec.md) | [design.md](../../openspec/changes/archive/2026-12-20-06-asset-management-and-qr/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-20-06-asset-management-and-qr/tasks.md) |
| **07** | [07-asset-depreciation](../../openspec/changes/archive/2026-12-20-07-asset-depreciation/proposal.md) *(archived)* | [`straight-line-depreciation`](../../openspec/specs/straight-line-depreciation/spec.md) | [design.md](../../openspec/changes/archive/2026-12-20-07-asset-depreciation/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-20-07-asset-depreciation/tasks.md) |
| **08** | [08-inter-office-borrowing](../../openspec/changes/08-inter-office-borrowing/proposal.md) | `inter-office-borrowing` | [design.md](../../openspec/changes/08-inter-office-borrowing/design.md) · [tasks.md](../../openspec/changes/08-inter-office-borrowing/tasks.md) |
| **09** | [09-dashboards-and-reports](../../openspec/changes/09-dashboards-and-reports/proposal.md) | `dashboards`, `reports-and-export` | [design.md](../../openspec/changes/09-dashboards-and-reports/design.md) · [tasks.md](../../openspec/changes/09-dashboards-and-reports/tasks.md) |

---

## 2. Diagram Ketergantungan Antarmodul (Strict DAG: Hanya Mengalir ke Bawah)

```mermaid
flowchart TD
    M01["01-platform-foundation\n(Monorepo, Docker, FastAPI, RLS, Expo Base)"]
    M02["02-auth-and-rbac\n(JWT Auth, Bootstrap Schema & Plans Seeder, RBAC, Invitations)"]
    M03["03-notifications-center\n(In-App + Email Dispatcher)"]
    M04["04-subscription-billing-and-super-admin\n(EntitlementGuard, Billing Simulator, Soft Lock, Super Admin)"]
    M05["05-organization-and-offices\n(Company Profile, Categories, Offices CRUD)"]
    M06["06-asset-management-and-qr\n(Assets, Photos, Condition/Status, QR Scanner)"]
    M07["07-asset-depreciation\n(Straight-Line Dynamic Pro-Rata)"]
    M08["08-inter-office-borrowing\n(Multi-Asset Borrowing & Partial Return)"]
    M09["09-dashboards-and-reports\n(Dashboards & 10 Reports CSV/PDF)"]

    M01 --> M02
    M02 --> M03
    M02 --> M04
    M03 --> M04
    M04 --> M05
    M04 --> M06
    M05 --> M06
    M06 --> M07
    M03 --> M08
    M04 --> M08
    M05 --> M08
    M06 --> M08
    M07 --> M08
    M04 --> M09
    M05 --> M09
    M06 --> M09
    M07 --> M09
    M08 --> M09
```

---

## 3. Rencana Eksekusi Paralel Sisa Modul (`03`–`09`) dengan Schema-First

Wave 1 (`03`, `04` Part A, `05`) diselesaikan oleh 3 developer dan telah di-merge ke `main`. Mulai **Wave 2 dan Wave 3**, tim bertambah menjadi **4 developer (Dev 1–Dev 4)** dan menggunakan pola **Phase 0 (*Schema-First Freeze*)** sebelum masing-masing Wave dimulai.

### 3.1 Pembagian Wave & Track (4 Developer + Phase 0)

| Wave | Dev 1 | Dev 2 | Dev 3 | Dev 4 |
|---|---|---|---|---|
| **Wave 1 (Selesai · 3 Dev)** | **`03-notifications-center`** *(archived)* | **`04` Part A** (Migrasi `0006`, `EntitlementGuard`, Billing API, job `past_due`) | **`05-organization-and-offices`** *(archived)* | — |
| **Wave 2 · Phase 0 (Schema-First)** | *Shared Freeze*: Migrasi `0007` (`assets`, `asset_photos`, `asset_activity_logs` + RLS), ORM models, Pydantic schemas + typed router skeletons (`04` Part B `/super-admin/*`, `06` `/assets/*` & `/assets/by-qr/*`, `07` `/depreciation/summary`), `packages/api-client` codegen, `python-dateutil`, paket kamera/galeri/QR Expo, & tokens | | | |
| **Wave 2 (Paralel 4 Dev)** | **`06` Part A1 — Backend Core** (`ConditionStatusValidator`, CRUD `/assets`, upload/hapus foto S3/MinIO, `asset_activity_logs`, test `AC-02`/kuota/upload) | **`04` Part B** (`/super-admin/*`, wiring `NotificationDispatcher` `03` ke event billing `04`, Mobile Subscription & `(super-admin)`, test `AC-06`/`AC-07`) | **`07-asset-depreciation`** (Fullstack: `DepreciationCalculatorService`, `/depreciation/summary`, integrasi `GET /assets/{id}`, hook `depreciation_stopped_at`, Mobile Cards/Overview, test `AC-05`) + **`06` Part B** (`GET /assets/by-qr/{payload}`, `scan.tsx`, test `AC-01`) | **`06` Part A2 — Mobile Core** (Asset List + filter/infinite scroll, Add/Edit Form + upload foto, Asset Detail + QR preview/share + activity log + `ConfirmDialog`, test validasi Zod) |
| **Wave 3 · Phase 0 (Schema-First)** | *Shared Freeze*: Migrasi `0008` (`borrowing_requests`, `borrowing_items`, `borrowing_extensions` + RLS), ORM models, Pydantic schemas + typed router skeletons (`08` `/borrowings/*`, `09` `/dashboard/*` & `/reports/*`), `packages/api-client` codegen, & token 9 status peminjaman | | | |
| **Wave 3 (Paralel 4 Dev)** | **`08` Part A — Borrowing Backend** (`EntitlementGuard`, create/list/approve `SELECT ... FOR UPDATE ORDER BY asset_id`, reject/cancel/mark-ready/confirm-receive, extension/partial return, job `expired`/`overdue`, test `AC-03`/`AC-04`/`AC-08`) | **`09` Part A — Reports Backend** (`ReportQueryService` 10 laporan — Phase 1: 7 non-borrowing; Phase 2: 3 borrowing setelah `08` merge — presenter CSV & `ReportLab` PDF, test `AC-09`) | **`08` Part B — Borrowing Mobile** (Tab Pinjam + badge status, Create Borrowing Request, Borrowing Detail + QR receive + Partial Return & Inspection modal) | **`09` Part B — Dashboards & Reports UI** (`GET /dashboard/office` & `/dashboard/company`, Mobile Home Dashboard + Reports screen + export share CSV/PDF) |

```mermaid
flowchart LR
    subgraph W1["Wave 1 (Selesai · 3 Dev)"]
        W1D1["Dev 1: 03-notifications"]
        W1D2["Dev 2: 04 Part A"]
        W1D3["Dev 3: 05-organization"]
    end
    P2["Wave 2 Phase 0\nSchema-First Freeze\n(0007 + DTO + api-client)"]
    subgraph W2["Wave 2 (Paralel 4 Dev)"]
        W2D1["Dev 1: 06 Backend Core"]
        W2D2["Dev 2: 04 Part B"]
        W2D3["Dev 3: 07 + 06 QR"]
        W2D4["Dev 4: 06 Mobile Core"]
    end
    P3["Wave 3 Phase 0\nSchema-First Freeze\n(0008 + DTO + api-client)"]
    subgraph W3["Wave 3 (Paralel 4 Dev)"]
        W3D1["Dev 1: 08 Backend"]
        W3D2["Dev 2: 09 Reports API"]
        W3D3["Dev 3: 08 Mobile"]
        W3D4["Dev 4: 09 Dashboard + UI"]
    end

    W1 --> P2 --> W2 --> P3 --> W3
```

### 3.2 Kontrak Bersama & Aturan Anti-Konflik (Schema-First)

1. **Phase 0 (*Schema-First Freeze*) Sebelum Setiap Wave**:
   - Seluruh perubahan skema database (`alembic/versions/` + `apps/api/app/db/models.py`), kontrak OpenAPI (`schemas.py` + skeleton router di `apps/api/app/modules/router.py`), hasil codegen (`packages/api-client`), shared dependencies, dan token tema baru di-freeze dalam 1 PR/commit fondasi ke `main` sebelum 4 branch developer dibuat.
2. **Nol Konflik Migrasi Alembic (`1 head`)**:
   - Selama branch paralel Wave 2 (setelah `0007`) dan Wave 3 (setelah `0008`) berjalan, developer tidak membuat file migrasi baru. Jika perubahan kolom darurat dibutuhkan, revisi dilakukan terpisah lewat `main` lalu seluruh branch melakukan rebase.
3. **Nol Konflik `schema.d.ts` & Mobile Unblocked Hari ke-1**:
   - Karena `packages/api-client` sudah ter-generate di Phase 0, developer mobile (`Dev 4` di Wave 2; `Dev 3` & `Dev 4` di Wave 3) langsung memakai method & tipe TypeScript final tanpa menunggu backend selesai dan tanpa bentrok `schema.d.ts`.
4. **Kontrak Kolom Finansial `Asset` (Wave 2)**:
   - Kolom `purchase_price`, `purchase_date`, `useful_life_months`, `residual_value`, `is_depreciable`, `depreciation_start_date`, `depreciation_stopped_at`, `condition`, dan `operational_status` diunci di migrasi `0007` sehingga `Dev 1` (`06` Backend) dan `Dev 3` (`07`) bekerja di atas ORM yang sama.
5. **Revisi Kontrak Darurat**:
   - Jika salah satu PR backend memang harus mengubah DTO, wajib rebase ke `main` terbaru dan menjalankan ulang `npm run generate:api-client` serta `npm run generate:api-client -- --check` sebelum merge.

---

## 4. Matriks Keterlacakan PRD ke OpenSpec (Traceability Matrix)

| Bagian / Requirement di `prd.md` | Modul OpenSpec Terkait | Acceptance Criteria (`prd.md`) |
|---|---|---|
| Bagian 10 (Multi-Tenant RLS), Bagian 23–26 (Stack & Core API) | `01-platform-foundation` | `AC-01` |
| FR-01 s.d. FR-06, Bagian 11 (RBAC), Bagian 27 (Security) | `02-auth-and-rbac` | `AC-08` |
| FR-28, Bagian 21 (In-App & Email Notifications) | `03-notifications-center` | — |
| FR-22 s.d. FR-25, Bagian 17–18 (Subscription, Billing Simulator, Super Admin) | `04-subscription-billing-and-super-admin` | `AC-06`, `AC-07` |
| FR-07 s.d. FR-09 (Company, Categories, Offices) | `05-organization-and-offices` | `AC-06` |
| FR-10 s.d. FR-14, Bagian 12–13 (Assets, Condition vs Status, QR) | `06-asset-management-and-qr` | `AC-01`, `AC-02` |
| FR-15 s.d. FR-17, Bagian 14 (Straight-Line Depreciation) | `07-asset-depreciation` | `AC-05` |
| FR-18 s.d. FR-21, Bagian 15 (Inter-Office Borrowing) | `08-inter-office-borrowing` | `AC-03`, `AC-04`, `AC-08` |
| FR-26 s.d. FR-27, Bagian 22 (Dashboards & 10 Reports CSV/PDF) | `09-dashboards-and-reports` | `AC-09` |
| Bagian 16 & 30 (Asset Transfer & Post-MVP Features) | Ditunda ke Fase 2 (di luar baseline Versi 1.0) | — |

---

## 5. Cara Menggunakan & Memvalidasi OpenSpec di Proyek Ini

- **Melihat daftar modul aktif**: `openspec list`
- **Memvalidasi seluruh spesifikasi secara ketat**: `openspec validate --all --strict --no-interactive`
- **Melihat status artefak per modul**: `openspec status --change 01-platform-foundation`
- **Mengarsipkan modul ke `openspec/specs/` setelah selesai diimplementasikan & diuji**: `openspec archive 01-platform-foundation`
