from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 5a: Copy approved files to E:\\organized\\.

- Preflight: verify write permissions on output drive
- Copy each approved file to its proposed destination
- Hash-verify every copy before proceeding
- Log all operations to pipeline.log
- Never moves — always copy first

Usage:
    python 5a_execute_copy.py [--run-id UUID] [--dry-run]
"""

import argparse
import hashlib
import json
import logging
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import get_output_dir, get_workspace_dir, load_config
from lib.hashing import compute_full_hash
from lib.logging_setup import setup_logging

logger = logging.getLogger(__name__)


def _find_latest_manifest(workspace: Path) -> Path | None:
    manifests = sorted(workspace.glob("manifest_*.json"), reverse=True)
    return manifests[0] if manifests else None


def _load_manifest(workspace: Path, run_id: str | None) -> tuple[dict, Path]:
    if run_id:
        matches = list(workspace.glob(f"manifest_*_{run_id}.json"))
        if not matches:
            raise FileNotFoundError(f"No manifest for run {run_id}")
        path = matches[0]
    else:
        path = _find_latest_manifest(workspace)
        if not path:
            raise FileNotFoundError("No manifest files found in workspace")
    return json.loads(path.read_text(encoding="utf-8")), path


def _preflight(output_dir: Path) -> None:
    """Verify write access to output_dir. Raises on failure."""
    test_file = output_dir / ".write_test"
    try:
        output_dir.mkdir(parents=True, exist_ok=True)
        test_file.write_text("ok")
        test_file.unlink()
    except Exception as e:
        raise PermissionError(
            f"Cannot write to output directory {output_dir}: {e}\n"
            "Fix permissions before running execute."
        ) from e


def _verify_copy(src: Path, dst: Path) -> bool:
    """Returns True if src and dst have identical SHA-256."""
    try:
        src_hash = compute_full_hash(src)["sha256"]
        dst_hash = compute_full_hash(dst)["sha256"]
        return src_hash == dst_hash
    except Exception:
        return False


def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 5a – copy approved files")
    ap.add_argument("--run-id", dest="run_id")
    ap.add_argument("--dry-run", action="store_true",
                    help="Show what would happen without copying")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    config = load_config()
    output_dir = get_output_dir()

    cp_path = workspace / "checkpoint.json"
    run_id = args.run_id
    if not run_id and cp_path.exists():
        run_id = json.loads(cp_path.read_text()).get("run_id")

    manifest, manifest_path = _load_manifest(workspace, run_id)
    logger.info("Using manifest: %s", manifest_path.name)

    # Preflight
    if not args.dry_run:
        try:
            _preflight(output_dir)
        except PermissionError as e:
            logger.error("%s", e)
            sys.exit(1)

    approved = [
        f for f in manifest.get("files", [])
        if f.get("status") == "approved" and f.get("action") in ("move", "manual")
        and not f.get("action") == "delete"
    ]

    logger.info(
        "%sCopying %d approved files to %s",
        "[DRY RUN] " if args.dry_run else "",
        len(approved), output_dir,
    )

    pipeline_log = loggers["pipeline"]
    errors_log = loggers["errors"]
    success = 0
    failed = 0

    for entry in approved:
        src_path = Path(entry["original_path"])
        dest_rel = entry["destination"].replace("/", "\\")
        proposed = entry["proposed_name"]
        dst_dir = output_dir / dest_rel
        dst_path = dst_dir / proposed

        if args.dry_run:
            logger.info("  WOULD COPY %s → %s", src_path, dst_path)
            success += 1
            continue

        if not src_path.exists():
            errors_log.warning("copy_missing run=%s src=%s", manifest["run_id"], src_path)
            failed += 1
            continue

        try:
            dst_dir.mkdir(parents=True, exist_ok=True)
            # Handle destination name collision
            if dst_path.exists():
                from lib.hashing import short_hash
                stem = dst_path.stem
                suffix = dst_path.suffix
                h = short_hash(entry.get("hash") or stem, 4)
                dst_path = dst_dir / f"{stem}_{h}{suffix}"

            shutil.copy2(str(src_path), str(dst_path))

            if not _verify_copy(src_path, dst_path):
                dst_path.unlink(missing_ok=True)
                errors_log.error(
                    "copy_hash_mismatch run=%s src=%s dst=%s",
                    manifest["run_id"], src_path, dst_path,
                )
                failed += 1
                continue

            pipeline_log.info(
                "copy run=%s file=%s → %s",
                manifest["run_id"], src_path.name, dst_path,
            )
            success += 1

        except Exception as e:
            errors_log.error(
                "copy_error run=%s src=%s error=%s",
                manifest["run_id"], src_path, e,
            )
            failed += 1

    logger.info(
        "%sDone — success: %d  |  failed: %d",
        "[DRY RUN] " if args.dry_run else "",
        success, failed,
    )

    if not args.dry_run:
        cp = json.loads(cp_path.read_text()) if cp_path.exists() else {"run_id": run_id}
        cp["stage"] = "copy_complete"
        cp["copy_success"] = success
        cp["copy_failed"] = failed
        cp_path.write_text(json.dumps(cp, indent=2))


if __name__ == "__main__":
    main()
