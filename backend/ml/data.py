"""Dataset loading, validation, and cleaning.

Two sources are supported:
1. TweetEval sentiment from Hugging Face (`tweet_eval`, config `sentiment`) using its
   official train / validation / test splits. Requires internet on first run.
2. Your own CSV files with columns `text,label` (label = negative|neutral|positive),
   one file per split. Useful when Hugging Face is not reachable.

Label names are read from the dataset's own feature metadata and validated, then
converted to the canonical integer order in `ml.constants.CLASSES`.
"""
from __future__ import annotations

import pandas as pd

from ml.constants import CLASSES

TWEETEVAL_DATASET = "tweet_eval"
TWEETEVAL_CONFIG = "sentiment"


def load_tweeteval() -> tuple[dict[str, pd.DataFrame], dict]:
    from datasets import load_dataset  # imported lazily: only needed for training

    ds = load_dataset(TWEETEVAL_DATASET, TWEETEVAL_CONFIG)
    names = [str(n).lower() for n in ds["train"].features["label"].names]
    if sorted(names) != sorted(CLASSES):
        raise ValueError(f"TweetEval label names {names} do not match {CLASSES}.")
    # Map dataset label id -> canonical index using the names, not assumed positions.
    to_canonical = {i: CLASSES.index(name) for i, name in enumerate(names)}

    splits: dict[str, pd.DataFrame] = {}
    for split in ("train", "validation", "test"):
        raw = ds[split].to_pandas()[["text", "label"]]
        raw["label"] = raw["label"].map(to_canonical)
        splits[split] = raw
    meta = {
        "name": "TweetEval (sentiment)",
        "source": "https://huggingface.co/datasets/tweet_eval",
        "splits": "official train / validation / test",
        "label_names": list(names),
    }
    return splits, meta


def load_csv_splits(train_csv: str, val_csv: str, test_csv: str) -> tuple[dict[str, pd.DataFrame], dict]:
    splits = {
        "train": _read_labeled_csv(train_csv),
        "validation": _read_labeled_csv(val_csv),
        "test": _read_labeled_csv(test_csv),
    }
    meta = {"name": "Custom CSV", "source": "user-provided", "splits": "user-provided",
            "label_names": list(CLASSES)}
    return splits, meta


def _read_labeled_csv(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, dtype=str, keep_default_na=False)
    if not {"text", "label"}.issubset(df.columns):
        raise ValueError(f"{path} must contain 'text' and 'label' columns.")
    labels = df["label"].str.strip().str.lower()
    unknown = sorted(set(labels) - set(CLASSES))
    if unknown:
        raise ValueError(f"{path} has unknown labels {unknown}. Allowed: {CLASSES}.")
    out = pd.DataFrame({"text": df["text"], "label": labels.map(CLASSES.index)})
    return out


def clean_split(df: pd.DataFrame, name: str) -> tuple[pd.DataFrame, dict]:
    """Validate and clean one split. Returns the cleaned frame and a report dict."""
    report: dict = {"split": name, "rows_in": int(len(df))}

    text = df["text"].astype(str).str.replace(r"\s+", " ", regex=True).str.strip()
    df = df.assign(text=text)

    missing_mask = df["text"].eq("") | df["label"].isna()
    report["dropped_missing_or_empty"] = int(missing_mask.sum())
    df = df[~missing_mask]

    # Conflicting labels: the same text carries two or more different labels.
    # Such rows are ambiguous training signal, so every copy is removed.
    label_counts = df.groupby("text")["label"].nunique()
    conflicting_texts = label_counts[label_counts > 1].index
    conflict_mask = df["text"].isin(conflicting_texts)
    report["dropped_conflicting_labels"] = int(conflict_mask.sum())
    df = df[~conflict_mask]

    before_dedup = len(df)
    df = df.drop_duplicates(subset=["text", "label"], keep="first")
    report["dropped_exact_duplicates"] = int(before_dedup - len(df))

    df = df.reset_index(drop=True)
    df["label"] = df["label"].astype(int)
    report["rows_out"] = int(len(df))
    report["class_distribution"] = {
        CLASSES[k]: int(v) for k, v in df["label"].value_counts().sort_index().items()
    }
    return df, report


def leakage_report(train: pd.DataFrame, test: pd.DataFrame) -> dict:
    """Count exact text overlap between train and evaluation splits (leakage check)."""
    overlap = set(train["text"]) & set(test["text"])
    return {"train_test_exact_overlap": int(len(overlap))}
