"""Model metrics and comparison. Values are read from evaluation files written by `ml.evaluate`."""
import json
from pathlib import Path

from fastapi import APIRouter

from ml.constants import DIAGNOSTICS_FILE, EVAL_COMPARISON, EVAL_LR_METRICS, EVAL_ROBERTA_METRICS, LR_TRAINING_METRICS

router = APIRouter(prefix="/api/models", tags=["models"])


def _read_json(path: Path) -> dict | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {"status": "invalid_file", "detail": f"{path.name} could not be parsed."}


def _entry(key: str, data: dict | None, not_found: str) -> dict:
    if data is None or data.get("status") in ("unavailable", "skipped"):
        return {"key": key, "status": "not_evaluated", "data": data, "message": not_found}
    return {"key": key, "status": "available", "data": data, "message": None}


@router.get("/metrics", summary="Real evaluation metrics for both models")
def model_metrics():
    lr_eval = _read_json(EVAL_LR_METRICS)
    rob_eval = _read_json(EVAL_ROBERTA_METRICS)
    return {
        "logistic_regression": _entry(
            "logistic_regression", lr_eval,
            "Evaluation not available. Run: python -m ml.evaluate"),
        "roberta": _entry(
            "roberta", rob_eval,
            "Evaluation not available. Run: python -m ml.evaluate (needs the model downloaded)."),
        "training": _read_json(LR_TRAINING_METRICS),
        "diagnostics": _read_json(DIAGNOSTICS_FILE),
    }


@router.get("/comparison", summary="Side-by-side comparison on the same test split")
def model_comparison():
    data = _read_json(EVAL_COMPARISON)
    if data is None:
        return {"status": "not_evaluated", "message": "Evaluation not available. Run: python -m ml.evaluate"}
    return {"status": "available", **data}
