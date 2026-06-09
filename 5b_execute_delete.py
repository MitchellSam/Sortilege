from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 5b: Delete confirmed delete candidates.

SEPARATE explicit script — never runs automatically.
Run only after verifying E:\\organized\\ looks correct.

After successful completion: archives manifest + logs → archive/<run_id>/
Resets checkpoint. Registry and taxonomy_registry preserved.

Usage:
    python 5b_execute_delete.py [--run-id UUID] [--dry-run]
"""

import argparse
import json
import logging
import shutil
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import get_workspace_dir
from lib.logging_setup import setup_logging

logger = logging.getLogger(__name__)


def _find_latest_manifest(workspace: Path) -> Path | None:
    manifests = sorted(workspace.glob("manifest_*.json"), reverse=True)
    return manifests[0] if manifests else None


def _archive_run(workspace: Path, run_id: str) -> None:
    archive_dir = workspace / "archive" / run_id
    archive_dir.mkdir(parents=True, exist_ok=True)

    # Archive manifest
    for m in workspace.glob(f"manifest_*_{run_id}.json"):
        shutil.copy2(str(m), str(archive_dir / m.name))

    # Archive logs
    logs_dir = workspace / "logs"
    if logs_dir.exists():
        archive_logs = archive_dir / "logs"
        archive_logs.mkdir(exist_ok=True)
        for log_file in logs_dir.glob("*.log"):
            shutil.copy2(str(log_file), str(archive_logs / log_file.name))

    logger.info("Run archived → %s", archive_dir)


def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 5b – delete confirmed candidates")
    ap.add_argument("--run-id", dest="run_id")
    ap.add_argument("--dry-run", action="store_true",
                    help="Show what would be deleted without actually deleting")
    ap.add_argument("--no-archive", action="store_true",
                    help="Skip archiving after deletion (not recommended)")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    cp_path = workspace / "checkpoint.json"
    run_id = args.run_id
    if not run_id and cp_path.exists():
        run_id = json.loads(cp_path.read_text()).get("run_id")

    # Find manifest
    if run_id:
        matches = list(workspace.glob(f"manifest_*_{run_id}.json"))
        if not matches:
            logger.error("No manifest for run %s", run_id)
            sys.exit(1)
        manifest_path = matches[0]
    else:
        manifest_path = _find_latest_manifest(workspace)
        if not manifest_path:
            logger.error("No manifest files found")
            sys.exit(1)

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    run_id = run_id or manifest.get("run_id")
    logger.info("Using manifest: %s", manifest_path.name)

    delete_candidates = [
        f for f in manifest.get("files", [])
        if f.get("status") == "approved" and f.get("action") == "delete"
    ]

    if not delete_candidates:
        logger.info("No approved delete candidates found. Nothing to delete.")
        return

    logger.info(
        "%sDeleting %d approved files …",
        "[DRY RUN] " if args.dry_run else "WARNING: ",
        len(delete_candidates),
    )

    if not args.dry_run:
        confirm = input(
            f"\nAbout to permanently delete {len(delete_candidates)} files. "
            "Type 'DELETE' to confirm: "
        )
        if confirm.strip() != "DELETE":
            logger.info("Aborted.")
            return

    pipeline_log = loggers["pipeline"]
    errors_log = loggers["errors"]
    deleted = 0
    failed = 0

    for entry in delete_candidates:
        path = Path(entry["original_path"])

        if args.dry_run:
            logger.info("  WOULD DELETE %s", path)
            deleted += 1
            continue

        if not path.exists():
            logger.warning("  Already gone: %s", path)
            deleted += 1
            continue

        try:
            path.unlink()
            pipeline_log.info("delete run=%s file=%s", run_id, path)
            deleted += 1
        except Exception as e:
            errors_log.error("delete_error run=%s file=%s error=%s", run_id, path, e)
            failed += 1

    logger.info("Done — deleted: %d  |  failed: %d", deleted, failed)

    if not args.dry_run and failed == 0 and not args.no_archive:
        _archive_run(workspace, run_id)
        # Reset checkpoint (preserve registry and taxonomy)
        cp_path.write_text(json.dumps({
            "run_id": None,
            "stage": "archived",
            "archived_run": run_id,
            "archived_at": datetime.now().isoformat(),
        }, indent=2))
        logger.info("Checkpoint reset. Registry and taxonomy preserved.")


if __name__ == "__main__":
    main()
