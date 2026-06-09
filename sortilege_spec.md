# Sortilege — Complete Design Spec
*Last updated June 2026*

---

## Overview

An AI-assisted pipeline that scans specified source directories, deduplicates files, classifies them into a structured taxonomy, proposes renames and moves, and executes approved actions. Nothing is deleted or moved without explicit human approval via a local review UI.

---

## Scope

- **Initial sources:** `Desktop`, `Downloads`, `Documents` (~42k files, ~69GB)
- **Output directory:** `E:\organized\`
- **Workspace directory:** `C:\file-organizer-workspace\`
- **External drives:** deferred to later phase, added via UI when ready

---

## Project Structure

```
file-organizer/
├── 0_index_destination.py  # Index E:\organized\ before every run after the first
├── 1_scan.py               # Walk source dirs, collect metadata, compute hashes
├── 2_dedupe.py             # Group by hash, flag exact and near-dupes
├── 3_classify.py           # Four-tier cascade classification
├── 4_manifest.py           # Build proposed-actions manifest, update taxonomy registry
├── 4b_rules_update.py      # Post-scan AI pass to propose new rules.yaml entries
├── 5a_execute_copy.py      # Copy approved files to E:\organized\, verify hash
├── 5b_execute_delete.py    # Separate explicit pass to delete confirmed candidates
├── config.json             # All configurable parameters (managed via UI)
├── rules.yaml              # Filename patterns, text extraction allowlist, skip list
└── ui/                     # FastAPI backend + React frontend
    ├── main.py             # FastAPI server
    └── frontend/           # React app served at localhost:8000
```

---

## Workspace Layout

```
C:\file-organizer-workspace\
├── registry.db                          # SQLite persistent file registry (keyed by content hash)
├── checkpoint.json                      # Current run progress cursor + run UUID
├── taxonomy_registry.json               # Running taxonomy of all proposed folder paths
├── manifest_<timestamp>_<uuid>.json     # Proposed actions — one file per run
├── config.json                          # Configurable parameters
├── rules.yaml                           # Rules engine pattern definitions
├── archive\                             # Completed run manifests and logs
│   └── <run_id>\
│       ├── manifest_<timestamp>_<uuid>.json
│       └── logs\
└── logs\
    ├── pipeline.log    # One line per file: timestamp, filename, tier, classification, confidence, action
    ├── errors.log      # Permission denied, corrupt files, failed API calls
    └── api.log         # Every API call: file sent, tokens used, cost estimate, response time
