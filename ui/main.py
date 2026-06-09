from __future__ import annotations
"""
FastAPI backend for the Sortilege Review UI.

Serves the React frontend at http://localhost:8000
and exposes a JSON API at /api/

Usage:
    cd ui
    uvicorn main:app --reload --port 8000

Or from project root:
    python -m uvicorn ui.main:app --reload --port 8000
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).parent.parent))

from lib.config import get_workspace_dir, load_config, reload_config, save_config

app = FastAPI(title="Sortilege")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

FRONTEND_DIR = Path(__file__).parent / "frontend"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _workspace() -> Path:
    return get_workspace_dir()


def _list_manifests() -> list[dict]:
    ws = _workspace()
    manifests = sorted(ws.glob("manifest_*.json"), reverse=True)
    result = []
    for i, m in enumerate(manifests):
        try:
            data = json.loads(m.read_text(encoding="utf-8"))
        except Exception:
            continue
        total_files = len(data.get("files", []))
        source_dirs = data.get("source_dirs", [])
        note = " · ".join(Path(d).name for d in source_dirs[:3])
        result.append({
            "id": data.get("run_id", m.stem),
            "run": f"Run {len(manifests) - i}",
            "ts": data.get("timestamp", "")[:16].replace("_", " "),
            "files": total_files,
            "note": note,
            "path": str(m),
        })
    return result


def _load_manifest(manifest_id: str) -> dict:
    ws = _workspace()
    matches = list(ws.glob(f"manifest_*_{manifest_id}.json"))
    if not matches:
        # Try by filename prefix
        matches = list(ws.glob(f"manifest_{manifest_id}*.json"))
    if not matches:
        raise HTTPException(status_code=404, detail=f"Manifest {manifest_id} not found")
    return json.loads(matches[0].read_text(encoding="utf-8")), matches[0]


def _save_manifest(manifest: dict, path: Path) -> None:
    path.write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")


def _human_size(size_bytes: int | None) -> str:
    if size_bytes is None:
        return "?"
    for unit, thresh in [("GB", 1024**3), ("MB", 1024**2), ("KB", 1024)]:
        if size_bytes >= thresh:
            return f"{size_bytes / thresh:.1f} {unit}"
    return f"{size_bytes} B"


def _format_file_row(f: dict) -> dict:
    """Convert manifest entry to UI-compatible row format."""
    conf = f.get("confidence", 0)
    if isinstance(conf, float) and conf <= 1.0:
        conf = round(conf * 100)
    conf = int(conf)

    icon_map = {
        "PDF": "file-text", "DOCX": "file-text", "DOC": "file-text", "TXT": "file-text",
        "JPG": "image", "JPEG": "image", "PNG": "image", "GIF": "image",
        "MKV": "film", "MP4": "film", "MOV": "film", "MP3": "film", "WAV": "film",
        "ZIP": "archive", "RAR": "archive",
        "PY": "code", "JS": "code", "TS": "code", "FOLDER": "folder",
        "MSI": "package", "EXE": "package", "LNK": "git", "DAT": "file",
        "XLSX": "file-text", "XLS": "file-text",
    }
    file_type = (f.get("type") or "").upper()
    icon = icon_map.get(file_type, "file")

    original_path = f.get("original_path", "")
    original_name = f.get("original_name") or Path(original_path).name

    needs_attention = (
        f.get("action") == "delete"
        or f.get("manual", False)
        or conf < 60
        or (f.get("subcategory") or "") in ("unsorted", "executables", "shortcuts", "empty_files")
        or f.get("needs_attention", False)
    )

    return {
        "id": f.get("id", ""),
        "originalPath": original_path,
        "originalName": original_name,
        "proposedName": f.get("proposed_name", original_name),
        "destination": f.get("destination", "misc/unsorted"),
        "category": f.get("category", "misc"),
        "subcategory": f.get("subcategory", "unsorted"),
        "confidence": conf,
        "tier": f.get("tier", 0),
        "action": f.get("action", "manual"),
        "status": f.get("status", "pending"),
        "renamed": f.get("renamed", False),
        "renameMode": f.get("rename_mode", "keep"),
        "size": f.get("size") or _human_size(f.get("size_bytes")),
        "type": file_type,
        "created": (f.get("created") or "")[:10],
        "modified": (f.get("modified") or "")[:10],
        "notes": f.get("notes", ""),
        "manual": f.get("manual", False),
        "needsAttention": needs_attention,
        "isImage": f.get("is_image", False),
        "gps": f.get("gps"),
        "dupeOf": f.get("dupe_of"),
        "dupeType": f.get("dupe_type"),
        "exact": f.get("exact", False),
        "hash": f.get("hash"),
        "githubBacked": f.get("github_backed", False),
        "repo": f.get("repo", ""),
        "lnkTarget": f.get("lnk_target"),
        "emptyFile": f.get("empty_file", False),
        "collision": f.get("collision", False),
        "nearDupeGroup": f.get("near_dupe_group"),
        "icon": icon,
    }


def _build_categories(files: list[dict]) -> list[dict]:
    cat_colors = {
        "financial": "var(--cat-financial)", "documents": "var(--cat-documents)",
        "photos": "var(--cat-photos)", "media": "var(--cat-media)",
        "code": "var(--cat-code)", "misc": "var(--cat-misc)",
    }
    cat_icons = {
        "financial": "dollar", "documents": "file-text",
        "photos": "image", "media": "film",
        "code": "code", "misc": "box",
    }
    counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for f in files:
        cat = f.get("category", "misc")
        sub = f.get("subcategory", "general")
        counts[cat][sub] += 1

    result = []
    for cat in ["financial", "documents", "photos", "media", "code", "misc"]:
        if cat not in counts:
            continue
        children = [[sub, cnt] for sub, cnt in sorted(counts[cat].items(), key=lambda x: -x[1])]
        result.append({
            "key": cat, "label": cat,
            "color": cat_colors.get(cat, "var(--cat-misc)"),
            "icon": cat_icons.get(cat, "file"),
            "children": children,
        })
    return result


# ---------------------------------------------------------------------------
# API routes
# ---------------------------------------------------------------------------

@app.get("/api/manifests")
def get_manifests():
    return {"manifests": _list_manifests()}


@app.get("/api/manifest/{manifest_id}")
def get_manifest(manifest_id: str):
    data, _ = _load_manifest(manifest_id)
    config = load_config()
    files = [_format_file_row(f) for f in data.get("files", [])]

    total_size = data.get("scanned_size_bytes", 0)
    recoverable = data.get("recoverable_bytes", 0)

    def _fmt_size(b):
        if b >= 1024**3: return f"{b/1024**3:.1f} GB"
        if b >= 1024**2: return f"{b/1024**2:.0f} MB"
        return f"{b/1024:.0f} KB"

    sources = [
        {"path": d, "on": d in config.get("source_directories", [])}
        for d in (data.get("source_dirs") or config.get("source_directories", []))
    ]

    return {
        "meta": {
            "run_id": data.get("run_id"),
            "timestamp": data.get("timestamp"),
            "scannedTotal": data.get("scanned_total", 0),
            "scannedSize": _fmt_size(total_size),
            "apiCost": round(data.get("api_cost_usd", 0.0), 2),
            "apiCostCeiling": config.get("api_cost_ceiling_usd", 10.0),
            "recoverable": _fmt_size(recoverable),
        },
        "files": files,
        "sources": sources,
        "categories": _build_categories(data.get("files", [])),
        "manifests": _list_manifests(),
    }


class DecisionItem(BaseModel):
    id: str
    status: str  # "approved" | "rejected" | "pending"


class DecisionsPayload(BaseModel):
    decisions: list[DecisionItem]


@app.patch("/api/manifest/{manifest_id}/decisions")
def patch_decisions(manifest_id: str, payload: DecisionsPayload):
    data, path = _load_manifest(manifest_id)
    id_to_status = {d.id: d.status for d in payload.decisions}
    updated = 0
    for f in data.get("files", []):
        if f.get("id") in id_to_status:
            f["status"] = id_to_status[f["id"]]
            updated += 1
    _save_manifest(data, path)
    return {"updated": updated}


@app.get("/api/config")
def get_config():
    return load_config()


class SourcesPayload(BaseModel):
    source_directories: list[str]


@app.put("/api/config/sources")
def update_sources(payload: SourcesPayload):
    config = reload_config()
    config["source_directories"] = payload.source_directories
    save_config(config)
    return {"ok": True, "source_directories": payload.source_directories}


@app.get("/api/status")
def get_status():
    ws = _workspace()
    cp_path = ws / "checkpoint.json"
    checkpoint = {}
    if cp_path.exists():
        try:
            checkpoint = json.loads(cp_path.read_text())
        except Exception:
            pass
    manifests = _list_manifests()
    return {
        "workspace": str(ws),
        "checkpoint": checkpoint,
        "manifests": manifests,
        "has_data": len(manifests) > 0,
    }


# ---------------------------------------------------------------------------
# Static file serving (frontend)
# ---------------------------------------------------------------------------

@app.get("/")
def serve_index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))


# Mount static files last so API routes take priority
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
