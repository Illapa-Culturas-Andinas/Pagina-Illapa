# Illapa CMS — Docker Desktop local (TER-36)

**Scope:** Payload CMS + PostgreSQL only. This runs **no** `apps/web` or `apps/api` process and does not touch WordPress, DNS or production. The developer image includes monorepo workspace files to resolve pnpm symlinks, but only the CMS service starts. **Do not run this Compose file on a public server.**

For a uniquely identified clean-install/acceptance environment, use the [strict disposable runbook](../../../docs/runbooks/CLEAN_INSTALL.md). It does not reuse the local project, volume names or port 3001 and does not run fixtures or test seeds.

**Requirements:** Windows 10/11 with WSL2, Docker Desktop with Linux containers and Compose v2, enough free disk/RAM for Next.js and PostgreSQL. Image versions: Node `24.22.1-bookworm-slim`, pnpm `11.28.11`, PostgreSQL `17-alpine`; the workspace `pnpm-lock.yaml` pins Payload `3.93.0` / Next.js `16.3.3`. No need to install local PostgreSQL, pnpm or Node for this workflow.

## PowerShell — first run (from repository root)

```powershell
Copy-Item infra/local/cms/example.env infra/local/cms/.env
# Generate random printable hex credentials without showing them in shell history.
# Compatible with Windows PowerShell 5.1 and PowerShell 7.
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
function New-Hex([int]$size) { $bytes = New-Object byte[] $size; $rng.GetBytes($bytes); ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant() }
@("POSTGRES_PASSWORD=$(New-Hex 24)", "PAYLOAD_SECRET=$(New-Hex 48)",
  "ILLAPA_DB_OWNER_PASSWORD=$(New-Hex 24)", "ILLAPA_DB_APP_PASSWORD=$(New-Hex 24)", "ILLAPA_DB_READONLY_PASSWORD=$(New-Hex 24)",
  "ILLAPA_ATTESTATION_KEY_ID=local-$(New-Hex 4)", "ILLAPA_ATTESTATION_KEY=$(New-Hex 32)") |
  Set-Content infra/local/cms/.env -Encoding ascii
$rng.Dispose()

$compose = @("--env-file", "infra/local/cms/.env", "-f", "infra/local/cms/compose.yaml")
docker compose @compose config --quiet
docker compose @compose build cms
docker compose @compose up -d postgres
# Schema owner (illapa_owner) runs preflight, migrations and installs the attestation
# key; the cms service only has illapa_app.
docker compose @compose --profile ops run --rm migrate pnpm --filter @illapa/cms db:preflight
docker compose @compose --profile ops run --rm migrate
docker compose @compose up -d cms
docker compose @compose ps
```

Open **http://localhost:3001/admin**. TER-10 registers Tours, Articles, Pages, Destinations and Experiences. Open the menu → **Espacio editorial** for site-scoped drafting, route proposals, review and publication. A separate administrator must explicitly grant editor/reviewer/publisher memberships; global administrators have no implicit editorial roles. See [the editorial manual](../../../docs/content-model/EDITORIAL_MODELS.md). Publication remains private; TER-13/29 own public delivery and SEO.

**Public read allowlist (TER-13).** A valid `/public/v1` request answers 503 while `PUBLIC_READ_SITE_IDS` is empty, and 404 for a site outside a configured list. To let a local `apps/web` read the market homes, add `PUBLIC_READ_SITE_IDS=illapa-en,illapa-es,illapa-pt` to `infra/local/cms/.env` and recreate the service (`docker compose @compose up -d cms`). It is not a secret; it never activates domains, indexing or redirects.

### Provision the first administrator (one time only)

The CLI must run against an already migrated, empty Users table. Do **not** keep administrator credentials in `.env` or Compose. Use a trusted PowerShell terminal:

```powershell
$env:ILLAPA_ADMIN_EMAIL = Read-Host "Administrator email"
$secure = Read-Host "Initial admin password (20+ chars)" -AsSecureString
$env:ILLAPA_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $secure).Password
try {
  docker compose @compose run --rm -e ILLAPA_ADMIN_EMAIL -e ILLAPA_ADMIN_PASSWORD cms pnpm --filter @illapa/cms admin:provision
} finally {
  Remove-Item Env:ILLAPA_ADMIN_EMAIL,Env:ILLAPA_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable secure -ErrorAction SilentlyContinue
}
```

Never paste the password into a tracked file or command-line argument. The CLI will reject an existing Users table according to TER-8. Protect local admin sessions and keep Docker bound to `127.0.0.1`.

### PostgreSQL roles (TER-34)

The first start of an empty `cms_pgdata` volume runs `infrastructure/database/roles.sql`: `illapa_owner` owns the schema and runs migrations (`migrate` service, profile `ops`), `illapa_app` is the only credential of the `cms` service (no DDL, no trigger bypass) and `illapa_readonly` serves backups. `POSTGRES_PASSWORD` remains the container superuser, used only for administration. See [database roles](../../../docs/security/DATABASE_ROLES.md).

**Existing volume created before TER-34** (initdb scripts do not run again): stop `cms`, take a backup, add the three `ILLAPA_DB_*_PASSWORD` values to `.env`, then:

