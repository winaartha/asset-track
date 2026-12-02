# PostgreSQL init scripts

Scripts in this folder run **once**, in alphabetical order, on first startup of
an empty `postgres_data` volume (mounted at `/docker-entrypoint-initdb.d`).

Task `1.3` will add the RLS bootstrap:

- `00-roles.sql` — create the non-superuser runtime role `app_user`
  (`NOBYPASSRLS`), grant schema privileges, and set the default search path.

To re-run init scripts after editing them, recreate the volume:

```bash
docker compose down -v && docker compose up -d
```
