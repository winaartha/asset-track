# Software Design Document (SDD) — AssetTrack (OpenSpec Modular Architecture)

Dokumen ini menjadi peta induk **Software Design Document (SDD)** yang memecah spesifikasi lengkap [prd.md](../../prd.md) ke dalam **9 modul OpenSpec** di bawah direktori `openspec/changes/`, mencakup **17 capability terpisah** yang sudah **diurutkan berdasarkan urutan pengerjaan teknis (Topological Build Order)** tanpa ketergantungan mundur.

---

## 1. Urutan Pengerjaan Modul OpenSpec (`01` → `09`)

| Urutan | Modul OpenSpec (`openspec/changes/...`) | Capabilities (`specs/<cap>/spec.md`) | Dokumen Desain & Task |
|---|---|---|---|
| **01** | [01-platform-foundation](../../openspec/changes/archive/2026-12-05-01-platform-foundation/proposal.md) *(archived)* | [`multi-tenant-rls`](../../openspec/specs/multi-tenant-rls/spec.md), [`monorepo-infrastructure`](../../openspec/specs/monorepo-infrastructure/spec.md) | [design.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/tasks.md) |
| **02** | [02-auth-and-rbac](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/proposal.md) *(archived)* | [`user-authentication`](../../openspec/specs/user-authentication/spec.md), [`rbac-and-invitations`](../../openspec/specs/rbac-and-invitations/spec.md) | [design.md](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-14-02-auth-and-rbac/tasks.md) |
| **03** | [03-notifications-center](../../openspec/changes/archive/2026-12-16-03-notifications-center/proposal.md) *(archived)* | [`notifications-center`](../../openspec/specs/notifications-center/spec.md) | [design.md](../../openspec/changes/archive/2026-12-16-03-notifications-center/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-16-03-notifications-center/tasks.md) |
| **04** | [04-subscription-billing-and-super-admin](../../openspec/changes/04-subscription-billing-and-super-admin/proposal.md) | `subscription-entitlements`, `billing-simulator`, `super-admin-console` | [design.md](../../openspec/changes/04-subscription-billing-and-super-admin/design.md) · [tasks.md](../../openspec/changes/04-subscription-billing-and-super-admin/tasks.md) |
| **05** | [05-organization-and-offices](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/proposal.md) *(archived)* | [`company-and-categories`](../../openspec/specs/company-and-categories/spec.md), [`office-management`](../../openspec/specs/office-management/spec.md) | [design.md](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-16-05-organization-and-offices/tasks.md) |
| **06** | [06-asset-management-and-qr](../../openspec/changes/06-asset-management-and-qr/proposal.md) | `asset-registry`, `asset-condition-status`, `qr-code-tracking` | [design.md](../../openspec/changes/06-asset-management-and-qr/design.md) · [tasks.md](../../openspec/changes/06-asset-management-and-qr/tasks.md) |
| **07** | [07-asset-depreciation](../../openspec/changes/07-asset-depreciation/proposal.md) | `straight-line-depreciation` | [design.md](../../openspec/changes/07-asset-depreciation/design.md) · [tasks.md](../../openspec/changes/07-asset-depreciation/tasks.md) |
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

## 3. Rencana Eksekusi Paralel Sisa Modul (`03`–`09`) untuk 3 Developer

Karena tabel `companies`, `offices`, `asset_categories`, `subscriptions`, dan `subscription_plans` sudah tersedia sejak `02-auth-and-rbac`, sisa modul `03`–`09` ditata ulang menjadi **3 Wave × 3 Jalur (Dev 1, Dev 2, Dev 3)** tanpa mengubah struktur folder OpenSpec ataupun matriks keterlacakan PRD.

### 3.1 Pembagian Wave & Track

