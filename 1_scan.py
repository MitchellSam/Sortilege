from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 1: Walk source directories, collect metadata, compute hashes.

Usage:
    python 1_scan.py [--sources PATH ...] [--limit N]

Output:
    {workspace}/scan_{run_id}.json
    {workspace}/checkpoint.json
"""

import argparse
import json
import logging
import re
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import (
    get_checkpoint_batch_size,
    get_github_username,
    get_source_dirs,
    get_workspace_dir,
    load_config,
)
from lib.hashing import compute_full_hash, compute_partial_hash
from lib.logging_setup import setup_logging

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Rules helpers
# ---------------------------------------------------------------------------

def load_rules() -> dict:
    with open(Path(__file__).parent / "rules.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def _skip_folder(name: str, skip_set: set) -> bool:
    return name in skip_set


def _skip_file(name: str, skip_set: set) -> bool:
    return name in skip_set


def _is_video(ext: str, rules: dict) -> bool:
    return ext.lower() in set(rules.get("video_extensions", []))


def _is_audio(ext: str, rules: dict) -> bool:
    return ext.lower() in set(rules.get("audio_extensions", []))


# ---------------------------------------------------------------------------
# Project root detection
# ---------------------------------------------------------------------------

def _detect_project_root(path: Path, markers: list[str]) -> tuple[bool, str | None]:
    for marker in markers:
        if "*" in marker:
            if any(path.glob(marker)):
                return True, marker
        elif (path / marker).exists():
            return True, marker
    return False, None


def _check_github_info(project_path: Path, github_username: str) -> dict | None:
    git_config_path = project_path / ".git" / "config"
    if not git_config_path.exists():
        return None
    try:
        content = git_config_path.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r'\[remote "origin"\][^\[]*?url\s*=\s*(.+)', content, re.DOTALL)
        if not m:
            return None
        remote_url = m.group(1).strip()
        is_mine = (
            f"github.com/{github_username}/" in remote_url
            or f"github.com/{github_username.lower()}/" in remote_url
        )
        result = {"remote_url": remote_url, "is_mine": is_mine,
                  "clean": None, "all_pushed": None, "safe_to_delete": False}
        if is_mine:
            try:
                status = subprocess.run(
                    ["git", "-C", str(project_path), "status", "--porcelain"],
                    capture_output=True, text=True, timeout=10,
                )
                unpushed = subprocess.run(
                    ["git", "-C", str(project_path), "log", "origin/HEAD..HEAD", "--oneline"],
                    capture_output=True, text=True, timeout=10,
                )
                result["clean"] = not bool(status.stdout.strip())
                result["all_pushed"] = not bool(unpushed.stdout.strip())
                result["safe_to_delete"] = result["clean"] and result["all_pushed"]
            except (subprocess.TimeoutExpired, FileNotFoundError):
                pass
        return result
    except Exception:
        return None


# ---------------------------------------------------------------------------
# .lnk extraction
# ---------------------------------------------------------------------------

def _extract_lnk_target(path: Path) -> str | None:
    try:
        import LnkParse3  # type: ignore
        with open(path, "rb") as f:
            lnk = LnkParse3.lnk_file(f)
            info = lnk.get_json()
        return info.get("local_path") or (info.get("target") or {}).get("absolute_path")
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Main scan logic
# ---------------------------------------------------------------------------

def _scan_sources(
    source_dirs: list[Path],
    rules: dict,
    github_username: str,
    run_id: str,
    limit: int | None,
) -> list[dict]:
    skip_folders = set(rules.get("skip_list", {}).get("folders", []))
    skip_files = set(rules.get("skip_list", {}).get("filenames", []))
    project_markers = rules.get("project_root_markers", [])
    errors_log = logging.getLogger("errors")
    scanned_project_roots: set[str] = set()

    files: list[dict] = []

    for src in source_dirs:
        if not src.exists():
            logger.warning("Source dir does not exist: %s", src)
            continue
        logger.info("Scanning %s …", src)
        try:
            for item in src.rglob("*"):
                if limit and len(files) >= limit:
                    break

                # Skip if any ancestor folder is on the skip list
                if any(_skip_folder(part, skip_folders) for part in item.parts):
                    continue

                # Skip by filename
                if _skip_file(item.name, skip_files):
                    continue

                # Symlinks: log and skip
                if item.is_symlink():
                    errors_log.warning("skipped_symlink run=%s path=%s", run_id, item)
                    continue

                # Directories: only care about project roots
                if item.is_dir():
                    if str(item) in scanned_project_roots:
                        continue
                    is_proj, marker = _detect_project_root(item, project_markers)
                    if is_proj:
                        scanned_project_roots.add(str(item))
                        github_info = (
                            _check_github_info(item, github_username)
                            if (item / ".git").exists()
                            else None
                        )
                        files.append({
                            "path": str(item),
                            "original_name": item.name,
                            "is_directory": True,
                            "is_project_root": True,
                            "project_marker": marker,
                            "github_info": github_info,
                            "extension": "",
                            "size_bytes": None,
                            "created": None,
                            "modified": None,
                            "md5": None,
                            "sha256": None,
                            "content_hash": None,
                            "partial_hash": False,
                            "is_lnk": False,
                            "lnk_target": None,
                            "empty_file": False,
                            "hash_error": None,
                        })
                    continue

                # Skip files inside already-catalogued project roots
                if any(str(item).startswith(r + "\\") or str(item).startswith(r + "/")
                       for r in scanned_project_roots):
                    continue

                ext = item.suffix.lower()

                # .lnk shortcuts: classify without hashing
                if ext == ".lnk":
                    lnk_target = _extract_lnk_target(item)
                    try:
                        stat = item.stat()
                        size = stat.st_size
                        created = datetime.fromtimestamp(stat.st_ctime, tz=timezone.utc).isoformat()
                        modified = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
                    except Exception as e:
                        errors_log.warning("skipped_error run=%s path=%s error=%s", run_id, item, e)
                        continue
                    files.append({
                        "path": str(item),
                        "original_name": item.name,
                        "is_directory": False,
                        "is_project_root": False,
                        "project_marker": None,
                        "github_info": None,
                        "extension": ext,
                        "size_bytes": size,
                        "created": created,
                        "modified": modified,
                        "md5": None,
                        "sha256": None,
                        "content_hash": None,
                        "partial_hash": False,
                        "is_lnk": True,
                        "lnk_target": lnk_target,
                        "empty_file": False,
                        "hash_error": None,
                    })
                    continue

                # Get file metadata
                try:
                    stat = item.stat()
                    size = stat.st_size
                    created = datetime.fromtimestamp(stat.st_ctime, tz=timezone.utc).isoformat()
                    modified = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
                except PermissionError:
                    errors_log.warning("skipped_permission run=%s path=%s", run_id, item)
                    continue
                except Exception as e:
                    errors_log.warning("skipped_error run=%s path=%s error=%s", run_id, item, e)
                    continue

                # 0-byte files
                if size == 0:
                    files.append({
                        "path": str(item),
                        "original_name": item.name,
                        "is_directory": False,
                        "is_project_root": False,
                        "project_marker": None,
                        "github_info": None,
                        "extension": ext,
                        "size_bytes": 0,
                        "created": created,
                        "modified": modified,
                        "md5": None,
                        "sha256": None,
                        "content_hash": "empty",
                        "partial_hash": False,
                        "is_lnk": False,
                        "lnk_target": None,
                        "empty_file": True,
                        "hash_error": None,
                    })
                    continue

                # Hash computation
                try:
                    if _is_video(ext, rules) or _is_audio(ext, rules):
                        h = compute_partial_hash(item)
                    else:
                        h = compute_full_hash(item)
                    hash_error = None
                except PermissionError:
                    errors_log.warning("skipped_permission run=%s path=%s", run_id, item)
                    continue
                except Exception as e:
                    errors_log.warning("skipped_error run=%s path=%s error=%s", run_id, item, e)
                    h = {"md5": None, "sha256": None, "content_hash": None, "partial": False}
                    hash_error = str(e)

                files.append({
                    "path": str(item),
                    "original_name": item.name,
                    "is_directory": False,
                    "is_project_root": False,
                    "project_marker": None,
                    "github_info": None,
                    "extension": ext,
                    "size_bytes": size,
                    "created": created,
                    "modified": modified,
                    "md5": h.get("md5"),
                    "sha256": h.get("sha256"),
                    "content_hash": h.get("content_hash"),
                    "partial_hash": h.get("partial", False),
                    "is_lnk": False,
                    "lnk_target": None,
                    "empty_file": False,
                    "hash_error": hash_error,
                })

                if len(files) % 1000 == 0:
                    logger.info("  … %d files scanned", len(files))

        except PermissionError:
            errors_log.warning("skipped_permission run=%s path=%s", run_id, src)

    return files


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 1 – scan source directories")
    ap.add_argument("--sources", nargs="+", type=Path, help="Override source directories")
    ap.add_argument("--limit", type=int, help="Maximum files to scan (for testing)")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    config = load_config()
    rules = load_rules()

    # Determine run ID
    checkpoint_path = workspace / "checkpoint.json"
    if checkpoint_path.exists():
        try:
            cp = json.loads(checkpoint_path.read_text())
            run_id = cp.get("run_id") or str(uuid.uuid4())[:8]
        except Exception:
            run_id = str(uuid.uuid4())[:8]
    else:
        run_id = str(uuid.uuid4())[:8]

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    logger.info("Run ID: %s  |  Timestamp: %s", run_id, timestamp)

    checkpoint_path.write_text(json.dumps({
        "run_id": run_id, "timestamp": timestamp,
        "stage": "scan", "status": "running",
    }, indent=2))

    source_dirs = args.sources or get_source_dirs()
    github_username = get_github_username()
    logger.info("Sources: %s", [str(d) for d in source_dirs])

    files = _scan_sources(source_dirs, rules, github_username, run_id, args.limit)

    total_bytes = sum(f["size_bytes"] or 0 for f in files)
    logger.info(
        "Scan complete — %d files  |  %.2f GB  |  "
        "empty: %d  |  lnk: %d  |  projects: %d",
        len(files),
        total_bytes / (1024 ** 3),
        sum(1 for f in files if f["empty_file"]),
        sum(1 for f in files if f["is_lnk"]),
        sum(1 for f in files if f["is_project_root"]),
    )

    scan_file = workspace / f"scan_{run_id}.json"
    scan_file.write_text(
        json.dumps({
            "run_id": run_id,
            "timestamp": timestamp,
            "source_dirs": [str(d) for d in source_dirs],
            "total_files": len(files),
            "total_size_bytes": total_bytes,
            "files": files,
        }, indent=2, default=str),
        encoding="utf-8",
    )
    logger.info("Scan results → %s", scan_file)

    checkpoint_path.write_text(json.dumps({
        "run_id": run_id, "timestamp": timestamp,
        "stage": "scan_complete", "status": "done",
        "scan_file": str(scan_file),
        "total_files": len(files),
    }, indent=2))


if __name__ == "__main__":
    main()
