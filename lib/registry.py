from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS files (
    content_hash        TEXT PRIMARY KEY,
    md5                 TEXT,
    sha256              TEXT,
    first_seen_run      TEXT NOT NULL,
    last_seen_run       TEXT NOT NULL,
    classification      TEXT,
    subcategory         TEXT,
    confidence          REAL,
    tier                INTEGER,
    destination         TEXT,
    proposed_name       TEXT,
    original_path       TEXT,
    destination_existing INTEGER DEFAULT 0,
    created_at          TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_dest_existing ON files(destination_existing);
CREATE INDEX IF NOT EXISTS idx_classification ON files(classification);
"""


def open_db(workspace_dir: Path) -> sqlite3.Connection:
    workspace_dir.mkdir(parents=True, exist_ok=True)
    db_path = workspace_dir / "registry.db"
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn


class Registry:
    def __init__(self, workspace_dir: Path):
        self._conn = open_db(workspace_dir)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self._conn.close()

    def close(self):
        self._conn.close()

    # ------------------------------------------------------------------
    def lookup(self, content_hash: str) -> dict | None:
        row = self._conn.execute(
            "SELECT * FROM files WHERE content_hash = ?", (content_hash,)
        ).fetchone()
        return dict(row) if row else None

    def is_destination_existing(self, content_hash: str) -> bool:
        row = self._conn.execute(
            "SELECT destination_existing FROM files WHERE content_hash = ?",
            (content_hash,),
        ).fetchone()
        return bool(row and row["destination_existing"])

    def upsert(
        self,
        content_hash: str,
        run_id: str,
        md5: str | None = None,
        sha256: str | None = None,
        original_path: str | None = None,
        destination_existing: bool = False,
        classification: str | None = None,
        subcategory: str | None = None,
        confidence: float | None = None,
        tier: int | None = None,
        destination: str | None = None,
        proposed_name: str | None = None,
    ) -> None:
        existing = self.lookup(content_hash)
        if existing:
            self._conn.execute(
                """UPDATE files SET
                    last_seen_run = ?,
                    destination_existing = MAX(destination_existing, ?)
                WHERE content_hash = ?""",
                (run_id, int(destination_existing), content_hash),
            )
        else:
            self._conn.execute(
                """INSERT INTO files
                    (content_hash, md5, sha256, first_seen_run, last_seen_run,
                     original_path, destination_existing, classification,
                     subcategory, confidence, tier, destination, proposed_name)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    content_hash, md5, sha256, run_id, run_id,
                    original_path, int(destination_existing), classification,
                    subcategory, confidence, tier, destination, proposed_name,
                ),
            )
        self._conn.commit()

    def set_classification(
        self,
        content_hash: str,
        classification: str,
        subcategory: str,
        confidence: float,
        tier: int,
        destination: str,
        proposed_name: str,
    ) -> None:
        self._conn.execute(
            """UPDATE files SET
                classification=?, subcategory=?, confidence=?,
                tier=?, destination=?, proposed_name=?
            WHERE content_hash=?""",
            (classification, subcategory, confidence, tier,
             destination, proposed_name, content_hash),
        )
        self._conn.commit()

    def get_classified(self, content_hash: str) -> dict | None:
        row = self._conn.execute(
            "SELECT * FROM files WHERE content_hash=? AND classification IS NOT NULL",
            (content_hash,),
        ).fetchone()
        return dict(row) if row else None
