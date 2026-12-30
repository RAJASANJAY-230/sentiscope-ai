"""Evaluate both models on the held-out TEST split and write real metrics to JSON.

Usage (from the backend/ folder):
    python -m ml.evaluate                   # TweetEval test split, both models
    python -m ml.evaluate --skip-roberta    # only the TF-IDF + LR model (fast)
    python -m ml.evaluate --max-samples 2000  # cap RoBERTa evaluation time on CPU
    python -m ml.evaluate --independent-csv reviews.csv   # extra manually labeled set

Important: cardiffnlp/twitter-roberta-base-sentiment-latest was trained on tweet
sentiment data that overlaps the TweetEval family. Its TweetEval numbers are
therefore a benchmark result and may be optimistic. Results on a separate,
manually labeled independent set (--independent-csv) are reported separately.
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from ml.constants import (
    CLASSES,
    EVAL_COMPARISON,
    EVAL_LR_METRICS,
    EVAL_ROBERTA_METRICS,
    METRICS_DIR,
    ROBERTA_MODEL_ID,
    LR_ARTIFACT,
)
from ml.data import clean_split, load_csv_splits, load_tweeteval, leakage_report
from ml.diagnostics import run_diagnostics
from ml.metrics import compute_metrics
from ml.predict import load_lr_artifact, predict_lr_proba

CONTAMINATION_NOTE = (
    "The pretrained RoBERTa model was fine-tuned on tweet sentiment data from the same family "
    "as TweetEval. It may have seen some of these test examples during its own training, so "
    "this benchmark result may be optimistic. Use the independent evaluation set for a cleaner check."
)


def _sample(df: pd.DataFrame, max_samples: int | None) -> pd.DataFrame:
    if max_samples and len(df) > max_samples:
        return df.sample(n=max_samples, random_state=42).reset_index(drop=True)
    return df


def _evaluate_lr(test_texts: list[str], y_true: np.ndarray) -> dict:
    pipeline, bundle = load_lr_artifact(LR_ARTIFACT)
    start = time.perf_counter()
    probs = predict_lr_proba(pipeline, test_texts)
    elapsed_ms = (time.perf_counter() - start) * 1000
    metrics = compute_metrics(y_true, probs.argmax(axis=1))
    metrics["latency_ms_per_sample"] = elapsed_ms / max(len(test_texts), 1)
    metrics["model_key"] = "logistic_regression"
    metrics["model_label"] = "TF-IDF + Logistic Regression"
    metrics["model_type"] = "Trained by this project (scikit-learn)"
    metrics["trained_with_C"] = bundle.get("C")
    return metrics


def _evaluate_roberta(test_texts: list[str], y_true: np.ndarray, cache_dir: str | None) -> dict:
    from ml.transformer import RobertaClassifier

    clf = RobertaClassifier(ROBERTA_MODEL_ID, cache_dir=cache_dir)
    start = time.perf_counter()
    probs, _ = clf.predict_proba(test_texts)
    elapsed_ms = (time.perf_counter() - start) * 1000
    metrics = compute_metrics(y_true, probs.argmax(axis=1))
    metrics["latency_ms_per_sample"] = elapsed_ms / max(len(test_texts), 1)
    metrics["model_key"] = "roberta"
    metrics["model_label"] = "RoBERTa Transformer (pretrained)"
    metrics["model_type"] = "Pretrained Hugging Face model (not trained by this project)"
    metrics["model_id"] = ROBERTA_MODEL_ID
    metrics["device"] = clf.device_name
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate models on the held-out test set.")
    parser.add_argument("--train-csv")
    parser.add_argument("--val-csv")
    parser.add_argument("--test-csv")
    parser.add_argument("--independent-csv", help="Manually labeled text,label CSV for an independent check.")
    parser.add_argument("--skip-roberta", action="store_true")
    parser.add_argument("--max-samples", type=int, default=None)
    parser.add_argument("--hf-cache", default=None, help="Optional Hugging Face cache folder.")
    args = parser.parse_args()

    METRICS_DIR.mkdir(parents=True, exist_ok=True)
    if args.train_csv:
        splits, meta = load_csv_splits(args.train_csv, args.val_csv, args.test_csv)
    else:
        splits, meta = load_tweeteval()

    test, test_report = clean_split(splits["test"], "test")
    train_clean, _ = clean_split(splits["train"], "train")
    test = _sample(test, args.max_samples)
    y_true = test["label"].to_numpy()
    texts = test["text"].tolist()
    now = datetime.now(timezone.utc).isoformat()

    summary = {}

    lr_metrics = _evaluate_lr(texts, y_true)
    lr_metrics.update({
        "evaluation_type": "benchmark_heldout",
        "dataset": meta["name"],
        "test_samples": int(len(texts)),
        "leakage_check": leakage_report(train_clean, test),
        "evaluated_at": now,
    })
    EVAL_LR_METRICS.write_text(json.dumps(lr_metrics, indent=2), encoding="utf-8")
    summary["logistic_regression"] = lr_metrics
    print(f"LR  accuracy={lr_metrics['accuracy']:.4f} macro F1={lr_metrics['macro_f1']:.4f}")

    if args.skip_roberta:
        roberta_status = {"status": "skipped", "detail": "Skipped with --skip-roberta."}
    else:
        try:
            rob = _evaluate_roberta(texts, y_true, args.hf_cache)
            rob.update({
                "evaluation_type": "benchmark_heldout",
                "dataset": meta["name"],
                "test_samples": int(len(texts)),
                "contamination_note": CONTAMINATION_NOTE,
                "evaluated_at": now,
            })
            summary["roberta"] = rob
            roberta_status = {"status": "evaluated"}
            print(f"RoBERTa accuracy={rob['accuracy']:.4f} macro F1={rob['macro_f1']:.4f}")
        except Exception as exc:  # honest status, never a fabricated score
            roberta_status = {"status": "unavailable", "detail": str(exc)}
            print(f"RoBERTa could not be evaluated: {exc}")

    if "roberta" in summary:
        EVAL_ROBERTA_METRICS.write_text(json.dumps(summary["roberta"], indent=2), encoding="utf-8")
    else:
        EVAL_ROBERTA_METRICS.write_text(json.dumps({"status": roberta_status["status"],
                                                    "detail": roberta_status.get("detail")}, indent=2),
                                        encoding="utf-8")

    comparison = {
        "generated_at": now,
        "dataset": meta["name"],
        "test_samples": int(len(texts)),
        "roberta_status": roberta_status,
        "models": [
            {k: v for k, v in summary[key].items() if k not in ("confusion_matrix", "per_class")}
            for key in ("roberta", "logistic_regression") if key in summary
        ],
        "data_test_report": test_report,
    }

    if args.independent_csv:
        ind_df = pd.read_csv(args.independent_csv, dtype=str, keep_default_na=False)
        ind_df = ind_df.rename(columns=str.lower)
        ind_clean, ind_report = clean_split(
            pd.DataFrame({"text": ind_df["text"], "label": ind_df["label"].str.lower().map(
                {c: i for i, c in enumerate(CLASSES)})}), "independent")
        ind_y = ind_clean["label"].to_numpy()
        ind_texts = ind_clean["text"].tolist()
        ind_results = {}
        pipeline, _ = load_lr_artifact(LR_ARTIFACT)
        ind_results["logistic_regression"] = compute_metrics(
            ind_y, predict_lr_proba(pipeline, ind_texts).argmax(axis=1))
        if not args.skip_roberta and "roberta" in summary:
            from ml.transformer import RobertaClassifier
            rob_clf = RobertaClassifier(ROBERTA_MODEL_ID, cache_dir=args.hf_cache)
            ind_results["roberta"] = compute_metrics(ind_y, rob_clf.predict_proba(ind_texts)[0].argmax(axis=1))
        comparison["independent_evaluation"] = {
            "source": args.independent_csv,
            "samples": int(len(ind_texts)),
            "data_report": ind_report,
            "results": ind_results,
            "note": "Manually labeled independent set supplied by the developer.",
        }

    comparison["comparison_note"] = (
        "Metrics on the TweetEval test split are benchmark results. The pretrained RoBERTa "
        "model may have seen similar data, so use the independent evaluation for a cleaner comparison."
    )
    EVAL_COMPARISON.write_text(json.dumps(comparison, indent=2), encoding="utf-8")

    try:
        diag = run_diagnostics(include_roberta="roberta" in summary)
        print(f"Diagnostics written: {diag['summary']}")
    except Exception as exc:  # diagnostics are optional; report honestly
        print(f"Diagnostics skipped: {exc}")
    print(f"Metrics written to {METRICS_DIR}")


if __name__ == "__main__":
    main()
