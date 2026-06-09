# Sortilege

AI-assisted file pipeline that scans, deduplicates, classifies, and proposes organized copies of your files. Nothing moves or deletes without explicit approval through a local review UI.

## How it works

Files flow through a numbered pipeline. Each stage writes a JSON artifact to the workspace (`C:\Sortilege-workspace\`) that the next stage reads. The pipeline is resumable — rerun any stage with `--run-id` to pick up where you left off.

```
1_scan → 2_dedupe → 3_classify → 4_manifest → [review UI] → 5a_execute_copy → 5b_execute_delete
```

Stage 0 (`0_index_destination.py`) re-indexes the output drive and must run before subsequent scans so the registry knows what's already organized.

### Classification tiers

`3_classify.py` uses a four-tier cascade, stopping as soon as a file reaches the confidence threshold:

| Tier | Method | API cost |
|------|--------|----------|
| 1 | Exact hash match in registry | none |
| 2 | Rules engine — EXIF metadata, filename patterns (`rules.yaml`), extension map, folder name | none |
| 3 | Claude Haiku — filename + first 500 chars of extracted text | low |
| 4 | Claude — full text or image thumbnail | higher |

Run with `--tier-max 2` first to classify everything you can for free, then tune `rules.yaml`, then unlock higher tiers.

### Deduplication

`2_dedupe.py` groups files into four duplicate categories:
- **Exact** — identical content hash
- **Image near-dupes** — perceptual hash (pHash) within threshold
- **Document near-dupes** — sentence-embedding cosine similarity above threshold
- **Media near-dupes** — filename similarity after stripping resolution tokens

### Review UI

After running `4_manifest.py`, build the frontend once and then launch the FastAPI server:

```powershell
# Build the frontend (only needed after first clone or after UI changes)
cd ui/frontend
npm install
npm run build
cd ../..

# Start the server
uvicorn ui.main:app --reload --port 8000
```

Open `http://localhost:8000`. The UI lets you filter by category/status, inspect proposed renames and destinations, and approve or reject in bulk or one-by-one.

**Frontend development** (hot-reload without rebuilding):

```powershell
# Terminal 1 — FastAPI
uvicorn ui.main:app --reload --port 8000

# Terminal 2 — Vite dev server (proxies /api/* to :8000)
cd ui/frontend && npm run dev   # → http://localhost:5173
```

---

## Setup

**Requirements:** Python 3.11+, an Anthropic API key (only needed for Tier 3/4 classification).

```powershell
uv sync
```

Set your API key:

```powershell
$env:ANTHROPIC_API_KEY = "sk-..."
```

---

## Running the pipeline

### First run

```powershell
# 1. Scan sources (uses config.json source_directories by default)
python 1_scan.py

# 2. Deduplicate
python 2_dedupe.py

# 3. Classify — Tier 2 only on first run (no API cost)
python 3_classify.py --tier-max 2

# 4. Build the proposed-actions manifest
python 4_manifest.py

# 5. Build the frontend and start the review server
cd ui/frontend && npm install && npm run build && cd ../..
uvicorn ui.main:app --reload --port 8000   # → http://localhost:8000

# 6. Copy approved files to E:\organized\ (hash-verified, never moves)
python 5a_execute_copy.py

# 7. Delete confirmed duplicates — only after verifying E:\organized\ looks right
python 5b_execute_delete.py
```

### Subsequent runs

```powershell
# Re-index the output drive first
python 0_index_destination.py

# Then repeat steps 1–7
```

### Useful flags

```powershell
# Scan a single source or limit file count (for testing)
python 1_scan.py --sources C:\Users\msam4\Desktop --limit 200

# Classify only a sample of files
python 3_classify.py --tier-max 2 --sample 200

# Dry-run execute steps without writing anything
python 5a_execute_copy.py --dry-run
python 5b_execute_delete.py --dry-run

# Resume a specific run by ID
python 2_dedupe.py --run-id <uuid>
```

### Improving classification rules

After a run, use `4b_rules_update.py` to let Haiku propose new `rules.yaml` entries for unclassified files:

```powershell
# Preview proposed rules
python 4b_rules_update.py

# Review the output, then apply
python 4b_rules_update.py --apply
```

---

## Configuration

### `config.json`

| Key | Description |
|-----|-------------|
| `source_directories` | Directories to scan |
| `output_drive` | Destination root (e.g. `E:\organized`) |
| `workspace_dir` | Where pipeline state is stored |
| `source_prestige_ranking` | When deduplicating, keep the copy from the highest-ranked source |
| `confidence_thresholds` | Min confidence to accept a tier's classification |
| `api_cost_ceiling_usd` | Hard stop on API spend per run |
| `near_dupe_similarity_threshold` | Cosine similarity threshold for document near-dupes |
| `min_size_for_api_bytes` | Skip API classification for files smaller than this |

### `rules.yaml`

Controls Tier 2 classification:
- `skip_list` — filenames and folders to ignore entirely
- `filename_patterns` — regex patterns mapped to `category/subcategory`
- `extension_map` — file extensions mapped to category
- `text_extraction_allowlist` — extensions whose content is extracted for classification

Both files are editable through the review UI.

---

## Workspace

All runtime state lives in `C:\Sortilege-workspace\`:

| File | Purpose |
|------|---------|
| `registry.db` | SQLite registry of all seen files, keyed by content hash. Persists across runs. |
| `scan_<run_id>.json` | Raw scan output |
| `dedupe_<run_id>.json` | Deduplication groups |
| `classify_<run_id>.json` | Classification results |
| `manifest_<timestamp>_<run_id>.json` | Proposed actions — read and written by the UI |
| `taxonomy_registry.json` | Running record of all proposed folder paths |
| `checkpoint.json` | Current run ID and progress cursor |
| `logs/` | `pipeline.log`, `errors.log`, `api.log` |
| `archive/` | Completed run manifests and logs (written by `5b_execute_delete.py`) |

---

## Project structure

```
Sortilege/
├── 0_index_destination.py   # Re-index E:\organized\ before each subsequent run
├── 1_scan.py                # Walk sources, collect metadata, compute hashes
├── 2_dedupe.py              # Group exact and near-duplicates
├── 3_classify.py            # Four-tier classification cascade
├── 4_manifest.py            # Build proposed-actions manifest
├── 4b_rules_update.py       # AI-proposed rules.yaml additions for unclassified files
├── 5a_execute_copy.py       # Copy approved files, hash-verify each
├── 5b_execute_delete.py     # Delete confirmed duplicates (explicit, separate step)
├── config.json              # Runtime configuration
├── rules.yaml               # Tier 2 classification rules
├── lib/                     # Shared: config, registry, hashing, logging
└── ui/
    ├── main.py              # FastAPI server (serves ui/dist/ in production)
    ├── dist/                # Built frontend (generated by npm run build — gitignored)
    └── frontend/            # React + TypeScript source (Vite)
        ├── src/
        │   ├── App.tsx          # Root component and all app state
        │   ├── api/             # Typed fetch wrappers and TypeScript types
        │   ├── components/      # Feature components (Sidebar, Toolbar, FileTable, …)
        │   │   └── ui/          # shadcn/ui primitives (Button, Checkbox, Select, …)
        │   └── data/            # Mock data for design prototype
        ├── package.json
        └── vite.config.ts
```
