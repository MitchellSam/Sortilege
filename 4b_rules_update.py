from __future__ import annotations
#!/usr/bin/env python3
"""
Stage 4b: Post-scan AI pass — propose new rules.yaml entries for unclassified files.

Sends unclassified files in batches to Claude Haiku, receives proposed
filename_patterns and extension_map additions, writes them to a review file.
Run `python 4b_rules_update.py --apply` after reviewing to merge into rules.yaml.

Usage:
    python 4b_rules_update.py [--run-id UUID] [--apply]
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

_HAIKU_MODEL = "claude-haiku-4-5-20251001"

RULES_SYSTEM = """You are a file classification assistant helping to build rules for Sortilege.
Given a list of filenames and extensions that were not confidently classified,
propose new YAML rules in this exact format:

filename_patterns:
  <category>:
    <subcategory>:
      - "<regex pattern>"

extension_map:
  <category>:
    <subcategory>: [".<ext>", ...]

Only propose patterns you are highly confident about. Reply ONLY with the YAML block, no other text."""


def _load_unclassified(workspace: Path, run_id: str) -> list[dict]:
    classify_file = workspace / f"classify_{run_id}.json"
    if not classify_file.exists():
        return []
    data = json.loads(classify_file.read_text(encoding="utf-8"))
    return [
        c for c in data.get("classifications", [])
        if c.get("category") == "misc" and c.get("subcategory") in ("unsorted", "general")
        and c.get("action") == "manual"
    ]


def _batch_propose(files: list[dict], api_logger: logging.Logger) -> str | None:
    try:
        import anthropic  # type: ignore
    except ImportError:
        logger.error("anthropic package not installed")
        return None

    client = anthropic.Anthropic()
    file_list = "\n".join(
        f"- {Path(c['path']).name}  (ext: {Path(c['path']).suffix.lower()})"
        for c in files[:50]
    )
    prompt = f"These files were not classified:\n{file_list}\n\nPropose new rules."

    try:
        msg = client.messages.create(
            model=_HAIKU_MODEL,
            max_tokens=1024,
            system=RULES_SYSTEM,
            messages=[{"role": "user", "content": prompt}],
        )
        api_logger.info(
            "rules_update in_tok=%d out_tok=%d",
            msg.usage.input_tokens, msg.usage.output_tokens,
        )
        return msg.content[0].text
    except Exception as e:
        api_logger.warning("rules_update_error error=%s", e)
        return None


def _merge_yaml(base: dict, patch: dict) -> dict:
    """Deep merge patch into base."""
    for k, v in patch.items():
        if k in base and isinstance(base[k], dict) and isinstance(v, dict):
            _merge_yaml(base[k], v)
        elif k in base and isinstance(base[k], list) and isinstance(v, list):
            # Deduplicate
            combined = list(dict.fromkeys(base[k] + v))
            base[k] = combined
        else:
            base[k] = v
    return base


def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 4b – propose rules.yaml updates")
    ap.add_argument("--run-id", dest="run_id")
    ap.add_argument("--apply", action="store_true",
                    help="Apply the proposed rules to rules.yaml after review")
    args = ap.parse_args()

    workspace = get_workspace_dir()
    workspace.mkdir(parents=True, exist_ok=True)
    loggers = setup_logging(workspace)

    cp_path = workspace / "checkpoint.json"
    run_id = args.run_id
    if not run_id and cp_path.exists():
        run_id = json.loads(cp_path.read_text()).get("run_id")
    if not run_id:
        logger.error("No run ID. Run previous stages first.")
        sys.exit(1)

    logger.info("Proposing rules for unclassified files in run %s", run_id)

    unclassified = _load_unclassified(workspace, run_id)
    if not unclassified:
        logger.info("No unclassified files found.")
        return

    logger.info("Found %d unclassified files; sending to Haiku …", len(unclassified))

    BATCH = 50
    all_proposed_yaml = []
    for i in range(0, len(unclassified), BATCH):
        batch = unclassified[i:i + BATCH]
        result = _batch_propose(batch, loggers["api"])
        if result:
            all_proposed_yaml.append(result)

    if not all_proposed_yaml:
        logger.info("No proposals received.")
        return

    # Save proposed rules for review
    proposals_file = workspace / f"proposed_rules_{run_id}.yaml"
    proposals_file.write_text("\n---\n".join(all_proposed_yaml), encoding="utf-8")
    logger.info("Proposed rules saved to %s", proposals_file)
    logger.info("Review the file, then run with --apply to merge into rules.yaml")

    if args.apply:
        rules_path = Path(__file__).parent / "rules.yaml"
        with open(rules_path, encoding="utf-8") as f:
            current_rules = yaml.safe_load(f) or {}

        merged_count = 0
        for proposed_text in all_proposed_yaml:
            try:
                # Extract YAML block from response
                m = re.search(r"(?:```yaml\n)?(.*?)(?:```|$)", proposed_text, re.DOTALL)
                yaml_text = m.group(1).strip() if m else proposed_text
                proposed = yaml.safe_load(yaml_text) or {}
                if proposed:
                    _merge_yaml(current_rules, proposed)
                    merged_count += 1
            except Exception as e:
                logger.warning("Failed to parse proposed rules: %s", e)

        with open(rules_path, "w", encoding="utf-8") as f:
            yaml.dump(current_rules, f, default_flow_style=False, allow_unicode=True)

        logger.info("Applied %d rule proposals to rules.yaml", merged_count)


if __name__ == "__main__":
    main()
