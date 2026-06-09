from __future__ import annotations
import hashlib
from pathlib import Path

CHUNK = 65536        # 64 KB read buffer
PARTIAL_CHUNK = 65536  # 64 KB head/tail for partial hashing


def compute_full_hash(path: Path) -> dict:
    md5 = hashlib.md5()
    sha256 = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(CHUNK), b""):
            md5.update(chunk)
            sha256.update(chunk)
    return {
        "md5": md5.hexdigest(),
        "sha256": sha256.hexdigest(),
        "content_hash": sha256.hexdigest(),
        "partial": False,
    }


def compute_partial_hash(path: Path) -> dict:
    size = path.stat().st_size
    md5 = hashlib.md5()
    sha256 = hashlib.sha256()
    with open(path, "rb") as f:
        head = f.read(PARTIAL_CHUNK)
        md5.update(head)
        sha256.update(head)
        if size > PARTIAL_CHUNK * 2:
            f.seek(-PARTIAL_CHUNK, 2)
            tail = f.read(PARTIAL_CHUNK)
            md5.update(tail)
            sha256.update(tail)
    size_bytes = str(size).encode()
    md5.update(size_bytes)
    sha256.update(size_bytes)
    return {
        "md5": md5.hexdigest(),
        "sha256": sha256.hexdigest(),
        "content_hash": f"partial:{sha256.hexdigest()}",
        "partial": True,
    }


def short_hash(content_hash: str, length: int = 4) -> str:
    """Return a stable N-char suffix from a content hash."""
    raw = content_hash.replace("partial:", "")
    return raw[:length]
