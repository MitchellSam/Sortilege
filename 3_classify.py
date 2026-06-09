from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 3: Four-tier classification cascade.

Tier 1 — Exact hash match in registry
Tier 2 — Rules engine (EXIF > filename patterns > extension > folder)
Tier 3 — Claude Haiku (metadata + first 500 chars of text)
Tier 4 — Claude (full text or image thumbnail)

Usage:
    python 3_classify.py [--run-id UUID] [--tier-max 2|3|4] [--sample N]

Output:
    Updates registry.db with classifications
    {workspace}/classify_{run_id}.json
    {workspace}/checkpoint.json (updated every 100 files)
"""

import argparse
import base64
import json
import logging
import math
import re
import sys
import time
from datetime import datetime
from io import BytesIO
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import (
    get_checkpoint_batch_size,
    get_confidence_thresholds,
    get_min_size_for_api,
    get_workspace_dir,
    load_config,
)
from lib.hashing import short_hash
from lib.logging_setup import setup_logging
from lib.registry import Registry

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def load_rules() -> dict:
    with open(Path(__file__).parent / "rules.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def _load_scan(workspace: Path, run_id: str) -> list[dict]:
    scan_file = workspace / f"scan_{run_id}.json"
    data = json.loads(scan_file.read_text(encoding="utf-8"))
    return data["files"]


def _load_dedupe(workspace: Path, run_id: str) -> dict:
    dedupe_file = workspace / f"dedupe_{run_id}.json"
    if dedupe_file.exists():
        return json.loads(dedupe_file.read_text(encoding="utf-8"))
    return {"canonical_for": {}, "dupe_type_for": {}, "exact_groups": {}}


def _human_size(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 ** 2:
        return f"{size_bytes / 1024:.1f} KB"
    if size_bytes < 1024 ** 3:
        return f"{size_bytes / (1024**2):.1f} MB"
    return f"{size_bytes / (1024**3):.2f} GB"


# ---------------------------------------------------------------------------
# Text extraction (Tier 3 / 4)
# ---------------------------------------------------------------------------

def extract_text(path: str, max_chars: int = 500) -> str:
    ext = Path(path).suffix.lower()
    try:
        if ext == ".pdf":
            from pypdf import PdfReader  # type: ignore
            reader = PdfReader(path)
            text = " ".join(page.extract_text() or "" for page in reader.pages[:5])
        elif ext in (".docx",):
            from docx import Document  # type: ignore
            doc = Document(path)
            text = " ".join(p.text for p in doc.paragraphs[:30])
        elif ext in (".xlsx", ".xls"):
            import openpyxl  # type: ignore
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            ws = wb.active
            rows = []
            for row in ws.iter_rows(max_row=10, values_only=True):
                rows.append(" ".join(str(c) for c in row if c is not None))
            text = " ".join(rows)
        elif ext in (".pptx",):
            from pptx import Presentation  # type: ignore
            prs = Presentation(path)
            parts = []
            for slide in prs.slides[:5]:
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        parts.append(shape.text_frame.text)
            text = " ".join(parts)
        elif ext in (".txt", ".md", ".csv", ".json", ".xml", ".log",
                     ".ini", ".cfg", ".yaml", ".yml", ".toml"):
            import chardet  # type: ignore
            raw = Path(path).read_bytes()[:8192]
            enc = chardet.detect(raw).get("encoding") or "utf-8"
            text = raw.decode(enc, errors="replace")
        else:
            return ""
        return text[:max_chars]
    except Exception:
        return ""


def _image_thumbnail_b64(path: str, max_px: int = 512) -> str | None:
    try:
        from PIL import Image  # type: ignore
        img = Image.open(path).convert("RGB")
        img.thumbnail((max_px, max_px))
        buf = BytesIO()
        img.save(buf, format="JPEG", quality=75)
        return base64.standard_b64encode(buf.getvalue()).decode()
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Tier 2: Rules engine
# ---------------------------------------------------------------------------

def _exif_signals(path: str, ext: str) -> dict:
    image_exts = {".jpg", ".jpeg", ".heic", ".tiff", ".tif", ".png", ".raw",
                  ".cr2", ".nef", ".arw", ".dng"}
    if ext not in image_exts:
        return {}
    try:
        from PIL import Image  # type: ignore
        from PIL.ExifTags import TAGS, GPSTAGS  # type: ignore
        img = Image.open(path)
        exif_data = img._getexif() or {}
        signals = {}
        for tag_id, val in exif_data.items():
            tag = TAGS.get(tag_id, tag_id)
            if tag == "DateTimeOriginal":
                signals["date"] = str(val)
            elif tag == "Make":
                signals["camera_make"] = str(val)
            elif tag == "Model":
                signals["camera_model"] = str(val)
            elif tag == "GPSInfo":
                gps = {}
                for k, v in val.items():
                    gps[GPSTAGS.get(k, k)] = v
                signals["gps_raw"] = gps
        return signals
    except Exception:
        return {}


def _match_patterns(text: str, patterns: list[str]) -> bool:
    for p in patterns:
        try:
            if re.search(p, text):
                return True
        except re.error:
            pass
    return False


def rules_classify(f: dict, rules: dict) -> tuple[str | None, str | None, float]:
    """Returns (category, subcategory, confidence) or (None, None, 0)."""
    ext = f["extension"].lower()
    path_lower = f["path"].lower()
    name = f["original_name"]
    name_lower = name.lower()

    # 1. EXIF signals (highest)
    exif = _exif_signals(f["path"], ext)
    if exif.get("camera_make") or exif.get("camera_model") or exif.get("date"):
        # Has camera metadata → personal photo
        return "photos", "family", 0.92

    # 2. Filename patterns
    fn_patterns = rules.get("filename_patterns", {})
    for category, subcats in fn_patterns.items():
        for subcat, patterns in subcats.items():
            if _match_patterns(name, patterns):
                return category, subcat, 0.90

    # 3. Extension map
    ext_map = rules.get("extension_map", {})
    best_cat, best_sub, best_conf = None, None, 0.0
    for category, subcats in ext_map.items():
        for subcat, exts_or_dict in subcats.items():
            if isinstance(exts_or_dict, dict):
                # Nested (e.g. code/scripts/python)
                for lang, lang_exts in exts_or_dict.items():
                    if ext in lang_exts:
                        return category, f"scripts/{lang}", 0.87
            elif ext in exts_or_dict:
                if best_conf < 0.86:
                    best_cat, best_sub, best_conf = category, subcat, 0.86

    if best_cat:
        return best_cat, best_sub, best_conf

    # 4. Folder path hint (weakest)
    folder_hints = {
        "desktop": ("documents", "general", 0.60),
        "downloads": ("documents", "general", 0.55),
        "pictures": ("photos", "general", 0.65),
        "photos": ("photos", "general", 0.65),
        "videos": ("media", "clips", 0.65),
        "music": ("media", "music", 0.65),
        "documents": ("documents", "general", 0.60),
    }
    for hint, result in folder_hints.items():
        if hint in path_lower:
            return result

    return None, None, 0.0


# ---------------------------------------------------------------------------
# Tier 3: Claude Haiku (metadata-only)
# ---------------------------------------------------------------------------

_HAIKU_MODEL = "claude-haiku-4-5-20251001"
_SONNET_MODEL = "claude-sonnet-4-6"

CLASSIFY_SYSTEM = """You are a file classification assistant. Given file metadata, classify the file into
a category and subcategory from this taxonomy:
- financial: taxes | invoices | pay_stubs | statements | spreadsheets
- documents: legal | career | medical | general | archives
- photos: family | screenshots | downloaded | wallpapers
- media: movies | music | tv | clips
- code: projects | scripts | snippets
- misc: executables | shortcuts | empty_files | unsorted

