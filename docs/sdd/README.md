# Software Design Document (SDD) — AssetTrack (OpenSpec Modular Architecture)

Dokumen ini menjadi peta induk **Software Design Document (SDD)** yang memecah spesifikasi lengkap [prd.md](../../prd.md) ke dalam **9 modul OpenSpec** di bawah direktori `openspec/changes/`, mencakup **17 capability terpisah** yang sudah **diurutkan berdasarkan urutan pengerjaan teknis (Topological Build Order)** tanpa ketergantungan mundur.

---

## 1. Urutan Pengerjaan Modul OpenSpec (`01` → `09`)

| Urutan | Modul OpenSpec (`openspec/changes/...`) | Capabilities (`specs/<cap>/spec.md`) | Dokumen Desain & Task |
|---|---|---|---|
| **01** | [01-platform-foundation](../../openspec/changes/archive/2026-12-05-01-platform-foundation/proposal.md) *(archived)* | [`multi-tenant-rls`](../../openspec/specs/multi-tenant-rls/spec.md), [`monorepo-infrastructure`](../../openspec/specs/monorepo-infrastructure/spec.md) | [design.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/design.md) · [tasks.md](../../openspec/changes/archive/2026-12-05-01-platform-foundation/tasks.md) |
| **02** | [02-auth-and-rbac](../../openspec/changes/02-auth-and-rbac/proposal.md) | `user-authentication`, `rbac-and-invitations` | [design.md](../../openspec/changes/02-auth-and-rbac/design.md) · [tasks.md](../../openspec/changes/02-auth-and-rbac/tasks.md) |
| **03** | [03-notifications-center](../../openspec/changes/03-notifications-center/proposal.md) | `notifications-center` | [design.md](../../openspec/changes/03-notifications-center/design.md) · [tasks.md](../../openspec/changes/03-notifications-center/tasks.md) |
| **04** | [04-subscription-billing-and-super-admin](../../openspec/changes/04-subscription-billing-and-super-admin/proposal.md) | `subscription-entitlements`, `billing-simulator`, `super-admin-console` | [design.md](../../openspec/changes/04-subscription-billing-and-super-admin/design.md) · [tasks.md](../../openspec/changes/04-subscription-billing-and-super-admin/tasks.md) |
| **05** | [05-organization-and-offices](../../openspec/changes/05-organization-and-offices/proposal.md) | `company-and-categories`, `office-management` | [design.md](../../openspec/changes/05-organization-and-offices/design.md) · [tasks.md](../../openspec/changes/05-organization-and-offices/tasks.md) |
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

## 3. Matriks Keterlacakan PRD ke OpenSpec (Traceability Matrix)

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

## 4. Cara Menggunakan & Memvalidasi OpenSpec di Proyek Ini

- **Melihat daftar modul aktif**: `openspec list`
- **Memvalidasi seluruh spesifikasi secara ketat**: `openspec validate --all --strict --no-interactive`
- **Melihat status artefak per modul**: `openspec status --change 01-platform-foundation`
- **Mengarsipkan modul ke `openspec/specs/` setelah selesai diimplementasikan & diuji**: `openspec archive 01-platform-foundation`
