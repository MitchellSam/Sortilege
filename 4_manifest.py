from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 4: Build the proposed-actions manifest.

- Applies renaming logic (keep / normalize / generate)
- Detects filename collisions and appends 4-char hash suffix
- Adds GPS prefix to camera photos via reverse_geocoder
- Writes manifest_{timestamp}_{run_id}.json to workspace
- Updates taxonomy_registry.json

Usage:
    python 4_manifest.py [--run-id UUID]
"""

import json
import logging
import re
import sys
import uuid
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import get_workspace_dir, load_config
from lib.hashing import short_hash
from lib.logging_setup import setup_logging

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def load_rules() -> dict:
    with open(Path(__file__).parent / "rules.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def _human_size(size_bytes: int | None) -> str:
    if size_bytes is None:
        return "?"
    for unit, thresh in [("GB", 1024**3), ("MB", 1024**2), ("KB", 1024)]:
        if size_bytes >= thresh:
            return f"{size_bytes / thresh:.1f} {unit}"
    return f"{size_bytes} B"


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# Renaming logic
# ---------------------------------------------------------------------------

def _has_meaningful_token(stem: str, noise_tokens: list[str]) -> bool:
    """True if stem has at least one dictionary word ≥4 chars, proper noun,
    year (1990–present), or known abbreviation after stripping noise."""
    clean = stem.lower()
    for tok in noise_tokens:
        clean = re.sub(r"\b" + re.escape(tok.lower()) + r"\b", "", clean)
    clean = re.sub(r"[^a-z0-9]", " ", clean).strip()
    if re.search(r"\b(19[9]\d|20[0-9]{2})\b", clean):
        return True
    if re.search(r"\b(1040|w2|ssn|dba|llc|inc|corp)\b", clean):
        return True
    words = [w for w in clean.split() if len(w) >= 4]
    if words:
        return True
    return False


def to_snake_case(name: str) -> str:
    """Convert filename stem to snake_case."""
    stem = Path(name).stem
    ext = Path(name).suffix
    s = re.sub(r"[\s\-]+", "_", stem)
    s = re.sub(r"[^a-zA-Z0-9_]", "", s)
    s = re.sub(r"_+", "_", s)
    s = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", s)
    s = re.sub(r"([a-z\d])([A-Z])", r"\1_\2", s)
    s = s.lower().strip("_")
    return s + ext.lower()


def _decide_rename_mode(
    original_name: str, noise_tokens: list[str]
) -> str:
    stem = Path(original_name).stem
    clean_stem = re.sub(r"[_\-\s\.()\[\]]+", " ", stem).strip()

    # Gibberish / noise-only → generate
    if not _has_meaningful_token(stem, noise_tokens):
        return "generate"

    # Already snake_case → keep
    if re.match(r"^[a-z0-9]+(_[a-z0-9]+)*$", stem):
        return "keep"

    return "normalize"


def generate_name(f: dict, classification: dict) -> str:
    cat = classification.get("category", "misc")
    sub = classification.get("subcategory", "general")
    ext = Path(f["path"]).suffix.lower()
    # Use category/subcategory + short hash as a generated name
    h = short_hash(f.get("content_hash") or uuid.uuid4().hex, 6)
    return f"{cat}_{sub}_{h}{ext}"


# ---------------------------------------------------------------------------
# GPS / camera prefix
# ---------------------------------------------------------------------------

def _parse_exif_date(path: str) -> tuple[str | None, str | None]:
    """Returns (year, month_str) from EXIF if available."""
    try:
        from PIL import Image  # type: ignore
        from PIL.ExifTags import TAGS  # type: ignore
        img = Image.open(path)
        exif = img._getexif() or {}
        for tag_id, val in exif.items():
            if TAGS.get(tag_id) == "DateTimeOriginal":
                # Format: "YYYY:MM:DD HH:MM:SS"
                parts = str(val).split(":")
                if len(parts) >= 2:
                    return parts[0], parts[1].zfill(2)
    except Exception:
        pass
    return None, None


def _parse_exif_gps(path: str) -> tuple[float | None, float | None]:
    try:
        from PIL import Image  # type: ignore
        from PIL.ExifTags import TAGS, GPSTAGS  # type: ignore
        img = Image.open(path)
        exif = img._getexif() or {}
        for tag_id, val in exif.items():
            if TAGS.get(tag_id) == "GPSInfo":
                gps = {GPSTAGS.get(k, k): v for k, v in val.items()}

                def dms_to_dd(dms, ref):
                    d, m, s = dms
                    dd = float(d) + float(m) / 60 + float(s) / 3600
                    if ref in ("S", "W"):
                        dd = -dd
                    return dd

                lat = dms_to_dd(gps["GPSLatitude"], gps.get("GPSLatitudeRef", "N"))
                lon = dms_to_dd(gps["GPSLongitude"], gps.get("GPSLongitudeRef", "E"))
                return lat, lon
    except Exception:
        pass
    return None, None


def _reverse_geocode(lat: float, lon: float) -> str | None:
    try:
        import reverse_geocoder as rg  # type: ignore
        results = rg.search((lat, lon), verbose=False)
        if results:
            r = results[0]
            city = re.sub(r"[^a-z0-9]", "", r.get("name", "").lower())
            return city or None
    except Exception:
        pass
    return None


def camera_prefix(f: dict) -> str:
    """Generate camera-style prefix: [location_][YYYY_MM_]original_name"""
    path = f["path"]
    stem = Path(path).stem
    ext = Path(path).suffix.lower()

    year, month = _parse_exif_date(path)
    lat, lon = _parse_exif_gps(path)

    location = None
    if lat is not None and lon is not None:
        location = _reverse_geocode(lat, lon)

    parts = []
    if location:
        parts.append(location)
    if year and month:
        parts.append(f"{year}_{month}")
    elif year:
        parts.append(year)
    elif not parts:
        # Try parent folder name as hint
        parent = Path(path).parent.name
        if re.search(r"(19|20)\d{2}", parent):
            parts.append(re.search(r"(19|20)\d{2}", parent).group())

    if parts:
        return "_".join(parts) + "_" + stem + ext
    return stem + ext


# ---------------------------------------------------------------------------
# Collision detection
# ---------------------------------------------------------------------------

def build_proposed_name(
    f: dict,
    classification: dict,
    rename_mode: str,
    rules: dict,
    dest_names: dict[str, set],  # destination → set of proposed names
) -> tuple[str, bool]:
    """Returns (final_proposed_name, collision_resolved)."""
    ext = Path(f["path"]).suffix.lower()
    noise_tokens = rules.get("noise_tokens", [])

    if rename_mode == "generate":
        # Check if it's a camera file
        cam_patterns = rules.get("camera_patterns", [])
        stem = Path(f["path"]).stem
        is_camera = any(re.match(p, stem) for p in cam_patterns)
        if is_camera and classification.get("category") == "photos":
            proposed = camera_prefix(f)
        else:
            proposed = generate_name(f, classification)
    elif rename_mode == "normalize":
        proposed = to_snake_case(Path(f["path"]).name)
    else:  # keep
        proposed = Path(f["path"]).name

    dest = f"{classification['category']}/{classification.get('subcategory', 'general')}"
    existing = dest_names.setdefault(dest, set())

    collision = proposed in existing
    if collision:
        # Append 4-char content hash suffix
        h = short_hash(f.get("content_hash") or uuid.uuid4().hex, 4)
        stem_p = Path(proposed).stem
        ext_p = Path(proposed).suffix
        proposed = f"{stem_p}_{h}{ext_p}"
        collision = True

    existing.add(proposed)
    return proposed, collision


# ---------------------------------------------------------------------------
# Taxonomy registry
# ---------------------------------------------------------------------------

def update_taxonomy(workspace: Path, new_paths: set[str]) -> dict:
    tax_file = workspace / "taxonomy_registry.json"
    if tax_file.exists():
        registry = json.loads(tax_file.read_text(encoding="utf-8"))
    else:
        registry = {"paths": [], "created_at": datetime.now().isoformat()}

    existing_set = set(registry.get("paths", []))
    for p in new_paths:
        existing_set.add(p)
    registry["paths"] = sorted(existing_set)
    registry["updated_at"] = datetime.now().isoformat()

    tax_file.write_text(json.dumps(registry, indent=2), encoding="utf-8")
    return registry


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    import argparse
    ap = argparse.ArgumentParser(description="Stage 4 – build manifest")
    ap.add_argument("--run-id", dest="run_id")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    config = load_config()
    rules = load_rules()

    cp_path = workspace / "checkpoint.json"
    run_id = args.run_id
    if not run_id and cp_path.exists():
        run_id = json.loads(cp_path.read_text()).get("run_id")
    if not run_id:
        logger.error("No run ID. Run previous stages first.")
        sys.exit(1)

    logger.info("Building manifest for run %s", run_id)

    scan_data = _load_json(workspace / f"scan_{run_id}.json")
    classify_path = workspace / f"classify_{run_id}.json"
    if not classify_path.exists():
        logger.error("classify_%s.json not found. Run 3_classify.py first.", run_id)
        sys.exit(1)
    classify_data = _load_json(classify_path)

    files_by_path = {f["path"]: f for f in scan_data["files"]}
    class_by_path = {c["path"]: c for c in classify_data["classifications"]}

    noise_tokens = rules.get("noise_tokens", [])
    noise_tokens_lower = [t.lower() for t in noise_tokens]
    dest_names: dict[str, set] = {}
    new_tax_paths: set[str] = set()
    branch_counts: defaultdict = defaultdict(int)

    manifest_files = []
    file_id = 1

    for path, f in files_by_path.items():
        cl = class_by_path.get(path)
        if not cl:
            # Unclassified: route to misc/unsorted
            cl = {
                "category": "misc", "subcategory": "unsorted",
                "confidence": 0.0, "tier": 0, "action": "manual",
                "notes": "Not classified in this run.",
                "dupe_of": None, "dupe_type": None,
            }

        category = cl.get("category", "misc")
        subcategory = cl.get("subcategory", "unsorted") or "unsorted"
        action = cl.get("action", "move")
        confidence = float(cl.get("confidence") or 0)
        tier = int(cl.get("tier") or 0)
        notes = cl.get("notes") or ""
        dupe_of = cl.get("dupe_of")
        dupe_type = cl.get("dupe_type")

        original_name = f.get("original_name") or Path(path).name

        # Determine rename mode
        if f.get("empty_file") or f.get("is_lnk") or f.get("is_directory"):
            rename_mode = "keep"
        elif dupe_of or action == "delete":
            rename_mode = "keep"
        else:
            rename_mode = _decide_rename_mode(original_name, noise_tokens_lower)

        # Build proposed name
        proposed_name, collision = build_proposed_name(
            f, cl, rename_mode, rules, dest_names
        )

        renamed = proposed_name.lower() != original_name.lower()

        # Destination path
        if action == "delete" or dupe_of:
            destination = "_duplicates"
        else:
            destination = f"{category}/{subcategory}"
            new_tax_paths.add(destination)
            branch_counts[destination] += 1

        # Needs attention?
        needs_attention = (
            action == "delete"
            or action == "manual"
            or confidence < 0.60
            or subcategory in ("unsorted", "executables", "shortcuts", "empty_files")
        )

        # Near-dupe group label
        near_dupe_group = None
        if dupe_type and dupe_type not in ("exact", "destination"):
            near_dupe_group = Path(dupe_of).stem[:20] if dupe_of else None

        file_type = f["extension"].lstrip(".").upper() if f.get("extension") else "?"
        if f.get("is_directory"):
            file_type = "FOLDER"

        entry = {
            "id": f"f{file_id}",
            "original_path": path,
            "original_name": original_name,
            "proposed_name": proposed_name,
            "destination": destination,
            "category": category,
            "subcategory": subcategory,
            "confidence": round(confidence * 100) if confidence <= 1.0 else int(confidence),
            "tier": tier,
            "action": action,
            "status": "pending",
            "renamed": renamed,
            "rename_mode": rename_mode,
            "size_bytes": f.get("size_bytes"),
            "size": _human_size(f.get("size_bytes")),
            "type": file_type,
            "created": (f.get("created") or "")[:10],
            "modified": (f.get("modified") or "")[:10],
            "notes": notes,
            "manual": action == "manual",
            "needs_attention": needs_attention,
            "is_image": f["extension"].lower() in set(rules.get("image_extensions", [])),
            "gps": None,
            "dupe_of": Path(dupe_of).name if dupe_of else None,
            "dupe_type": dupe_type,
            "exact": dupe_type == "exact",
            "hash": f"sha256:{f.get('sha256', '')[:8]}…" if f.get("sha256") else None,
            "github_backed": bool((f.get("github_info") or {}).get("is_mine")),
            "repo": ((f.get("github_info") or {}).get("remote_url") or "").replace(
                "git@github.com:", "github.com/").replace(".git", ""),
            "lnk_target": f.get("lnk_target"),
            "empty_file": f.get("empty_file", False),
            "collision": collision,
            "near_dupe_group": near_dupe_group,
        }
        manifest_files.append(entry)
        file_id += 1

    # Apply new-branch thresholds
    thresholds = config.get("new_branch_thresholds", {
        "pending_review": 1, "requires_approval": 3, "auto_create": 10
    })
    for entry in manifest_files:
        dest = entry["destination"]
        count = branch_counts.get(dest, 0)
        if count < thresholds.get("pending_review", 1):
            entry["destination"] = "misc/unsorted"
            entry["notes"] += " [New branch below threshold — routed to unsorted]"
        elif count < thresholds.get("requires_approval", 3):
            entry["notes"] += " [New branch: requires approval]"

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    manifest_name = f"manifest_{timestamp}_{run_id}.json"
    manifest_path = workspace / manifest_name

    total_size = sum(e.get("size_bytes") or 0 for e in manifest_files)
    dup_size = sum(e.get("size_bytes") or 0 for e in manifest_files if e["action"] == "delete")

    manifest = {
        "run_id": run_id,
        "timestamp": timestamp,
        "source_dirs": scan_data.get("source_dirs", []),
        "scanned_total": scan_data.get("total_files", 0),
        "scanned_size_bytes": total_size,
        "api_cost_usd": classify_data.get("api_cost_usd", 0.0),
        "recoverable_bytes": dup_size,
        "files": manifest_files,
    }

    manifest_path.write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")
    logger.info("Manifest → %s  (%d files)", manifest_path, len(manifest_files))

    update_taxonomy(workspace, new_tax_paths)

    cp = json.loads(cp_path.read_text()) if cp_path.exists() else {"run_id": run_id}
    cp["stage"] = "manifest_complete"
    cp["manifest_file"] = str(manifest_path)
    cp_path.write_text(json.dumps(cp, indent=2))


if __name__ == "__main__":
    main()
