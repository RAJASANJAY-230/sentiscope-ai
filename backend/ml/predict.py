"""TF-IDF + Logistic Regression: loading, prediction, and feature-level explanations."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np

from ml.constants import CLASSES, LR_ARTIFACT
from ml.preprocess import tokenize  # noqa: F401  (referenced by the pickled pipeline)

NEG, NEU, POS = CLASSES.index("negative"), CLASSES.index("neutral"), CLASSES.index("positive")


def save_lr_artifact(pipeline, path: Path = LR_ARTIFACT, **meta) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "pipeline": pipeline,
        "classes": list(CLASSES),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        **meta,
    }
    joblib.dump(bundle, path)


def load_lr_artifact(path: Path = LR_ARTIFACT):
    """Load and validate the trained pipeline. Raises FileNotFoundError / ValueError."""
    if not path.exists():
        raise FileNotFoundError(f"Model artifact not found at {path}. Run: python -m ml.train")
    bundle = joblib.load(path)
    if list(bundle.get("classes", [])) != list(CLASSES):
        raise ValueError("Artifact class order does not match the canonical order.")
    pipeline = bundle["pipeline"]
    if list(pipeline.classes_) != list(range(len(CLASSES))):
        raise ValueError("Pipeline classes are not in canonical order.")
    return pipeline, bundle


def predict_lr_proba(pipeline, texts: list[str]) -> np.ndarray:
    """Return probabilities with shape (n, 3) in canonical order."""
    return pipeline.predict_proba(texts)


def explain_lr(pipeline, text: str, top_k: int = 8) -> list[dict]:
    """Feature-contribution explanation for a single text.

    For each TF-IDF n-gram present in the text, the contribution to the
    polarity score (positive minus negative) is tfidf_value * (coef_pos - coef_neg).
    The contribution to the neutral class is tfidf_value * (coef_neu - mean(coef_pos, coef_neg)).
    These are linear-model attributions; the intercept is ignored.
    """
    vectorizer = pipeline.named_steps["tfidf"]
    clf = pipeline.named_steps["clf"]
    x = vectorizer.transform([text])
    if x.nnz == 0:
        return []
    names = vectorizer.get_feature_names_out()
    coef = clf.coef_  # shape (3, n_features), canonical class order
    idx = x.indices
    vals = x.data
    polarity = vals * (coef[POS, idx] - coef[NEG, idx])
    neutral = vals * (coef[NEU, idx] - (coef[POS, idx] + coef[NEG, idx]) / 2.0)

    phrases = []
    for j, feat in enumerate(idx):
        p, n = float(polarity[j]), float(neutral[j])
        if abs(p) < 1e-9 and abs(n) < 1e-9:
            continue
        if abs(p) >= abs(n):
            contribution, pol = p, ("positive" if p > 0 else "negative")
        else:
            contribution, pol = n, "neutral"
        phrases.append({"phrase": str(names[feat]), "contribution": contribution, "polarity": pol})
    phrases.sort(key=lambda d: abs(d["contribution"]), reverse=True)
    return phrases[:top_k]
