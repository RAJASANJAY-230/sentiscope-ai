"""Application settings. Every value can be overridden with an environment variable."""
import os
from dataclasses import dataclass, field

from ml.constants import ARTIFACTS_DIR, BACKEND_DIR, DATA_DIR, METRICS_DIR, ROBERTA_MODEL_ID


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


@dataclass
class Settings:
    app_version: str = "1.0.0"
    database_url: str = os.getenv("SENTISCOPE_DATABASE_URL", f"sqlite:///{DATA_DIR / 'sentiscope.db'}")
    artifacts_dir: str = str(ARTIFACTS_DIR)
    metrics_dir: str = str(METRICS_DIR)
    roberta_model_id: str = ROBERTA_MODEL_ID
    hf_cache_dir: str | None = os.getenv("HF_HOME") or None
    preload_roberta: bool = os.getenv("SENTISCOPE_PRELOAD_ROBERTA", "0") == "1"
    cors_origins: tuple[str, ...] = field(default_factory=lambda: tuple(
        o.strip() for o in os.getenv(
            "SENTISCOPE_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()))
    max_text_chars: int = _env_int("SENTISCOPE_MAX_TEXT_CHARS", 5000)
    max_batch_rows: int = _env_int("SENTISCOPE_MAX_BATCH_ROWS", 1000)
    max_upload_bytes: int = _env_int("SENTISCOPE_MAX_UPLOAD_MB", 5) * 1024 * 1024
    inference_concurrency: int = _env_int("SENTISCOPE_INFERENCE_CONCURRENCY", 2)
    uncertainty_threshold: float = 0.6  # max probability below this => flagged as ambiguous
    dedupe_window_seconds: int = 10     # identical text+model within this window is saved once
    batch_roberta_size: int = 16
    batch_lr_size: int = 256
    backend_dir: str = str(BACKEND_DIR)


settings = Settings()
