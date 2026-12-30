"""Train the TF-IDF + Logistic Regression model.

Usage (from the backend/ folder):
    python -m ml.train                       # TweetEval from Hugging Face (needs internet once)
    python -m ml.train --train-csv a.csv --val-csv b.csv --test-csv c.csv   # your own splits

Protocol (no test-set leakage):
- TF-IDF is fitted only on the training split (inside the sklearn Pipeline).
- The regularization strength C is chosen by macro F1 on the VALIDATION split only.
- The test split is never read here. It is used only by `python -m ml.evaluate`.
- Seeds are fixed (SEED) so repeated runs give the same model.
"""
from __future__ import annotations

import argparse
import json
import random
import time
import warnings
from datetime import datetime, timezone

# scikit-learn 1.10 announces a rename of the regularization parameter; C is still correct here.
warnings.filterwarnings("ignore", message=".*'C' was deprecated.*")

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.pipeline import Pipeline

from ml.constants import CLASSES, LR_ARTIFACT, LR_TRAINING_METRICS, METRICS_DIR
from ml.data import clean_split, load_csv_splits, load_tweeteval
from ml.metrics import compute_metrics
from ml.predict import save_lr_artifact
from ml.preprocess import tokenize

SEED = 42
C_GRID = [0.25, 0.5, 1.0, 2.0, 4.0, 8.0]


def build_pipeline(C: float) -> Pipeline:
    return Pipeline([
        ("tfidf", TfidfVectorizer(
            tokenizer=tokenize,
            token_pattern=None,
            lowercase=False,          # normalization is done inside tokenize()
            ngram_range=(1, 2),       # unigrams + bigrams so "not good" is a feature
            min_df=2,
            sublinear_tf=True,
        )),
        ("clf", LogisticRegression(C=C, max_iter=2000, random_state=SEED)),
    ])


def main() -> None:
    parser = argparse.ArgumentParser(description="Train TF-IDF + Logistic Regression.")
    parser.add_argument("--train-csv")
    parser.add_argument("--val-csv")
    parser.add_argument("--test-csv", help="Accepted for symmetry; not used during training.")
    args = parser.parse_args()

    random.seed(SEED)
    np.random.seed(SEED)
    started = time.time()

    if args.train_csv:
        splits, meta = load_csv_splits(args.train_csv, args.val_csv, args.test_csv)
    else:
        splits, meta = load_tweeteval()

    cleaned, data_report = {}, {}
    for name in ("train", "validation"):
        cleaned[name], data_report[name] = clean_split(splits[name], name)

    train, val = cleaned["train"], cleaned["validation"]
    print(f"Train rows: {len(train)}  Validation rows: {len(val)}")

    # Hyperparameter search on validation macro F1 (train-fitted models only).
    tuning = []
    best = None
    for C in C_GRID:
        pipe = build_pipeline(C)
        pipe.fit(train["text"], train["label"])
        val_pred = pipe.predict(val["text"])
        score = f1_score(val["label"], val_pred, average="macro", zero_division=0)
        tuning.append({"C": C, "validation_macro_f1": float(score)})
        print(f"  C={C:<5} validation macro F1 = {score:.4f}")
        if best is None or score > best[0]:
            best = (score, C, pipe)

    best_score, best_C, best_pipe = best
    val_metrics = compute_metrics(val["label"], best_pipe.predict(val["text"]))

    save_lr_artifact(
        best_pipe,
        path=LR_ARTIFACT,
        C=best_C,
        seed=SEED,
        dataset=meta["name"],
        dataset_source=meta["source"],
        train_samples=int(len(train)),
        validation_samples=int(len(val)),
    )

    METRICS_DIR.mkdir(parents=True, exist_ok=True)
    report = {
        "model_key": "logistic_regression",
        "model_label": "TF-IDF + Logistic Regression",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": meta,
        "seed": SEED,
        "features": {"vectorizer": "TF-IDF", "ngram_range": [1, 2], "min_df": 2,
                     "sublinear_tf": True, "preprocessing": "ml.preprocess.tokenize"},
        "hyperparameter_search": {"parameter": "C", "grid": C_GRID, "selection_metric":
                                  "validation macro F1", "results": tuning},
        "selected_C": best_C,
        "data_cleaning": data_report,
        "sample_counts": {"train": int(len(train)), "validation": int(len(val))},
        "validation_metrics": val_metrics,
        "training_seconds": round(time.time() - started, 1),
    }
    LR_TRAINING_METRICS.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved model to {LR_ARTIFACT}")
    print(f"Validation accuracy {val_metrics['accuracy']:.4f}, macro F1 {val_metrics['macro_f1']:.4f}")
    print("Test metrics are NOT computed here. Run: python -m ml.evaluate")


if __name__ == "__main__":
    main()
