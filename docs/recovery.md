# Private recovery for Homebase

## Encrypted application snapshots

On December 16, 2026 the app records were exported immediately before and after the database upgrade. Each snapshot contained 651 records from 16 public tables. Both restored successfully to separate disposable PostgreSQL instances and every row matched its original JSON value.

The private directory is `~/Library/Application Support/Homebase/Backups/`. Each OpenPGP archive has a SHA-256 checksum. The private key is stored in the macOS login Keychain under “Homebase private database backups”. It is local to this device. This protects against database loss while this Mac and its Keychain remain available. It does not protect against losing the Mac. No cloud upload or automatic schedule is configured.

The archives contain public table data and schema metadata. They exclude Auth credentials, sessions, storage files, dashboard settings and secrets. Storage contained no objects at the initial check. The in-memory rehearsal creates placeholder Auth IDs, restores typed rows and relevant constraints, indexes, grants and RLS policies, then verifies account isolation. It never writes to Supabase. A complete hosted restore also requires Auth recovery, checking defaults and sequence positions, and separate service configuration.

To recheck an existing archive from the repository root with Node 22 and macOS Swift installed, use the following commands.

```sh
cd ops/recovery
npm ci --ignore-scripts
node verify.mjs "$HOME/Library/Application Support/Homebase/Backups/homebase-2026-12-16-preflight.pgp"
```

For another manual snapshot, run `node keys.mjs public` on the same Mac. Substitute only this public key for `PUBLIC_KEY_BASE64` in [snapshot.sql](../ops/recovery/snapshot.sql) and execute it as a read-only query on the source database. Check the table inventory when the schema changes. Pipe only the returned base64 archive into `node save.mjs`. Run `node verify.mjs` with the path it prints. If the schema or transfer size outgrows this fixed export, use a full CLI backup below. Never print or transmit the private key.

## What a complete production backup MUST include

Every recovery package must cover all **three** items — restoring only the database leaves encrypted keys unreadable and uploaded transcripts missing:

1. **PostgreSQL database:** Schema, roles, RLS policies, grants, functions, sequences, `auth.users` / `auth.identities`, and all `public.*` + `career_private.*` tables (use Supabase automated backups / PITR or `supabase db dump`).
2. **Supabase Storage files (`career-documents` bucket):** All objects under `<user_id>/transcript.pdf`. Database dumps do **not** include Storage file bytes. Back these up separately using the Supabase Storage API or `supabase storage cp -r`.
3. **Encryption keys (`CREDENTIALS_KEY` and `PLAID_TOKEN_KEY`):** Store an encrypted offline copy in a password manager (e.g., 1Password/Bitwarden) and a separate recovery location. **Losing `CREDENTIALS_KEY` or `PLAID_TOKEN_KEY` makes every encrypted user Gemini API key and Plaid access token in `user_credentials` and `plaid_connections` permanently unrecoverable.**

## Restore rehearsal checklist (separate Supabase project)

1. Provision a **brand-new isolated Supabase project** (never restore into production). Confirm its project ref is distinct.
2. Restore roles, schema, `auth.users`, and data from the backup with stop-on-error enabled.
3. Upload backed-up `career-documents` objects preserving `<user_id>/transcript.pdf` paths and verify bucket RLS (`public = false`).
4. Set `CREDENTIALS_KEY` and `PLAID_TOKEN_KEY` in the staging app environment pointing to the restored project.
5. Verify row counts, balances, goal totals, and task order match the pre-backup snapshot.
6. Verify tenant isolation: sign in as synthetic User A and User B and confirm neither can read/modify the other's rows **or** Storage objects, and anonymous requests are denied.
7. Verify one encrypted credential decrypts cleanly and one transcript downloads cleanly through `/api/career/transcript`.
8. Record backup date, checksums, elapsed restore time, and any discrepancies (never storing plaintext user data or keys).

---

## Local synthetic test

Run `cd web && npm test` with Node 22. The isolation test exports a disposable PostgreSQL database in memory, restores a separate instance and checks both account views, task order, dates and anonymous access. This verifies the fixtures. A hosted backup needs its own restore rehearsal.

## Additional off-site and full CLI backup procedure

1. Choose a private encrypted storage location outside the repository. Keep the recovery key separately in a password manager. On macOS, Disk Utility can create an encrypted, read/write disk image. Mount it only while exporting or restoring. Never put database passwords, dumps or connection strings into chat, shell history, Git or CI logs.
2. Check the Supabase CLI version and Docker status. Authenticate locally with `supabase login` and link a separate working directory with `supabase link --project-ref PROJECT_REF`. Use interactive prompts for secrets. Verify the project identity and pause writes during export. Source and recovery environments must be separate.
3. Run the following inside the linked directory with the encrypted volume mounted. Replace the example mount point with the actual private volume. Consult [Supabase's CLI recovery guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) for version-specific exclusions.

```sh
(
  set -eu
  umask 077
  volume=/Volumes/HomebasePrivate
  test -d "$volume"
  backup=$(mktemp -d "$volume/homebase-$(date -u +%Y%m%dT%H%M%SZ).XXXXXXXX")
  supabase db dump --linked --role-only -f "$backup/roles.sql"
  supabase db dump --linked -f "$backup/schema.sql"
  supabase db dump --linked --data-only --use-copy -f "$backup/data.sql"
  cd "$backup"
  test -s schema.sql && test -s data.sql || exit 1
  shasum -a 256 roles.sql schema.sql data.sql > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
)
```

4. Check the dump coverage before relying on it. Confirm the expected public tables, auth users and identities, sequences, policies, grants, functions and any migration history required for recovery. Supabase CLI excludes some managed objects. Account for all missing items separately. Database exports do not contain Storage object files, dashboard settings, deployment secrets or Edge Function source. Keep a separate inventory of these resources and back up any required files. Treat exports as highly sensitive.
5. Store a second encrypted copy in a private off-site location. Verify the checksum again after retrieval. Schedule repeat exports based on acceptable data loss and take a fresh copy before every production schema change.

## Restore rehearsal

Use a new isolated Supabase instance with no production traffic, external email, jobs or webhooks. Verify its project reference independently. Never restore into the source project. Use the official recovery guide's transactional restore with stop-on-error enabled. Check roles, extension compatibility and default privileges first. Restore role definitions, schema and data in order. Verify sequences and compare counts, per-account balances, goal totals and task order against the export snapshot. Test two synthetic owners and anonymous access through the API. Confirm the restored app can sign in and save changes. Record the backup date, checksum status, restore time and discrepancies without storing private record contents.

Only after recovery succeeds should the staged database receive the next migration. If restoring fails, retain the original encrypted copy and investigate in a fresh environment.
