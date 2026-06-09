from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 0: Index E:\\organized\\ before every run after the first.

- Walks output_drive recursively
- Hashes every file, registers with destination_existing=True in registry.db
- Loads real folder tree into taxonomy_registry.json as ground-truth baseline

Usage:
    python 0_index_destination.py
"""

import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import get_output_dir, get_workspace_dir
from lib.hashing import compute_full_hash, compute_partial_hash
from lib.logging_setup import setup_logging
from lib.registry import Registry

logger = logging.getLogger(__name__)

PARTIAL_EXTS = None  # loaded from rules


def load_partial_exts() -> tuple[set, set]:
    import yaml
    with open(Path(__file__).parent / "rules.yaml", encoding="utf-8") as f:
        rules = yaml.safe_load(f)
    return (
        set(rules.get("video_extensions", [])),
        set(rules.get("audio_extensions", [])),
    )


def main() -> None:
    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    output_dir = get_output_dir()
    if not output_dir.exists():
        logger.info("Output drive %s does not exist yet. Nothing to index.", output_dir)
        return

    video_exts, audio_exts = load_partial_exts()
    run_id = "index_dest"

    logger.info("Indexing destination: %s", output_dir)

    with Registry(workspace) as registry:
        hashed = 0
        folder_paths: set[str] = set()

        for item in output_dir.rglob("*"):
            if item.is_dir():
                # Collect real folder tree (relative to output_drive root)
                rel = item.relative_to(output_dir)
                folder_paths.add(str(rel).replace("\\", "/"))
                continue
            if item.is_symlink():
                continue
            try:
                ext = item.suffix.lower()
                if ext in video_exts or ext in audio_exts:
                    h = compute_partial_hash(item)
                else:
                    h = compute_full_hash(item)
            except Exception as e:
                logging.getLogger("errors").warning(
                    "skipped_error run=%s path=%s error=%s", run_id, item, e
                )
                continue

            registry.upsert(
                content_hash=h["content_hash"],
                run_id=run_id,
                md5=h["md5"],
                sha256=h["sha256"],
                original_path=str(item),
                destination_existing=True,
            )
            hashed += 1
            if hashed % 1000 == 0:
                logger.info("  … %d destination files indexed", hashed)

    logger.info("Indexed %d destination files", hashed)

    # Update taxonomy_registry.json with real folder structure
    tax_file = workspace / "taxonomy_registry.json"
    if tax_file.exists():
        tax = json.loads(tax_file.read_text(encoding="utf-8"))
    else:
        tax = {"paths": []}

    existing = set(tax.get("paths", []))
    existing.update(folder_paths)
    tax["paths"] = sorted(existing)
    tax["destination_indexed_at"] = datetime.now(tz=timezone.utc).isoformat()
    tax_file.write_text(json.dumps(tax, indent=2), encoding="utf-8")
    logger.info("Taxonomy registry updated with %d folders", len(folder_paths))


if __name__ == "__main__":
    main()
