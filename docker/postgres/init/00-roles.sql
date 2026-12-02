-- ===========================================================================
-- AssetTrack — PostgreSQL bootstrap: runtime role `app_user` (RLS enforced)
--
-- Runs ONCE on first init of an empty `postgres_data` volume, as the container
-- superuser (`POSTGRES_USER`). Executed alphabetically before any other init
-- script, so schema/table scripts can rely on the role already existing.
--
-- Why: PostgreSQL bypasses RLS for table owners and for roles with SUPERUSER or
-- BYPASSRLS. Alembic migrations run as the owner role (POSTGRES_USER), while the
-- FastAPI runtime connects as `app_user`, a plain NOBYPASSRLS role, so every
-- tenant policy declared with FORCE ROW LEVEL SECURITY is actually evaluated.
--
-- Credentials come from the container environment, wired through
-- docker-compose.yml `services.postgres.environment` (APP_DB_USER /
-- APP_DB_PASSWORD from `.env`). Override them there, not here.
--
-- Note: psql does not auto-expose environment variables as `\set` variables in
-- all builds, so they are pulled explicitly with `\getenv` and then handed to
-- PL/pgSQL via `set_config` (identifiers are formatted with %I inside DO).
-- ===========================================================================

\set ON_ERROR_STOP on

\getenv app_db_user APP_DB_USER
\getenv app_db_password APP_DB_PASSWORD
\getenv owner_user POSTGRES_USER

\if :{?app_db_user}
\else
  \echo 'ERROR: APP_DB_USER is not set in the container environment.'
  SELECT 1 / 0 AS fail_init_missing_app_db_user;
\endif

\if :{?app_db_password}
\else
  \echo 'ERROR: APP_DB_PASSWORD is not set in the container environment.'
  SELECT 1 / 0 AS fail_init_missing_app_db_password;
\endif

-- Publish the target values for this session (discarded when psql exits).
SELECT set_config('assettrack.app_db_user', :'app_db_user', false);
SELECT set_config('assettrack.app_db_password', :'app_db_password', false);
SELECT set_config('assettrack.owner_user', :'owner_user', false);

-- ---------------------------------------------------------------------------
-- 1. Create (or reconcile) the non-superuser runtime role.
--    Re-running with an existing role keeps it idempotent and re-applies the
--    security attributes so a mis-configured role cannot stay privileged.
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_user text := current_setting('assettrack.app_db_user');
  v_pass text := current_setting('assettrack.app_db_password');
  v_owner text := current_setting('assettrack.owner_user');
BEGIN
  IF v_user IS NULL OR btrim(v_user) = '' THEN
    RAISE EXCEPTION 'APP_DB_USER must not be empty';
  END IF;
  IF v_pass IS NULL OR btrim(v_pass) = '' THEN
    RAISE EXCEPTION 'APP_DB_PASSWORD must not be empty';
  END IF;
  -- Guard against clobbering the migration/owner role.
  IF v_user = v_owner THEN
    RAISE EXCEPTION 'APP_DB_USER (%) must differ from the migration user', v_user;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_user) THEN
    EXECUTE format('CREATE ROLE %I LOGIN', v_user);
  END IF;

  -- Enforce least privilege on every run (idempotent) and set the password.
  EXECUTE format(
    'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS NOREPLICATION CONNECTION LIMIT -1 PASSWORD %L',
    v_user, v_pass
  );

  RAISE NOTICE 'app role % ready (NOSUPERUSER, NOBYPASSRLS)', v_user;
END
$do$;

-- ---------------------------------------------------------------------------
-- 2. Security invariants: fail loudly if the role is NOT least-privileged.
--    (ALTER ROLE above should guarantee this, but verify explicitly.)
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_user text := current_setting('assettrack.app_db_user');
  r      record;
BEGIN
  SELECT rolname, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
    INTO r
    FROM pg_roles
   WHERE rolname = v_user;

  IF r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole THEN
    RAISE EXCEPTION
      'app role % has elevated attributes (super=%, bypassrls=%, createdb=%, createrole=%)',
      v_user, r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole;
  END IF;
END
$do$;

-- ---------------------------------------------------------------------------
-- 3. Database-level connect privilege.
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_user text := current_setting('assettrack.app_db_user');
  v_db   text := current_database();
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', v_db, v_user);
END
$do$;

-- ---------------------------------------------------------------------------
-- 4. Schema privileges on `public` for current and future tables.
--    USAGE lets the role resolve objects in the schema. Table/sequence
--    privileges are granted explicitly (no blanket ALL).
-- ---------------------------------------------------------------------------
DO $do$
DECLARE
  v_user  text := current_setting('assettrack.app_db_user');
  v_owner text := current_setting('assettrack.owner_user');
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', v_user);
  EXECUTE format('REVOKE CREATE ON SCHEMA public FROM %I', v_user);

  -- Objects that already exist (none on a fresh volume, but keep it safe).
  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I',
    v_user
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I',
    v_user
  );

  -- Objects Alembic (owner role) will create later.
  EXECUTE format(
    'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I',
    v_owner, v_user
  );
  EXECUTE format(
    'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I',
    v_owner, v_user
  );
END
$do$;

\echo 'AssetTrack: app_user role and schema privileges initialized.'
