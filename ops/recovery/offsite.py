#!/usr/bin/env python3
"""Unattended encrypted snapshots. Never log child output, DSNs or object names."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def run(*args, cwd=None, capture=False):
    try:
        return subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, check=True, timeout=3600).stdout
    except (OSError, subprocess.SubprocessError):
        raise RuntimeError(args[0] + " failed") from None


def backup():
    os.umask(0o077)
    for name in ("PGSERVICE", "RESTIC_REPOSITORY", "RESTIC_PASSWORD_FILE",
                 "HB_STORAGE_REMOTE", "HB_BACKUP_TMP"):
        if not os.environ.get(name):
            raise RuntimeError("Missing " + name)
    if not os.environ["RESTIC_REPOSITORY"].startswith(("s3:", "b2:", "sftp:", "rest:", "rclone:", "azure:", "gs:")):
        raise RuntimeError("Configure a remote restic repository")
    if not os.path.isabs(os.environ["RESTIC_PASSWORD_FILE"]):
        raise RuntimeError("RESTIC_PASSWORD_FILE must be an absolute path")
    remote = os.environ["HB_STORAGE_REMOTE"]
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", remote):
        raise RuntimeError("Expected a named rclone remote")
    remote += ":"
    run("restic", "cat", "config")
    with tempfile.TemporaryDirectory(dir=os.environ["HB_BACKUP_TMP"]) as tmp:
        root = Path(tmp).resolve()
        files = root / "objects"
        files.mkdir()
        # Compare the database inventory both sides of the dump and ensure
        # that the source credentials can actually see each expected object.
        def inventory():
            sql = """select json_build_object('b',bucket_id,'n',name,'v',version,
                     't',updated_at,'size',metadata->>'size') from storage.objects
                     order by bucket_id,name"""
            return run("psql", "-XAtw", "-v", "ON_ERROR_STOP=1", "-c", sql, capture=True)

        before = inventory()
        dump = root / "database.dump"
        run("pg_dump", "-w", "-Fc", "--file", str(dump))
        run("pg_restore", "--list", str(dump))
        run("rclone", "copy", remote, str(files), "--create-empty-src-dirs")
        run("rclone", "check", remote, str(files), "--download")
        for line in before.splitlines():
            row = json.loads(line)
            size_raw = row.get("size")
            if size_raw is None or not str(size_raw).isdigit():
                raise RuntimeError("Object inventory mismatch")
            path = (files / row["b"] / row["n"]).resolve()
            if (
                not path.is_relative_to(files)
                or path.is_symlink()
                or not path.is_file()
                or path.stat().st_size != int(size_raw)
            ):
                raise RuntimeError("Object inventory mismatch")
        if inventory() != before:
            raise RuntimeError("Storage changed during backup, retry")
        (root / "inventory.jsonl").write_bytes(before)
        run("restic", "backup", "--tag", "homebase", ".", cwd=root)
        run("restic", "check")


if __name__ == "__main__":
    try:
        backup()
    except Exception as exc:
        print(str(exc) if type(exc) is RuntimeError else "Backup failed", file=sys.stderr)
        sys.exit(1)
    print("Homebase encrypted off-site snapshot completed")
