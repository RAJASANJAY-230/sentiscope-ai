"""Shared constants for the ML package.

Canonical class order is ALWAYS (negative, neutral, positive). Every probability
array in the project uses this order. Model-specific label ids are mapped onto it
by name (never by assumed index position) through `validate_label_map`.
"""
import os
from pathlib import Path

ML_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ML_DIR.parent

CLASSES = ("negative", "neutral", "positive")
DISPLAY_NAMES = {"negative": "Negative", "neutral": "Neutral", "positive": "Positive"}

ARTIFACTS_DIR = Path(os.getenv("SENTISCOPE_ARTIFACTS_DIR", BACKEND_DIR / "artifacts"))
METRICS_DIR = Path(os.getenv("SENTISCOPE_METRICS_DIR", BACKEND_DIR / "metrics"))
DATA_DIR = Path(os.getenv("SENTISCOPE_DATA_DIR", BACKEND_DIR / "data"))

LR_ARTIFACT = ARTIFACTS_DIR / "lr_pipeline.joblib"
LR_TRAINING_METRICS = METRICS_DIR / "lr_training.json"
EVAL_LR_METRICS = METRICS_DIR / "evaluation_logistic_regression.json"
EVAL_ROBERTA_METRICS = METRICS_DIR / "evaluation_roberta.json"
EVAL_COMPARISON = METRICS_DIR / "comparison.json"
DIAGNOSTICS_FILE = METRICS_DIR / "diagnostics.json"

ROBERTA_MODEL_ID = os.getenv(
    "SENTISCOPE_ROBERTA_MODEL", "cardiffnlp/twitter-roberta-base-sentiment-latest"
)


def validate_label_map(id2label: dict) -> list[int]:
    """Map a Hugging Face `config.id2label` onto the canonical class order.

    Returns a list `perm` where `perm[model_output_index] = canonical_index`.
    Raises ValueError if the model's labels are not exactly negative/neutral/positive.
    """
    if len(id2label) != len(CLASSES):
        raise ValueError(f"Model has {len(id2label)} labels; expected {len(CLASSES)}.")
    mapping: dict[int, int] = {}
    for raw_idx, raw_name in id2label.items():
        name = str(raw_name).strip().lower()
        if name not in CLASSES:
            raise ValueError(f"Unexpected model label '{raw_name}'. Expected one of {CLASSES}.")
        mapping[int(raw_idx)] = CLASSES.index(name)
    if sorted(mapping.values()) != list(range(len(CLASSES))):
        raise ValueError("Model label map is not a one-to-one mapping onto the three classes.")
    return [mapping[i] for i in range(len(CLASSES))]
