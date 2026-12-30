"""Model-based word occlusion explanations for the RoBERTa model.

Method: remove one word at a time, re-run the model, and measure how much the
probabilities change. A word that lowers P(positive) when removed is treated as
pushing toward Positive, and so on. These are approximate attributions, not a
guarantee of the model's reasoning. Computation is capped at MAX_WORDS words.
"""
from __future__ import annotations

import numpy as np

from ml.constants import CLASSES

MAX_WORDS = 60
THRESHOLD = 0.02  # minimum absolute probability change to be reported

NEG, NEU, POS = CLASSES.index("negative"), CLASSES.index("neutral"), CLASSES.index("positive")


def occlusion_explain(text: str, probs_fn) -> dict:
    words = text.split()
    truncated = len(words) > MAX_WORDS
    words = words[:MAX_WORDS]
    if len(words) < 2:
        return {"phrases": [], "words_analyzed": len(words), "truncated": truncated,
                "note": "Text is too short for word-level attribution."}

    base = probs_fn([" ".join(words)])[0]
    variants = [" ".join(words[:i] + words[i + 1:]) for i in range(len(words))]
    without = probs_fn(variants)

    phrases = []
    for i, word in enumerate(words):
        if not any(ch.isalnum() for ch in word):
            continue  # skip pure punctuation tokens
        delta = base - without[i]          # positive delta => word supports that class
        polarity_score = float(delta[POS] - delta[NEG])
        neutral_score = float(delta[NEU])
        if abs(polarity_score) >= THRESHOLD and abs(polarity_score) >= neutral_score:
            pol = "positive" if polarity_score > 0 else "negative"
            contribution = polarity_score
        elif neutral_score >= THRESHOLD:
            pol, contribution = "neutral", neutral_score
        else:
            continue
        phrases.append({"phrase": word, "contribution": contribution, "polarity": pol})

    phrases.sort(key=lambda d: abs(d["contribution"]), reverse=True)
    return {"phrases": phrases[:12], "words_analyzed": len(words), "truncated": truncated,
            "note": None}
