from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 2: Deduplicate scanned files.

Groups:
  - Exact duplicates (same content_hash)
  - Image near-dupes (pHash ≤ threshold)
  - Document near-dupes (embedding cosine > threshold)
  - Media near-dupes (filename similarity after stripping resolution tokens)

Usage:
    python 2_dedupe.py [--run-id UUID]

Output:
    {workspace}/dedupe_{run_id}.json
"""

import argparse
import json
import logging
import re
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).parent))

from lib.config import get_workspace_dir, load_config
from lib.logging_setup import setup_logging

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def load_rules() -> dict:
    with open(Path(__file__).parent / "rules.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def _load_scan(workspace: Path, run_id: str) -> dict:
    scan_file = workspace / f"scan_{run_id}.json"
    if not scan_file.exists():
        raise FileNotFoundError(f"Scan file not found: {scan_file}")
    return json.loads(scan_file.read_text(encoding="utf-8"))


def _prestige_rank(path: str, prestige_list: list[str]) -> int:
    """Lower = more prestigious. Returns len(prestige_list) if not found."""
    for i, p in enumerate(prestige_list):
        if path.startswith(p):
            return i
    return len(prestige_list)


def _path_depth(path: str, output_drive: str) -> int:
    """Number of directory levels from output_drive root. Lower = shorter move."""
    return len(Path(path).parts)


def _select_canonical(group: list[dict], output_drive: str, prestige_list: list[str]) -> dict:
    """Choose the canonical copy: shortest move path (fewest directory levels),
    breaking ties by source prestige ranking."""
    return min(
        group,
        key=lambda f: (_path_depth(f["path"], output_drive),
                       _prestige_rank(f["path"], prestige_list)),
    )


# ---------------------------------------------------------------------------
# Exact-hash deduplication
# ---------------------------------------------------------------------------

def dedupe_exact(files: list[dict], output_drive: str, prestige_list: list[str]) -> dict:
    by_hash: dict[str, list[dict]] = {}
    for f in files:
        h = f.get("content_hash")
        if h and not f.get("empty_file") and not f.get("is_lnk") and not f.get("is_directory"):
            by_hash.setdefault(h, []).append(f)

    groups = {}
    for h, group in by_hash.items():
        if len(group) < 2:
            continue
        canonical = _select_canonical(group, output_drive, prestige_list)
        dupes = [f for f in group if f["path"] != canonical["path"]]
        groups[h] = {
            "canonical": canonical["path"],
            "duplicates": [d["path"] for d in dupes],
        }
    return groups


# ---------------------------------------------------------------------------
# Image pHash deduplication
# ---------------------------------------------------------------------------

def _compute_phash(path: str) -> object | None:
    try:
        import imagehash  # type: ignore
        from PIL import Image  # type: ignore
        img = Image.open(path)
        return imagehash.phash(img)
    except Exception:
        return None


def dedupe_phash(image_files: list[dict], threshold: int = 10) -> list[dict]:
    """Returns groups of visually similar images."""
    hashes: list[tuple[str, object]] = []
    for f in image_files:
        ph = _compute_phash(f["path"])
        if ph is not None:
            hashes.append((f["path"], ph))

    groups: list[dict] = []
    used: set[str] = set()
    for i, (path_a, hash_a) in enumerate(hashes):
        if path_a in used:
            continue
        cluster = [path_a]
        for path_b, hash_b in hashes[i + 1:]:
            if path_b in used:
                continue
            try:
                dist = hash_a - hash_b
            except Exception:
                continue
            if dist <= threshold:
                cluster.append(path_b)
                used.add(path_b)
        if len(cluster) > 1:
            used.add(path_a)
            groups.append({"paths": cluster, "type": "phash"})
    return groups


# ---------------------------------------------------------------------------
# Document near-dupe deduplication (embeddings)
# ---------------------------------------------------------------------------

NEAR_DUPE_EXEMPT = set()  # filled from rules at runtime


def _meaningful_discriminator(filename: str) -> bool:
    """True if filename contains a year, version number, or company-like token
    that makes near-dupe comparison unreliable."""
    stem = Path(filename).stem
    if re.search(r"\b(19|20)\d{2}\b", stem):
        return True
    if re.search(r"\bv\d+\b", stem, re.IGNORECASE):
        return True
    return False


def _extract_text_preview(path: str, max_chars: int = 2000) -> str:
    try:
        ext = Path(path).suffix.lower()
        if ext == ".pdf":
            from pypdf import PdfReader  # type: ignore
            reader = PdfReader(path)
            text = " ".join(
                page.extract_text() or "" for page in reader.pages[:3]
            )
        elif ext in (".docx", ".doc"):
            from docx import Document  # type: ignore
            doc = Document(path)
            text = " ".join(p.text for p in doc.paragraphs[:20])
        elif ext in (".txt", ".md", ".csv"):
            import chardet  # type: ignore
            raw = Path(path).read_bytes()[:8192]
            enc = chardet.detect(raw).get("encoding") or "utf-8"
            text = raw.decode(enc, errors="replace")
        else:
            return ""
        return text[:max_chars]
    except Exception:
        return ""


def dedupe_near_dupe_docs(
    doc_files: list[dict],
    threshold: float = 0.75,
    exempt_categories: set[str] | None = None,
) -> list[dict]:
    """Returns groups of near-duplicate documents using sentence-transformers."""
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore
        import numpy as np  # type: ignore
    except ImportError:
        logger.warning("sentence-transformers not installed; skipping near-dupe doc analysis")
        return []

    eligible = [
        f for f in doc_files
        if not _meaningful_discriminator(f["original_name"])
        and not (exempt_categories and _file_in_exempt(f, exempt_categories))
    ]
    if len(eligible) < 2:
        return []

    texts = [_extract_text_preview(f["path"]) for f in eligible]
    # Skip files with no extractable text
    pairs = [(f, t) for f, t in zip(eligible, texts) if t.strip()]
    if len(pairs) < 2:
        return []

    files_with_text, texts_clean = zip(*pairs)
    logger.info("Computing embeddings for %d documents …", len(texts_clean))
    model = SentenceTransformer("all-MiniLM-L6-v2")
    embeddings = model.encode(list(texts_clean), show_progress_bar=False)

    groups: list[dict] = []
    used: set[str] = set()
    n = len(files_with_text)
    for i in range(n):
        if files_with_text[i]["path"] in used:
            continue
        cluster = [files_with_text[i]["path"]]
        for j in range(i + 1, n):
            if files_with_text[j]["path"] in used:
                continue
            cos = float(np.dot(embeddings[i], embeddings[j]) /
                        (np.linalg.norm(embeddings[i]) * np.linalg.norm(embeddings[j]) + 1e-9))
            if cos >= threshold:
                cluster.append(files_with_text[j]["path"])
                used.add(files_with_text[j]["path"])
        if len(cluster) > 1:
            used.add(files_with_text[i]["path"])
            groups.append({"paths": cluster, "type": "near_dupe", "max_similarity": None})
    return groups


def _file_in_exempt(f: dict, exempt: set[str]) -> bool:
    """Check if a file's pre-classification category is in the exempt set."""
    # We don't have classification yet at dedupe time, so we can only guess
    # from path heuristics. This is a best-effort check.
    path_lower = f["path"].lower()
    for ex in exempt:
        parts = ex.split("/")
        if all(p in path_lower for p in parts):
            return True
    return False


