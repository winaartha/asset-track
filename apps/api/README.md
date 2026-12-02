# apps/api

Backend **FastAPI Modular Monolith** untuk AssetTrack (Python 3.12+).

Folder ini masih berupa *placeholder* hasil task `1.1`. Pemasangan proyek
Python, konfigurasi SQLAlchemy async, Alembic, dan RLS engine dikerjakan pada
task `2.x` di [`openspec/changes/01-platform-foundation/tasks.md`](../../openspec/changes/01-platform-foundation/tasks.md).

Rencana struktur:

```
apps/api/
├── app/
│   ├── main.py          # entrypoint FastAPI
│   ├── core/            # config, database, security, exception handlers
│   └── modules/         # domain modules (auth, assets, borrowing, ...)
├── tests/               # pytest (integration RLS, health check)
├── alembic/             # migrasi database
└── pyproject.toml
```