Reply ONLY with valid JSON matching this exact schema:
{"category": "...", "subcategory": "...", "confidence": 0.0, "notes": "..."}
confidence is a float 0.0–1.0. notes is one sentence."""


def _call_haiku(
    file_meta: dict,
    text_preview: str,
    api_logger: logging.Logger,
    cost_tracker: dict,
    config: dict,
) -> dict | None:
    try:
        import anthropic  # type: ignore
    except ImportError:
        logger.error("anthropic package not installed")
        return None

    client = anthropic.Anthropic()
    content = (
        f"Filename: {file_meta['original_name']}\n"
        f"Extension: {file_meta['extension']}\n"
        f"Size: {_human_size(file_meta.get('size_bytes') or 0)}\n"
        f"Created: {file_meta.get('created', 'unknown')}\n"
        f"Modified: {file_meta.get('modified', 'unknown')}\n"
        f"Path hint: {Path(file_meta['path']).parent.name}\n"
    )
    if text_preview:
        content += f"\nText preview:\n{text_preview[:500]}"

    t0 = time.time()
    try:
        msg = client.messages.create(
            model=_HAIKU_MODEL,
            max_tokens=256,
            system=CLASSIFY_SYSTEM,
            messages=[{"role": "user", "content": content}],
        )
        elapsed = time.time() - t0
        in_tok = msg.usage.input_tokens
        out_tok = msg.usage.output_tokens
        cost = in_tok * 0.00000025 + out_tok * 0.00000125  # Haiku pricing
        cost_tracker["total"] = cost_tracker.get("total", 0.0) + cost
        api_logger.info(
            "haiku file=%s in_tok=%d out_tok=%d cost=$%.5f elapsed=%.2fs",
            file_meta["original_name"], in_tok, out_tok, cost, elapsed,
        )
        text = msg.content[0].text.strip()
        # Extract JSON even if wrapped in markdown
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            return json.loads(m.group())
        return json.loads(text)
    except Exception as e:
        api_logger.warning("haiku_error file=%s error=%s", file_meta["original_name"], e)
        return None


# ---------------------------------------------------------------------------
# Tier 4: Deep AI (content + vision)
# ---------------------------------------------------------------------------

def _call_sonnet_vision(
    file_meta: dict,
    full_text: str,
    api_logger: logging.Logger,
    cost_tracker: dict,
) -> dict | None:
    try:
        import anthropic  # type: ignore
    except ImportError:
        return None

    client = anthropic.Anthropic()
    ext = file_meta["extension"].lower()
    image_exts = {".jpg", ".jpeg", ".png", ".gif", ".bmp", ".tiff", ".webp", ".heic"}
    is_image = ext in image_exts

    content_parts: list = []

    if is_image:
        b64 = _image_thumbnail_b64(file_meta["path"])
        if b64:
            content_parts.append({
                "type": "image",
                "source": {"type": "base64", "media_type": "image/jpeg", "data": b64},
            })

    meta_block = (
        f"Filename: {file_meta['original_name']}\n"
        f"Size: {_human_size(file_meta.get('size_bytes') or 0)}\n"
        f"Created: {file_meta.get('created', 'unknown')}\n"
    )
    if full_text:
        meta_block += f"\nFull text (truncated):\n{full_text[:3000]}"

    content_parts.append({"type": "text", "text": meta_block})

    t0 = time.time()
    try:
        msg = client.messages.create(
            model=_SONNET_MODEL,
            max_tokens=512,
            system=CLASSIFY_SYSTEM,
            messages=[{"role": "user", "content": content_parts}],
        )
        elapsed = time.time() - t0
        in_tok = msg.usage.input_tokens
        out_tok = msg.usage.output_tokens
        cost = in_tok * 0.000003 + out_tok * 0.000015  # Sonnet pricing
        cost_tracker["total"] = cost_tracker.get("total", 0.0) + cost
        api_logger.info(
            "sonnet file=%s in_tok=%d out_tok=%d cost=$%.5f elapsed=%.2fs",
            file_meta["original_name"], in_tok, out_tok, cost, elapsed,
        )
        text = msg.content[0].text.strip()
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            return json.loads(m.group())
        return json.loads(text)
    except Exception as e:
        api_logger.warning("sonnet_error file=%s error=%s", file_meta["original_name"], e)
        return None


# ---------------------------------------------------------------------------
# Classification orchestrator
# ---------------------------------------------------------------------------

def classify_file(
    f: dict,
    rules: dict,
    thresholds: dict,
    registry: Registry,
    tier_max: int,
    min_api_size: int,
    api_logger: logging.Logger,
    cost_tracker: dict,
    config: dict,
) -> dict:
    """Returns a classification dict for one file."""

    path = f["path"]
    content_hash = f.get("content_hash")

    # Pre-routed cases
    if f.get("empty_file"):
        return {
            "category": "misc", "subcategory": "empty_files",
            "confidence": 1.0, "tier": 1,
            "action": "manual", "notes": "0-byte file auto-routed.",
        }
    if f.get("is_lnk"):
        return {
            "category": "misc", "subcategory": "shortcuts",
            "confidence": 1.0, "tier": 2,
            "action": "manual", "notes": f"Windows shortcut. Target: {f.get('lnk_target')}",
        }
    if f.get("is_directory") and f.get("is_project_root"):
        gh = f.get("github_info") or {}
        if gh.get("is_mine") and gh.get("safe_to_delete"):
            return {
                "category": "code", "subcategory": "projects",
                "confidence": 0.95, "tier": 2,
                "action": "delete",
                "notes": f"GitHub-backed project ({gh.get('remote_url')}). Clean and fully pushed.",
            }
        return {
            "category": "code", "subcategory": "projects",
            "confidence": 0.85, "tier": 2,
            "action": "move",
            "notes": f"Project root (marker: {f.get('project_marker')}).",
        }

    # Tier 1: registry lookup
    if content_hash:
        existing = registry.get_classified(content_hash)
        if existing and existing.get("classification"):
            return {
                "category": existing["classification"],
                "subcategory": existing.get("subcategory", "general"),
                "confidence": float(existing.get("confidence") or 0.95),
                "tier": 1,
                "action": "move",
                "notes": "Inherited from prior run registry.",
            }
        if registry.is_destination_existing(content_hash):
            return {
                "category": "misc", "subcategory": "duplicates",
                "confidence": 1.0, "tier": 1,
                "action": "delete",
                "notes": "Already present in destination (destination_existing).",
            }

    # Tier 2: rules engine
    tier2_min = thresholds.get("tier2_min", 0.85)
    cat, sub, conf = rules_classify(f, rules)
    if cat and conf >= tier2_min:
        ext = f["extension"].lower()
        exec_exts = set(rules.get("extension_map", {}).get("misc", {}).get("executables", []))
        action = "manual" if ext in exec_exts else "move"
        return {
            "category": cat, "subcategory": sub or "general",
            "confidence": conf, "tier": 2,
            "action": action,
            "notes": f"Rules engine match (conf={conf:.0%}).",
        }

    if tier_max <= 2:
        if cat:
            return {
                "category": cat, "subcategory": sub or "general",
                "confidence": conf, "tier": 2,
                "action": "move",
                "notes": f"Rules engine (below threshold, tier-max=2).",
            }
        return {
            "category": "misc", "subcategory": "unsorted",
            "confidence": conf, "tier": 2,
            "action": "manual", "notes": "No rules match; tier-max=2.",
        }

    # Size gate: very small files stay in Tier 2
    size = f.get("size_bytes") or 0
    if size < min_api_size:
        return {
            "category": cat or "misc",
            "subcategory": sub or "unsorted",
            "confidence": max(conf, 0.5), "tier": 2,
            "action": "manual" if not cat else "move",
            "notes": "Below min_size_for_api; Tier 2 only.",
        }

    # Tier 3: Haiku
    tier3_min = thresholds.get("tier3_min", 0.80)
    cost_ceiling = config.get("api_cost_ceiling_usd", 10.0)
    if cost_tracker.get("total", 0) >= cost_ceiling:
        logger.warning("API cost ceiling reached ($%.2f). Stopping API calls.", cost_ceiling)
        return {
            "category": cat or "misc", "subcategory": sub or "unsorted",
            "confidence": conf, "tier": 2,
            "action": "manual", "notes": "API cost ceiling reached.",
        }

    text_preview = extract_text(path, max_chars=500)
    haiku_result = _call_haiku(f, text_preview, api_logger, cost_tracker, config)
    if haiku_result:
        h_conf = float(haiku_result.get("confidence", 0))
        if h_conf >= tier3_min:
            return {
                "category": haiku_result.get("category", "misc"),
                "subcategory": haiku_result.get("subcategory", "unsorted"),
                "confidence": h_conf, "tier": 3,
                "action": "move",
                "notes": haiku_result.get("notes", ""),
            }

    if tier_max <= 3:
        if haiku_result:
            return {
                "category": haiku_result.get("category", "misc"),
                "subcategory": haiku_result.get("subcategory", "unsorted"),
                "confidence": float(haiku_result.get("confidence", 0.5)), "tier": 3,
                "action": "move" if float(haiku_result.get("confidence", 0)) >= 0.5 else "manual",
                "notes": haiku_result.get("notes", "Below tier3 threshold; tier-max=3."),
            }
        return {
            "category": "misc", "subcategory": "unsorted",
            "confidence": 0.0, "tier": 3, "action": "manual",
            "notes": "Haiku returned no result; tier-max=3.",
        }

    # Tier 4: Deep AI
    if cost_tracker.get("total", 0) >= cost_ceiling:
        return {
            "category": cat or "misc", "subcategory": sub or "unsorted",
            "confidence": conf, "tier": 3, "action": "manual",
            "notes": "API cost ceiling reached before Tier 4.",
        }

    full_text = extract_text(path, max_chars=5000)
    sonnet_result = _call_sonnet_vision(f, full_text, api_logger, cost_tracker)
    tier4_min = thresholds.get("tier4_min", 0.70)
    if sonnet_result:
        s_conf = float(sonnet_result.get("confidence", 0))
        action = "move" if s_conf >= tier4_min else "manual"
        dest_sub = sonnet_result.get("subcategory", "unsorted")
        if s_conf < tier4_min:
            dest_sub = "unsorted"
        return {
            "category": sonnet_result.get("category", "misc"),
            "subcategory": dest_sub,
            "confidence": s_conf, "tier": 4,
            "action": action,
            "notes": sonnet_result.get("notes", ""),
        }

    return {
        "category": "misc", "subcategory": "unsorted",
        "confidence": 0.0, "tier": 4,
        "action": "manual", "notes": "All tiers exhausted; routed to misc/unsorted.",
    }


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 3 – classify files")
    ap.add_argument("--run-id", dest="run_id")
    ap.add_argument("--tier-max", dest="tier_max", type=int, default=4,
                    choices=[2, 3, 4])
    ap.add_argument("--sample", type=int, help="Classify only N files (for testing)")
    ap.add_argument("--resume", action="store_true", help="Resume from last checkpoint")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)
    api_logger = loggers["api"]

    config = load_config()
    rules = load_rules()
    thresholds = get_confidence_thresholds()
    min_api_size = get_min_size_for_api()
    batch_size = get_checkpoint_batch_size()

    cp_path = workspace / "checkpoint.json"
    run_id = args.run_id
    resume_idx = 0

    if not run_id and cp_path.exists():
        cp = json.loads(cp_path.read_text())
        run_id = cp.get("run_id")
        if args.resume:
            resume_idx = cp.get("classify_idx", 0)

    if not run_id:
        logger.error("No run ID. Run 1_scan.py first.")
        sys.exit(1)

    logger.info("Classifying run %s  tier_max=%d  resume_idx=%d",
                run_id, args.tier_max, resume_idx)

    files = _load_scan(workspace, run_id)
    dedupe = _load_dedupe(workspace, run_id)
    canonical_for = dedupe.get("canonical_for", {})
    dupe_type_for = dedupe.get("dupe_type_for", {})

    if args.sample:
        files = files[:args.sample]

    cost_tracker: dict = {"total": 0.0}
    results: list[dict] = []

    # Load prior results if resuming
    classify_file_path = workspace / f"classify_{run_id}.json"
    if args.resume and classify_file_path.exists():
        prior = json.loads(classify_file_path.read_text())
        results = prior.get("classifications", [])
        already_done = {r["path"] for r in results}
        files = [f for f in files if f["path"] not in already_done]
        logger.info("Resuming: %d already classified, %d remaining", len(results), len(files))

    with Registry(workspace) as registry:
        for idx, f in enumerate(files[resume_idx:], start=resume_idx):
            path = f["path"]

            # Files that are exact duplicates of another in this batch → inherit
            if path in canonical_for:
                canon_path = canonical_for[path]
                canon_files = [c for c in files if c["path"] == canon_path]
                dupe_t = dupe_type_for.get(path, "exact")
                results.append({
                    "path": path,
                    "category": "misc",
                    "subcategory": "duplicates",
                    "confidence": 1.0,
                    "tier": 1,
                    "action": "delete",
                    "dupe_of": canon_path,
                    "dupe_type": dupe_t,
                    "notes": f"Duplicate ({dupe_t}) of {canon_path}",
                })
                continue

            result = classify_file(
                f, rules, thresholds, registry, args.tier_max,
                min_api_size, api_logger, cost_tracker, config,
            )
            result["path"] = path
            result["dupe_of"] = None
            result["dupe_type"] = None
            results.append(result)

            # Register in registry
            content_hash = f.get("content_hash")
            if content_hash:
                registry.upsert(
                    content_hash=content_hash,
                    run_id=run_id,
                    md5=f.get("md5"),
                    sha256=f.get("sha256"),
                    original_path=path,
                )
                if result.get("category") and result["category"] != "misc":
                    registry.set_classification(
                        content_hash=content_hash,
                        classification=result["category"],
                        subcategory=result["subcategory"],
                        confidence=result["confidence"],
                        tier=result["tier"],
                        destination=f"{result['category']}/{result['subcategory']}",
                        proposed_name=f["original_name"],
                    )

            # Log to pipeline
            loggers["pipeline"].info(
                "run=%s file=%s tier=%d cat=%s/%s conf=%.2f action=%s",
                run_id, Path(path).name, result["tier"],
                result["category"], result["subcategory"],
                result["confidence"], result["action"],
            )

            # Checkpoint every batch_size files
            if (idx + 1) % batch_size == 0:
                _save_classify(classify_file_path, run_id, results, cost_tracker)
                cp = json.loads(cp_path.read_text()) if cp_path.exists() else {"run_id": run_id}
                cp["classify_idx"] = idx + 1
                cp["stage"] = "classifying"
                cp_path.write_text(json.dumps(cp, indent=2))
                logger.info(
                    "Checkpoint at %d/%d  |  API cost so far: $%.3f",
                    idx + 1, len(files), cost_tracker["total"],
                )

    _save_classify(classify_file_path, run_id, results, cost_tracker)
    logger.info(
        "Classification complete — %d files  |  total API cost: $%.3f",
        len(results), cost_tracker["total"],
    )

    cp = json.loads(cp_path.read_text()) if cp_path.exists() else {"run_id": run_id}
    cp["stage"] = "classify_complete"
    cp["classify_file"] = str(classify_file_path)
    cp["api_cost"] = cost_tracker["total"]
    cp_path.write_text(json.dumps(cp, indent=2))


def _save_classify(path: Path, run_id: str, results: list[dict], cost_tracker: dict) -> None:
    path.write_text(json.dumps({
        "run_id": run_id,
        "api_cost_usd": cost_tracker.get("total", 0.0),
        "classifications": results,
    }, indent=2, default=str), encoding="utf-8")


if __name__ == "__main__":
    main()
