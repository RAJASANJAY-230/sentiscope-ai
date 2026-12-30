"""Diagnostic checks on hand-written examples.

The examples are NOT hardcoded prediction rules. The script records what each model
actually predicts, compares it with the expected label that the developer wrote, and
lists disagreements. Outputs are never adjusted to match the expectations.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np

from ml.constants import CLASSES, DIAGNOSTICS_FILE, LR_ARTIFACT, METRICS_DIR, ROBERTA_MODEL_ID
from ml.preprocess import contains_negation

# (text, expected label or None when the example is intentionally ambiguous, category)
EXAMPLES = [
    ("I love this product.", "positive", "clear"),
    ("This is absolutely terrible.", "negative", "clear"),
    ("The package arrived on Tuesday.", "neutral", "neutral_factual"),
    ("I am not happy with the service.", "negative", "negation"),
    ("The phone is not bad at all.", "positive", "negation"),
    ("The camera is excellent, but the battery is terrible.", None, "mixed"),
    ("The product is okay, nothing special.", "neutral", "neutral_opinion"),
    ("I will never purchase from this company again.", "negative", "negation"),
    ("Thank you for solving my issue so quickly.", "positive", "clear"),
    ("The price of this product is 500 rupees.", "neutral", "neutral_factual"),
    ("Great, another delivery delay.", "negative", "sarcasm_limitation"),
    ("\U0001F60D Absolutely amazing!", "positive", "emoji"),
    ("Very disappointed \U0001F621", "negative", "emoji"),
    ("ok", None, "short_text"),
    ("Who won the match yesterday?", None, "out_of_domain"),
]


def run_diagnostics(include_roberta: bool = True) -> dict:
    from ml.predict import load_lr_artifact, predict_lr_proba

    texts = [t for t, _, _ in EXAMPLES]
    pipeline, _ = load_lr_artifact(LR_ARTIFACT)
    lr_probs = predict_lr_proba(pipeline, texts)

    rob_probs = None
    rob_status = "not_run"
    if include_roberta:
        try:
            from ml.transformer import RobertaClassifier
            rob = RobertaClassifier(ROBERTA_MODEL_ID)
            rob_probs, _ = rob.predict_proba(texts)
            rob_status = "ran"
        except Exception as exc:
            rob_status = f"unavailable: {exc}"

    rows = []
    for i, (text, expected, category) in enumerate(EXAMPLES):
        entry = {
            "text": text,
            "category": category,
            "expected": expected,
            "negation_present": contains_negation(text),
            "logistic_regression": _row(lr_probs[i], expected),
        }
        if rob_probs is not None:
            entry["roberta"] = _row(rob_probs[i], expected)
        rows.append(entry)

    def disagreements(key: str) -> list[str]:
        return [r["text"] for r in rows if key in r and r[key]["correct"] is False]

    result = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "note": ("Diagnostic examples only. Expected labels are the developer's judgment and "
                 "some are subjective. Entries with expected=null have no single expected label."),
        "roberta_status": rob_status,
        "examples": rows,
        "disagreements": {
            "logistic_regression": disagreements("logistic_regression"),
            "roberta": disagreements("roberta"),
        },
    }
    result["summary"] = {
        "examples": len(rows),
        "logistic_regression_correct": sum(
            1 for r in rows if r["logistic_regression"]["correct"] is True),
        "roberta_correct": sum(1 for r in rows if r.get("roberta", {}).get("correct") is True),
    }
    METRICS_DIR.mkdir(parents=True, exist_ok=True)
    DIAGNOSTICS_FILE.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    return result


def _row(probs: np.ndarray, expected: str | None) -> dict:
    idx = int(np.argmax(probs))
    predicted = CLASSES[idx]
    return {
        "predicted": predicted,
        "confidence": float(probs[idx]),
        "probabilities": {c: float(probs[i]) for i, c in enumerate(CLASSES)},
        "correct": None if expected is None else predicted == expected,
    }