# ---------------------------------------------------------------------------
# Media near-dupe (filename similarity)
# ---------------------------------------------------------------------------

def _strip_resolution_tokens(stem: str, tokens: list[str]) -> str:
    result = stem
    for tok in tokens:
        result = re.sub(re.escape(tok), "", result, flags=re.IGNORECASE)
    return result.strip("._- ")


def dedupe_media_filename(media_files: list[dict], resolution_tokens: list[str]) -> list[dict]:
    """Group media files whose stems match after stripping resolution tokens."""
    normalized: list[tuple[str, str]] = []
    for f in media_files:
        stem = Path(f["path"]).stem
        norm = _strip_resolution_tokens(stem, resolution_tokens)
        normalized.append((f["path"], norm.lower()))

    groups: list[dict] = []
    used: set[str] = set()
    for i, (path_a, norm_a) in enumerate(normalized):
        if path_a in used or not norm_a:
            continue
        cluster = [path_a]
        for path_b, norm_b in normalized[i + 1:]:
            if path_b in used:
                continue
            if norm_a == norm_b:
                cluster.append(path_b)
                used.add(path_b)
        if len(cluster) > 1:
            used.add(path_a)
            groups.append({"paths": cluster, "type": "media_filename"})
    return groups


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 2 – deduplicate scanned files")
    ap.add_argument("--run-id", dest="run_id", help="Override run ID from checkpoint")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    setup_logging(workspace)

    config = load_config()
    rules = load_rules()

    # Resolve run ID
    run_id = args.run_id
    if not run_id:
        cp_path = workspace / "checkpoint.json"
        if cp_path.exists():
            run_id = json.loads(cp_path.read_text()).get("run_id")
    if not run_id:
        logger.error("No run ID found. Run 1_scan.py first.")
        sys.exit(1)

    logger.info("Deduplication for run %s", run_id)
    scan = _load_scan(workspace, run_id)
    files = scan["files"]

    prestige_list = config.get("source_prestige_ranking", [])
    output_drive = config.get("output_drive", "")
    near_dupe_threshold = config.get("near_dupe_similarity_threshold", 0.75)
    exempt_categories = set(rules.get("near_dupe_exempt_categories", []))
    image_exts = set(rules.get("image_extensions", []))
    video_exts = set(rules.get("video_extensions", []))
    audio_exts = set(rules.get("audio_extensions", []))
    resolution_tokens = rules.get("resolution_tokens", [])

    doc_exts = {".pdf", ".docx", ".doc", ".txt", ".md"}

    # --- Exact deduplication ---
    logger.info("Computing exact hash groups …")
    exact_groups = dedupe_exact(files, output_drive, prestige_list)
    logger.info("  Exact dupe groups: %d", len(exact_groups))

    # --- pHash for images ---
    image_files = [f for f in files if f["extension"] in image_exts and not f.get("empty_file")]
    phash_groups: list[dict] = []
    if image_files:
        logger.info("Computing pHash for %d images …", len(image_files))
        phash_groups = dedupe_phash(image_files)
        logger.info("  pHash near-dupe groups: %d", len(phash_groups))

    # --- Near-dupe for documents ---
    doc_files = [f for f in files if f["extension"] in doc_exts and not f.get("empty_file")]
    near_dupe_groups: list[dict] = []
    if doc_files:
        logger.info("Computing near-dupe embeddings for %d documents …", len(doc_files))
        near_dupe_groups = dedupe_near_dupe_docs(
            doc_files, threshold=near_dupe_threshold, exempt_categories=exempt_categories
        )
        logger.info("  Document near-dupe groups: %d", len(near_dupe_groups))

    # --- Media filename near-dupe ---
    media_files = [
        f for f in files
        if f["extension"] in video_exts and not f.get("empty_file")
    ]
    media_groups: list[dict] = []
    if media_files:
        logger.info("Computing media filename near-dupes for %d video files …", len(media_files))
        media_groups = dedupe_media_filename(media_files, resolution_tokens)
        logger.info("  Media near-dupe groups: %d", len(media_groups))

    # --- Build lookup maps ---
    # canonical_for[path] = canonical_path
    canonical_for: dict[str, str] = {}
    dupe_type_for: dict[str, str] = {}  # "exact", "phash", "near_dupe", "media"
    canonical_paths: set[str] = set()

    for h, g in exact_groups.items():
        canonical_paths.add(g["canonical"])
        for d in g["duplicates"]:
            canonical_for[d] = g["canonical"]
            dupe_type_for[d] = "exact"

    for group in phash_groups + near_dupe_groups + media_groups:
        paths = group["paths"]
        canonical = paths[0]  # first = canonical (largest file for media chosen in manifest stage)
        canonical_paths.add(canonical)
        for p in paths[1:]:
            if p not in canonical_for:
                canonical_for[p] = canonical
                dupe_type_for[p] = group["type"]

    output = {
        "run_id": run_id,
        "exact_groups": exact_groups,
        "phash_groups": phash_groups,
        "near_dupe_groups": near_dupe_groups,
        "media_groups": media_groups,
        "canonical_for": canonical_for,
        "dupe_type_for": dupe_type_for,
    }

    out_file = workspace / f"dedupe_{run_id}.json"
    out_file.write_text(json.dumps(output, indent=2, default=str), encoding="utf-8")
    logger.info("Dedupe results → %s", out_file)

    # Update checkpoint
    cp_path = workspace / "checkpoint.json"
    if cp_path.exists():
        cp = json.loads(cp_path.read_text())
    else:
        cp = {"run_id": run_id}
    cp["stage"] = "dedupe_complete"
    cp["dedupe_file"] = str(out_file)
    cp_path.write_text(json.dumps(cp, indent=2))


if __name__ == "__main__":
    main()