```

---

## Pipeline Stages

| Stage | Script | Notes |
|---|---|---|
| 0. Index destination | `0_index_destination.py` | Skipped on first run. Every subsequent run indexes `E:\organized\` into registry before scanning sources |
| 1. Scan | `1_scan.py` | Walk source dirs, collect metadata, compute hashes, detect project roots. Skips entries in `skip_list` |
| 2. Dedupe | `2_dedupe.py` | Exact hash grouping, pHash for images, near-dupe similarity for eligible documents |
| 3. Classify | `3_classify.py` | Four-tier cascade |
| 4. Manifest | `4_manifest.py` | Proposed actions written to workspace, taxonomy registry updated |
| 4b. Rules update | `4b_rules_update.py` | Post-scan AI pass proposes bulk `rules.yaml` updates for unclassified files |
| 5. Review | UI | Local FastAPI + React at `localhost:8000` |
| 6. Execute (copy) | `5a_execute_copy.py` | Preflight permission check on `E:\organized\` → copy approved files → hash-verify each copy |
| 7. Execute (delete) | `5b_execute_delete.py` | Separate explicit pass, only after `organized\` verified |
| 8. Archive | auto | On successful delete pass: archive run manifest + logs to `archive\<run_id>\`, reset checkpoint |

---

## Checkpointing & Resumability

- **Scan and dedupe:** fast and cheap — rerun on crash, no checkpoint needed
- **Classification:** checkpoint every 100 files to `checkpoint.json`
  - Stores: run UUID, last processed file index, taxonomy registry state, manifest pointer
  - On resume: skip all files before last checkpoint index
- **Persistent registry:** `registry.db` (SQLite) records every file ever processed by content hash — files already classified in previous runs skip the cascade entirely on subsequent runs
- **Run identity:** each run gets a UUID and timestamp on start, written to `checkpoint.json`. Manifests named `manifest_<timestamp>_<uuid>.json`. Registry tracks which run ID processed each file
- All working state lives in `C:\file-organizer-workspace\`

---

## Destination Indexing (Multi-Batch Awareness)

Before every run after the first, `0_index_destination.py` runs as a mandatory preflight step:

- Walks `E:\organized\` recursively
- Hashes every file found, registers each in `registry.db` with flag `destination_existing: true`
- Loads the real folder tree into `taxonomy_registry.json` as the ground-truth taxonomy baseline
- Any incoming source file whose hash matches a `destination_existing` entry → flagged as `duplicate_of_destination` in Tier 1, marked as delete candidate without entering the cascade
- Ensures batch two has full awareness of what batch one already organized
- Ensures the taxonomy registry reflects actual folders on disk, not just proposed folders from prior runs

---

## Four-Tier Classification Cascade

### Tier 1 — Exact Hash Match
- Universal — every file, every category, no exceptions
- File hash found in `registry.db` with `destination_existing: true` → `duplicate_of_destination`, delete candidate
- File hash found in `registry.db` from prior run → inherit previous classification instantly
- New exact duplicate of file processed in current run → inherit classification from canonical copy
- **Canonical copy selection:** shortest move path (fewest directory levels to `E:\organized\`)
- Estimated resolution: 20–40% of files

### Tier 2 — Rules Engine
- Signal priority order (highest to lowest):
  1. EXIF / embedded metadata
  2. Filename pattern match (`rules.yaml`)
  3. File extension
  4. Folder path (tiebreaker only — weakest signal)
- **Confidence threshold to stay in Tier 2:** ≥ 0.85
- Below threshold → escalate to Tier 3
- Estimated resolution: 30–40% of remaining files

### Tier 3 — Cheap AI (Metadata Only)
- Send to Claude Haiku: filename, extension, size, dates, first 500 chars of extracted text
- No vision, no full document read
- **Confidence threshold to stay in Tier 3:** ≥ 0.80
- Below threshold → escalate to Tier 4
- Estimated resolution: ~20% of remaining files

### Tier 4 — Deep AI (Content + Vision)
- Full text extraction or image thumbnail sent to Claude
- **Confidence threshold:** ≥ 0.70
- Below 0.70 after Tier 4 → route to `misc/unsorted/` for manual review
- Estimated volume: 5–10% of total files

**Goal: 70–80% of files never touch the API.**

---

## Rules Engine

- All pattern definitions stored in `rules.yaml` — editable without touching code
- Post-scan AI pass (Option B): after full run, Haiku audits all unclassified files and proposes bulk `rules.yaml` additions — review and approve, then rerun unclassified files only
- Patterns cover: filename tokens, extensions, EXIF signals, folder path hints, file size ranges

---

## Skip List

Defined in `rules.yaml` under `skip_list`. Files and folders matching these are ignored before entering the pipeline — never scanned, never logged, never manifested.

**Default entries:**
```yaml
skip_list:
  filenames:
    - .DS_Store
    - Thumbs.db
    - desktop.ini
    - .localized
  folders:
    - __MACOSX
    - .Spotlight-V100
    - $RECYCLE.BIN
    - System Volume Information
    - .Trash
