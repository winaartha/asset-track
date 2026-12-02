# PostgreSQL init scripts

Scripts in this folder run **once**, in alphabetical order, on first startup of
an empty `postgres_data` volume (mounted at `/docker-entrypoint-initdb.d`).

| File | Purpose |
|---|---|
| `00-roles.sql` | Creates the non-superuser runtime role `app_user` (`NOBYPASSRLS`), grants `USAGE`/DML on `public`, and sets `ALTER DEFAULT PRIVILEGES` for tables/sequences created later by Alembic. |

## Credentials

`APP_DB_USER` and `APP_DB_PASSWORD` are read from the container environment
(wired through `docker-compose.yml` → `services.postgres.environment`, sourced
from `.env`). There is a single source of truth: `.env`, not this file.

The script fails loudly (non-zero exit) if those variables are missing, if the
app role equals the migration/owner role, or if the resulting role somehow has
elevated attributes.

## Re-running init scripts

Init scripts only run on a **fresh** volume. Recreate it after editing:

```bash
docker compose down -v && docker compose up -d
```
