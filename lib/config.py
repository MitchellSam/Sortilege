from __future__ import annotations
import json
from functools import lru_cache
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent


@lru_cache(maxsize=1)
def load_config() -> dict:
    config_path = PROJECT_ROOT / "config.json"
    with open(config_path, encoding="utf-8") as f:
        return json.load(f)


def reload_config() -> dict:
    load_config.cache_clear()
    return load_config()


def save_config(data: dict) -> None:
    config_path = PROJECT_ROOT / "config.json"
    with open(config_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    load_config.cache_clear()


def get_workspace_dir() -> Path:
    return Path(load_config()["workspace_dir"]).expanduser()


def get_output_dir() -> Path:
    return Path(load_config()["output_drive"]).expanduser()


def get_source_dirs() -> list[Path]:
    return [Path(d).expanduser() for d in load_config()["source_directories"]]


def get_github_username() -> str:
    return load_config().get("github_username", "")


def get_confidence_thresholds() -> dict:
    return load_config().get("confidence_thresholds", {
        "tier2_min": 0.85,
        "tier3_min": 0.80,
        "tier4_min": 0.70,
    })


def get_min_size_for_api() -> int:
    return load_config().get("min_size_for_api_bytes", 1024)


def get_checkpoint_batch_size() -> int:
    return load_config().get("checkpoint_batch_size", 100)