```

Extendable without touching code.

---

## File Size Edge Cases

Defined in `config.json`:

| File size | Behavior |
|---|---|
| 0 bytes | Auto-skip → `review/empty_files/` in manifest, no cascade |
| < 1KB (configurable) | Rules engine only — never escalate to API tiers |
| Normal | Full cascade as defined |

`min_size_for_api_bytes` is a configurable threshold in `config.json` (default: 1024).

---

## Encoding Detection

- All plain text file reads use `chardet` to detect encoding before reading
- Prevents crashes and silent misclassification on Windows-1252, Latin-1, and other non-UTF-8 encoded files common in older Windows backups
- Applies to: `.txt`, `.md`, `.csv`, `.json`, `.xml` and any other plain-read extension in the allowlist

---

## Symlinks & Shortcuts

- **Symlinks:** never followed. Detected via `pathlib.Path.is_symlink()`, logged to `errors.log` as `skipped_symlink`, pipeline continues
- **Windows `.lnk` shortcut files:** classified as `review/shortcuts/` — not followed, not hashed as their target. Target path extracted from the `.lnk` and logged in the manifest so the user can verify whether the target is already being handled elsewhere in the pipeline

---

## Deduplication

### Exact Hash Deduplication
- **Scope:** universal — every file, every category, no exceptions
- **Method:** MD5 + SHA256
- **Canonical copy:** shortest move path to `E:\organized\`
- Duplicates marked as `duplicate_delete_candidate` in manifest — confirmed before any deletion
- Cross-batch: files already in `E:\organized\` are indexed on run start and checked against incoming source hashes

### Perceptual Hash (Images Only)
- **Method:** pHash via `imagehash` library
- Catches same photo at different compressions and resolutions
- **Known limitation:** crops and screenshots-with-chrome may not be caught — accepted; `dupeGuru` recommended as post-run supplement for photos folder

### Near-Dupe Similarity (Text Documents)
- **Method:** embeddings + cosine similarity
- **Threshold:** 0.75 — above this, files flagged as version candidates and sent to Haiku for confirmation before canonical selection
- **Suppressed when:** filename contains meaningful discriminating token (year, version number, company name)
- **Canonical selection for near-dupes:** most recent modification date → meaningful filename → source directory prestige (defined in `config.json`)

### Near-Dupe Exempt Categories
Near-dupe similarity analysis is **never run** on these categories. Exact hash only:
- `financial/taxes`
- `financial/pay_stubs`
- `documents/legal`
- `photos/family`

### Media Near-Dupes
- Detect via filename similarity after stripping resolution tokens
- Example: `The.Batman.2022.1080p.mkv` and `The.Batman.2022.720p.mkv` → near-dupes
- Keep larger file as canonical

---

## File Type Handling

| Type | Hash Method | Dedup | Classification | Notes |
|---|---|---|---|---|
| Documents | Full | Hash + near-dupe (if eligible) | Tier 2 → 3 → 4 | Text extracted via allowlist; encoding detected via `chardet` |
| Personal photos | Full | Hash + pHash | Tier 2 (EXIF/GPS signals) | Date + location prefix added |
| Downloaded images | Full | Hash + pHash | Tier 2 → 3 | No vision AI unless ambiguous |
| Video | Partial (first+last 64KB + size) | Partial hash + filename near-dupe | Rules engine only | No AI |
| Audio | Partial | Partial hash | Rules engine only | Same as video |
| Code projects | Full | Git remote check + archive | Git check → archive | `node_modules`, `.git`, `dist`, `build`, `__pycache__` excluded |
| Standalone scripts | Full | Full hash | Rules engine → `code/scripts/<ext>/` | No purpose inference |
| Executables | Full | Full hash | Shallow rules engine | Delete candidates flagged; `review/executables/` for ambiguous |
| Archives | Full | Full hash | Shallow content listing (no extraction) | Escalate only if filename + listing both ambiguous |
| Symlinks / `.lnk` | None | Not hashed | `review/shortcuts/` | Target path logged in manifest |
| 0-byte files | None | None | `review/empty_files/` | Auto-skip, no cascade |
| Skip list entries | None | None | Not processed | Silently ignored |

---

## GitHub Project Handling

- **Project root detection:** presence of `package.json`, `requirements.txt`, `.git`, or `*.sln`
- **Ownership check:** if `.git/config` remote origin contains `github.com/MitchellSam/` → flag as `github_backed_up: true` with full remote URL, mark local copy as delete candidate
- **Safety check before flagging:** run `git status` and `git log origin/main..HEAD` — escalate to manual review if uncommitted changes or unpushed commits exist
- **Non-MitchellSam remotes:** treat as regular project, archive without deletion candidate flag
- **GitHub username:** `MitchellSam` — configured in `config.json`

---

## Taxonomy

### Top-Level Buckets (Fixed)
```
organized/
├── financial/
├── documents/
├── photos/
├── media/
├── code/
└── misc/
```

### Subcategory Rules
- AI-proposed, written to `taxonomy_registry.json`
- Max **4 levels** of nesting
- `snake_case` throughout — no spaces, no mixed case
- AI sees full current taxonomy before each classification batch for consistency
- Taxonomy registry seeded from real `E:\organized\` folder structure at run start (via `0_index_destination.py`)

### New Branch Thresholds
| Files matching new category | Action |
|---|---|
| 1 file | Route to `misc/unsorted/` with tag, pending review |
| 3+ files | Proposed in manifest, flagged for approval before creation |
| 10+ files | Auto-created without manual review |

---

## Renaming Logic

### Three Modes

| Mode | Trigger | Action |
|---|---|---|
| **Keep** | 1+ recognizable tokens after stripping noise | No rename |
| **Normalize** | Meaningful but inconsistent formatting | Standardize to `snake_case` |
| **Generate** | Gibberish, generic, or noise-only filename | Generate from classification signals |

### Meaningful Token Detection
A filename is **meaningful** if it contains at least one of:
- Dictionary word of 4+ characters
- Proper noun pattern (capitalized)
- Year (4-digit number, 1990–present)
- Known abbreviation (e.g. `1040`, `W2`)

**Noise words stripped before evaluation:** `copy`, `untitled`, `new`, `document`, `final`, `v2`, `v3`, etc.
All token and noise definitions in `rules.yaml`.

### Camera Filename Prefixing
For files matching camera patterns (e.g. `IMG_3842.jpg`):

| Available signals | Generated name |
|---|---|
| GPS EXIF | `hawaii_2018_08_IMG_3842.jpg` |
| EXIF date only | `2018_08_IMG_3842.jpg` |
| Parent folder name only | `hawaii_2018_IMG_3842.jpg` |
| No signals | `IMG_3842.jpg` (no prefix added) |

- Reverse geocoding via `reverse_geocoder` Python library (offline dataset, no API key needed)

### Collision Resolution
- Append 4-character content-hash suffix: `resume_2023_a3f2.docx`
- Suffix is stable across reruns (derived from file content hash)
- Collision detection runs during manifest generation — proposed suffixed names visible in UI before any files move

### Universal Convention
`snake_case` for all filenames, folder names, and config keys throughout the entire system.

---

## Text Extraction Allowlist (`rules.yaml`)

| Extension | Library |
|---|---|
| `.pdf` | `pypdf` |
| `.docx`, `.doc` | `python-docx` |
| `.xlsx`, `.xls` | `openpyxl` |
| `.pptx` | `python-pptx` |
| `.txt`, `.md`, `.csv`, `.json`, `.xml` | Plain read + `chardet` encoding detection |
| Unknown | Skip extraction — metadata-only classification, no crash |

---

## Review UI

- **Stack:** FastAPI backend + React frontend
- **URL:** `http://localhost:8000`
- **Default view:** filtered to needs-attention only — low confidence, delete candidates, manual review flags, `review/executables/`, `review/shortcuts/`, `review/empty_files/`, `misc/unsorted/`
- **Toggle:** show all files
- **Run selector:** UI lists all available manifests by run ID and timestamp — select which run to review

