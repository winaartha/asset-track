# apps/api

Backend **FastAPI Modular Monolith** untuk AssetTrack (Python 3.12+).

Kerangka proyek (task `2.1`) sudah tersedia. Layer berikutnya
(`config`, `database` + helper RLS, exception handler, adapter storage/email,
health check) diimplementasikan pada task `2.2`–`2.4`.

## Struktur

```
apps/api/
├── app/
│   ├── main.py          # entrypoint FastAPI (create_app + lifespan)
│   ├── core/
│   │   ├── config.py    # pydantic-settings (runtime & migration DB URL)
│   │   └── database.py  # async engine + session factory
│   └── modules/         # domain modules; router.py mengagregasi APIRouter
├── alembic/             # migrasi (env.py async, URL dari settings)
├── alembic.ini
├── tests/               # pytest
└── pyproject.toml
```

## Setup

```bash
cd apps/api
py -3.12 -m venv .venv
# Windows: .venv\Scripts\python -m pip install -e ".[dev]"
# POSIX:   .venv/bin/python -m pip install -e ".[dev]"
```

## Menjalankan

Dari root repo: `npm run dev:api` (lintas OS, lihat `scripts/run-api.mjs`).
Atau langsung:

```bash
cd apps/api
.venv/bin/python -m uvicorn app.main:app --reload   # Windows: .venv\Scripts\python
```

## Migrasi (Alembic)

Migrasi memakai role owner/migration (`MIGRATION_DATABASE_URL`), bukan `app_user`.

```bash
cd apps/api
.venv/bin/python -m alembic revision -m "init"     # buat revisi
.venv/bin/python -m alembic upgrade head           # terapkan
.venv/bin/python -m alembic check                  # bandingkan model vs DB
```

Sampai model domain pertama diperkenalkan (task `2.x`), `alembic/env.py`
memakai `target_metadata = MetaData()` (kosong, bukan `None`). Ini membuat
`alembic check` tetap valid dan melaporkan "No new upgrade operations detected."
Ketika model pertama ditambahkan, import `Base.metadata` ke `env.py` agar
autogenerate dapat mendeteksi perubahan skema.
