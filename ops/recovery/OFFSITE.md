# Private off-site recovery

Use a dedicated always-on runner with encrypted temporary storage, Python 3.10+,
PostgreSQL 17 client tools, rclone and restic. No credentials belong in Git.
Use a separate cloud account with versioning or immutable retention. Limit the
routine runner's ability to prune or overwrite previous backups.

1. Configure libpq's PGSERVICE through a private service file and a mode 0600
   password file. Use the direct or session connection with verified TLS and
   a role able to dump all schemas including auth and storage. Never use a
   transaction pooler. No passwords in command arguments.
2. Configure a named rclone S3 remote for Supabase Storage, including all
   buckets, with credentials in the runner's secret store. Set HB_STORAGE_REMOTE
   to its name without a colon. Use an isolated encrypted directory for
   HB_BACKUP_TMP. Clear abandoned temporary files after runner failures.
3. Provide RESTIC_REPOSITORY pointing to an independent remote, its credentials,
   and an absolute RESTIC_PASSWORD_FILE through the runner. Initialize once
   with `restic init` on an empty destination. Escrow its password separately.
   Keep versioned copies of PLAID_TOKEN_KEY and CREDENTIALS_KEY in a separate
   private password manager. Record project configuration and required secrets
   there as well. Do not ship keys with the ciphertext.
4. Run `python3 ops/recovery/offsite.py` on a quiet schedule. For cron with
   the above environment injected and tools on PATH, use
   `15 3 * * * /usr/bin/python3 /srv/tools/ops/recovery/offsite.py`.
   Alert on nonzero exit or a missing daily snapshot. Quiesce writes if the
   inventory changes. Use a separate operator for retention. No pruning is
   performed by this script. Test `restic check --read-data` regularly.

## Restore rehearsal

1. Use a new isolated encrypted host with no outbound application integrations.
   Select a known snapshot using `restic snapshots --tag homebase`.
   Run `restic restore "$SNAPSHOT_ID" --target "$EMPTY_RECOVERY_DIR" --verify`.
   Locate database.dump, inventory.jsonl and objects in the restored directory.
2. Inspect `pg_restore --list database.dump` privately. Use a disposable
   matching Supabase stack with the same PostgreSQL major, extensions, roles
   and Auth version. A full dump is an archive, not a one-click managed import.
   Prepare a reviewed restore list omitting already provisioned schemas,
   provider-managed definitions, scheduled jobs, hooks, sessions, refresh
   tokens, vault secrets and Storage object rows. Include app schemas,
   policies, sequences, Auth users and identities, and bucket definitions.
   Reconcile destination defaults and roles first. With PGSERVICE pointing
   only at the disposable target, run
   `pg_restore --exit-on-error --single-transaction --no-owner --use-list=restore.list --dbname="service=$PGSERVICE" database.dump`.
   Restore security-definer ownership and grants from the reviewed source.
   Stop on conflicts. Never run a blind clean against a live project.
3. Recreate private buckets and policies before uploading. For each bucket use
   `rclone copy "objects/$BUCKET" "rehearsal:$BUCKET"` followed by
   `rclone check "objects/$BUCKET" "rehearsal:$BUCKET" --download`.
   Use the Storage API so metadata is rebuilt. Compare keys and sizes against
   inventory.jsonl and verify owner-folder access with two disposable users.
4. Reinstall matching key versions from escrow, redeploy functions from the
   recorded Git revision, verify table counts, foreign keys, sign-in, file
   downloads and a disposable encrypted fixture. Keep automation disabled.
   Reconcile deletions since the snapshot before any cutover. Rotate tokens,
   require fresh sessions and document the rehearsal date and recovery time.