### Table Features
- Filterable and sortable by any column
- Checkbox selection per row
- Select-all checkbox scoped to current filtered view
- Approve button disabled until at least one row selected
- Approve button shows count before commit: `"Approve 2,847 files"`
- Delete candidates require separate confirmation dialog regardless of selection method

### Detail Panel (per file)
- Original path
- Proposed destination
- Proposed name
- Confidence score
- Tier used
- Extracted metadata
- Duplicate info: "Duplicate of [filename]" with link — distinguishes `duplicate_of_destination` (already in `E:\organized\`) from `duplicate_of_source` (duplicate within current batch)
- Side-by-side image preview for visual dupe comparison

### Source Directory Management (UI)
- View current source directories
- Add new source directory (accepts any valid path — local or external drive)
- Remove existing source directory
- Cherry-pick which sources to include per run via checkboxes
- All changes persist to `config.json`

### Decisions
- Persist immediately to manifest JSON on disk — no save step required

---

## Execute Stage

### `5a_execute_copy.py`
- **Preflight check:** verify write permissions on `E:\organized\` before copying a single file — exit cleanly with a clear error message if check fails
- Copies each approved file to proposed destination in `E:\organized\`
- Runs content hash verification after each copy — confirms copy matches source before proceeding
- Logs every copy operation to `pipeline.log`
- Never moves directly — always copy first

### `5b_execute_delete.py`
- Separate explicit script — never runs automatically
- Runs only after user confirms `E:\organized\` looks correct
- Deletes only files explicitly marked as delete candidates and approved in UI
- Logs every deletion to `pipeline.log`
- On successful completion: archives current run manifest and logs to `C:\file-organizer-workspace\archive\<run_id>\`, resets checkpoint. Registry and taxonomy registry preserved — cumulative across runs.

---

## Logging

All logs written to `C:\file-organizer-workspace\logs\`

| File | Contents |
|---|---|
| `pipeline.log` | One line per file: timestamp, run UUID, filename, tier used, classification, confidence, action assigned |
| `errors.log` | Permission denied, corrupt files, symlinks skipped, failed API calls — file skipped and logged, pipeline continues |
| `api.log` | Every API call: file sent, tokens used, estimated cost, response time |

**Error handling:** skip and log, never crash. Files with errors marked `skipped_permission`, `skipped_symlink`, or `skipped_error` in manifest.

---

## Configuration (`config.json`)

```json
{
  "source_directories": [
    "C:\\Users\\Mitchell\\Desktop",
    "C:\\Users\\Mitchell\\Downloads",
    "C:\\Users\\Mitchell\\Documents"
  ],
  "output_drive": "E:\\organized",
  "workspace_dir": "C:\\file-organizer-workspace",
  "github_username": "MitchellSam",
  "source_prestige_ranking": [
    "C:\\Users\\Mitchell\\Documents",
    "C:\\Users\\Mitchell\\Desktop",
    "C:\\Users\\Mitchell\\Downloads"
  ],
  "confidence_thresholds": {
    "tier2_min": 0.85,
    "tier3_min": 0.80,
    "tier4_min": 0.70
  },
  "new_branch_thresholds": {
    "pending_review": 1,
    "requires_approval": 3,
    "auto_create": 10
  },
  "api_cost_ceiling_usd": 10.00,
  "checkpoint_batch_size": 100,
  "near_dupe_similarity_threshold": 0.75,
  "min_size_for_api_bytes": 1024
}
```

---

## Python Dependencies

```
pathlib               # File traversal (stdlib)
hashlib               # MD5/SHA256 hashing (stdlib)
sqlite3               # Registry database (stdlib)
uuid                  # Run ID generation (stdlib)
chardet               # Encoding detection for plain text files
imagehash             # Perceptual hashing for images
Pillow                # Image processing
pypdf                 # PDF text extraction
python-docx           # Word document extraction
openpyxl              # Excel extraction
python-pptx           # PowerPoint extraction
pytesseract           # OCR for scanned documents (requires Tesseract Windows installer)
reverse_geocoder      # Offline GPS reverse geocoding
sentence-transformers # Local embeddings for near-dupe detection
anthropic             # Claude API (Haiku for Tier 3, vision model for Tier 4)
fastapi               # Local review UI backend
uvicorn               # ASGI server for FastAPI
pyyaml                # rules.yaml parsing
LnkParse3             # Windows .lnk shortcut target extraction
```

---

## Phased Build Order

1. **`1_scan.py` + `2_dedupe.py`** — zero AI, zero risk, read-only audit. Run on one source directory first. Produces file count, duplicate groups, recoverable space estimate, file type breakdown.
2. **`3_classify.py` (Tier 2 only)** — rules engine classification. Run on 500-file sample. Review output, tune `rules.yaml` before full run.
3. **`4b_rules_update.py`** — AI proposes new rules for unclassified files. Review and approve.
4. **`3_classify.py` (Tier 3 + 4)** — add API-backed tiers. Monitor `api.log` for cost.
5. **`4_manifest.py`** — generate full proposed-actions manifest.
6. **Review UI** — FastAPI + React. Review and approve manifest.
7. **`5a_execute_copy.py`** — preflight check → copy approved files to `E:\organized\` → verify hashes.
8. **`5b_execute_delete.py`** — delete confirmed candidates after verifying output → archive run.
9. **Subsequent runs** — add `0_index_destination.py` as mandatory first step before scanning new sources.
