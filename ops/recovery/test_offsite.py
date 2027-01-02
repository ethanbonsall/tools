import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import offsite


class BackupTests(unittest.TestCase):
    def test_disposable_objects(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "HB_STORAGE_REMOTE": "supabase-storage", "HB_BACKUP_TMP": tmp,
            "PGSERVICE": "fixture", "RESTIC_REPOSITORY": "s3:fixture",
            "RESTIC_PASSWORD_FILE": "/etc/homebase/restic-password",
        }):
            for issue in ("missing", "changed", "bad_size", None):
                calls = []
                def fake(*args, **kwargs):
                    calls.append(args[:2])
                    if args[0] == "psql":
                        return json.dumps(dict(
                            b="test",
                            n="test.pdf",
                            size=None if issue == "bad_size" else 3,
                            v=len(calls) if issue == "changed" else 1,
                        )).encode()
                    if args[:2] == ("rclone", "copy") and issue != "missing":
                        folder = Path(args[3]) / "test"
                        folder.mkdir()
                        (folder / "test.pdf").write_bytes(b"pdf")
                with patch.object(offsite, "run", fake):
                    if issue:
                        with self.assertRaises(RuntimeError):
                            offsite.backup()
                    else:
                        offsite.backup()
                    self.assertEqual(("restic", "backup") in calls, not issue)
                    self.assertEqual(list(Path(tmp).iterdir()), [])


if __name__ == "__main__":
    unittest.main()