```powershell
docker compose @compose stop cms
docker compose @compose up -d --force-recreate postgres
Get-Content infrastructure/database/roles.sql -Raw | docker compose @compose exec -T postgres sh -c 'psql -U illapa -d illapa_cms -v ON_ERROR_STOP=1 -f -'
docker compose @compose --profile ops run --rm migrate
docker compose @compose up -d cms
```

Rotation: change one `ILLAPA_DB_*_PASSWORD`, recreate `postgres` so it receives it, run the same `roles.sql` command and recreate `cms` (or `migrate`). Changing `.env` alone never changes a password stored in the volume.

**Application attestation (TER-34).** The CMS signs every editorial, media, route and exposure decision, and every transaction that writes accounts, sessions, memberships, delegations or policies, with `ILLAPA_ATTESTATION_KEY`; PostgreSQL verifies it with the copy the `migrate` service installs (`attestation:key`) and refuses those writes made with the runtime credential alone. Without the key the CMS answers 503 to those commands, including sign-in. Rotation: set a new `ILLAPA_ATTESTATION_KEY_ID` and `ILLAPA_ATTESTATION_KEY`, run `migrate` (installs it), recreate `cms`, then retire the old id with the current pair still set: `docker compose @compose --profile ops run --rm -e ILLAPA_ATTESTATION_RETIRE_KEY_ID=<old id> migrate pnpm --filter @illapa/cms attestation:key` (`payload run` drops command-line arguments). After restoring a backup into the volume, run `migrate` again: backups never contain the key.

## Daily workflow

```powershell
$compose = @("--env-file", "infra/local/cms/.env", "-f", "infra/local/cms/compose.yaml")
docker compose @compose up -d
docker compose @compose ps
docker compose @compose logs -f --tail=60 cms
# When finished:
docker compose @compose down
```

`docker compose down` **preserves named volumes**. Do not use `down -v` or `volume prune`: those operations may permanently remove PostgreSQL data and uploaded media. Take backups before destructive local changes or credential rotation. Never use `migrate:down` as a rollback mechanism.

## Diagnostics and storage

- CMS: `http://127.0.0.1:3001/admin`; REST: `http://127.0.0.1:3001/api/sites` (access restricted). A 401/403 is expected for restricted endpoints.
- Swagger is disabled by default. To enable it only on localhost, add `CMS_API_DOCS_ENABLED=true`, `CMS_API_DOCS_BASIC_USER=<local-user>` and `CMS_API_DOCS_BASIC_PASSWORD=<random-local-password>` to the ignored `infra/local/cms/.env`, then recreate only `cms` with `docker compose @compose up -d --force-recreate cms`. Verify `/api-docs` gives 401 without credentials and that authenticated `/api-docs`, `/api-docs/openapi.json`, and both `/api-docs/assets/*` files load. Swagger is documentary; Try it out is disabled. Do not paste the Compose-rendered configuration into logs because it contains secrets.
- Database is reachable **only by containers** at `postgres:5432`; no host port is exposed.
- `docker compose @compose logs postgres`, `docker compose @compose logs cms`, `docker compose @compose ps`.
- If packages or the lockfile change: `docker compose @compose build --no-cache cms` and recreate the CMS container. Never run `pnpm install` on the Windows-mounted tree for Linux native dependencies.
- If changes to `apps/cms` do not hot reload under Docker Desktop: verify WSL2 bind mount/file sharing, move your repo into WSL2 for better filesystem performance, or temporarily rebuild.
- `cms_pgdata` persists PostgreSQL; `governed_media` persists private media outside the served tree. Existing `cms_media` volumes must be inventoried and backed up before migration. `cms_pnpm_store` preserves the Linux pnpm store at the same absolute path used during image build; `cms_root_modules` / `cms_app_modules` hold Linux node_modules, and `cms_next` holds generated Next files. `ERR_PNPM_UNEXPECTED_STORE` is treated as a failure, not as a harmless warning.
- If port 3001 is already in use, stop the conflicting service; do not expose CMS on `0.0.0.0` without an explicit security design.
- Changing `POSTGRES_PASSWORD` in .env **does not** rotate an existing PostgreSQL user password in the persisted volume. Use a controlled DB credential-rotation procedure instead.

## Verification / limitations

**Windows evidence, 26 November 2026, commit `0d0ac5e`** (Docker Desktop 29.8.0, Linux containers, separate Compose project and disposable volumes): `config`, image build, PostgreSQL health, `db:preflight` on an empty database, 14 migrations, CMS start, `/admin` 200, anonymous `/api/sites` 403, `down` without `-v`, restart with the same 14 migrations recorded, and `/admin` 200 again. Provisioning an administrator, editorial use through this stack, hot reload and backup/restore were not exercised in that run.

Running the development server in this stack rewrites the tracked `apps/cms/next-env.d.ts` through the bind mount. Discard that change (`git restore apps/cms/next-env.d.ts`) before committing.

CI runs `docker compose config`, image build with `--frozen-lockfile`, PostgreSQL health, `db:preflight`, `migrate` and an HTTP smoke check of `/admin`; a second start checks that PostgreSQL data persists. This is **local dev-only**, not a production Docker release. A paired database and private media volume backup is required for recovery; see `docs/content-model/MEDIA.md`. Public content APIs and deployment hardening remain separate tasks.

The Compose stack is intentionally independent of Royer's `apps/web` work. Coordinate only over documented `siteId` and future published-content contracts; never import CMS internals directly into the public frontend.