| Wave | Dev 1 | Dev 2 | Dev 3 |
|---|---|---|---|
| **Wave 1** | **`03-notifications-center`** (Fullstack: migrasi `notifications`, `NotificationDispatcher`, API, Mobile) | **`04-subscription-billing-and-super-admin` — Part A** (Migrasi `invoices` + kolom billing `subscriptions`, `EntitlementService`/`EntitlementGuard`, `PaymentProviderAdapter`, `/subscriptions/*`, job `past_due`) | **`05-organization-and-offices`** (Fullstack: `GET/PATCH /company`, CRUD `/company/categories`, CRUD `/offices`, Mobile Company & Offices) |
| **Wave 2** | **`06-asset-management-and-qr` — Part A** (Migrasi `assets`, `asset_photos`, `asset_activity_logs`, `ConditionStatusValidator`, CRUD `/assets`, upload MinIO, Mobile List/Form/Detail) | **`04-subscription-billing-and-super-admin` — Part B** (`/super-admin/*`, Mobile Subscription & `(super-admin)` console, wiring notifikasi `03` ke event billing `04`) | **`07-asset-depreciation`** (Fullstack: `DepreciationCalculatorService`, `/depreciation/summary`, unit test `AC-05`, Mobile Cards/Overview) + **`06` — Part B** (`GET /assets/by-qr/{payload}`, `scan.tsx` QR FAB, test `AC-01`) |
| **Wave 3** | **`08-inter-office-borrowing` — Part A** (Backend: migrasi `borrowing_*`, `approve` row-lock `ORDER BY asset_id`, return/extension workflow, job `expired`/`overdue`, test `AC-03`/`AC-04`) | **`09-dashboards-and-reports`** (Phase 1: 7 laporan non-borrowing, presenter CSV/PDF `ReportLab`, UI Home Dashboard & Reports; Phase 2: integrasi metrik `08` + 3 laporan peminjaman + test `AC-09`) | **`08-inter-office-borrowing` — Part B** (Mobile: tab Pinjam, Create Borrowing, Borrowing Detail & Inspection) + bantu integrasi 3 laporan peminjaman / test `AC-09` di `09` |

```mermaid
flowchart LR
    subgraph W1["Wave 1 (Paralel Langsung)"]
        D1W1["Dev 1: 03-notifications-center"]
        D2W1["Dev 2: 04 Part A (Entitlement + Billing API)"]
        D3W1["Dev 3: 05-organization-and-offices"]
    end
    subgraph W2["Wave 2 (Setelah Wave 1 Merge)"]
        D1W2["Dev 1: 06 Part A (Assets Core + UI)"]
        D2W2["Dev 2: 04 Part B (Super Admin + Billing UI)"]
        D3W2["Dev 3: 07-asset-depreciation + 06 Part B (QR)"]
    end
    subgraph W3["Wave 3 (Setelah Wave 2 Merge)"]
        D1W3["Dev 1: 08 Part A (Borrowing Backend)"]
        D2W3["Dev 2: 09-dashboards-and-reports"]
        D3W3["Dev 3: 08 Part B (Borrowing UI) + 09 Borrowing Reports"]
    end

    W1 --> W2 --> W3
```

### 3.2 Kontrak Bersama & Aturan Anti-Konflik

1. **Kontrak Interface Awal Wave 1**:
   - `04` Part A dan `05` mengacu pada interface `NotificationDispatcher` (`03`) dan `EntitlementGuard` (`04`) di `apps/api/app/core/`; sebelum Wave 1 merge lengkap, `04` boleh memakai no-op dispatcher dan `05` memakai stub pengecekan `max_offices` lalu di-wire ke `EntitlementService` saat merge.
2. **Kontrak Schema `Asset` Awal Wave 2**:
   - `06` Part A dan `07` menyepakati nama kolom finansial pada `assets` (`purchase_price`, `purchase_date`, `useful_life_months`, `residual_value`, `is_depreciable`, `depreciation_stopped_at`, `operational_status`) sehingga `DepreciationCalculatorService` dan UI `07` tidak perlu menunggu seluruh endpoint `06` selesai.
3. **Alembic Linear (`1 head`)**:
   - Setiap PR yang membawa file migrasi baru wajib rebase ke `main` terbaru dan menyesuaikan `down_revision` sebelum merge agar tidak muncul *multiple Alembic heads*.
4. **Shared Files & Codegen**:
   - Jalankan `npm run generate:api-client` ulang **setelah rebase ke `main`** pada setiap PR backend agar `packages/api-client/src/generated/schema.d.ts` tidak berkonflik.
   - File bersama (`apps/api/app/db/models.py`, `apps/api/app/modules/router.py`, `apps/mobile/src/theme/tokens.ts`) dijaga tetap modular dan direview di PR kecil per Wave.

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
