import logging
import sys
from pathlib import Path


def setup_logging(workspace_dir: Path) -> dict:
    logs_dir = workspace_dir / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)

    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")

    def file_logger(name: str, filename: str, level=logging.INFO) -> logging.Logger:
        handler = logging.FileHandler(logs_dir / filename, encoding="utf-8")
        handler.setFormatter(fmt)
        lg = logging.getLogger(name)
        lg.setLevel(level)
        if not lg.handlers:
            lg.addHandler(handler)
        lg.propagate = False
        return lg

    pipeline = file_logger("pipeline", "pipeline.log")
    errors = file_logger("errors", "errors.log", logging.WARNING)
    api_log = file_logger("api", "api.log")

    # Console — INFO and above on stdout
    if not logging.getLogger().handlers:
        console = logging.StreamHandler(sys.stdout)
        console.setFormatter(logging.Formatter("%(levelname)s %(message)s"))
        console.setLevel(logging.INFO)
        logging.getLogger().setLevel(logging.INFO)
        logging.getLogger().addHandler(console)

    return {"pipeline": pipeline, "errors": errors, "api": api_log}
