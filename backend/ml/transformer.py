"""Pretrained RoBERTa sentiment classifier (Hugging Face Transformers + PyTorch).

- Model: cardiffnlp/twitter-roberta-base-sentiment-latest (downloaded once, then cached).
- Label ids are validated against the model config by name (see ml.constants.validate_label_map).
- Preprocessing follows the model card: @mentions -> "@user", URLs -> "http".
- Long texts are split into sentence-aware chunks that fit the model's token limit.
  Chunk probabilities are averaged, weighted by token count. Nothing is silently truncated.
- CPU by default, GPU automatically if CUDA is available. Inference runs under
  torch.inference_mode() with the model in eval mode.

torch and transformers are imported inside __init__ so that the rest of the
application (and its tests) can run without them installed.
"""
from __future__ import annotations

import re
from typing import Sequence

import numpy as np

from ml.constants import CLASSES, validate_label_map

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
MODEL_MAX_TOKENS = 512


def preprocess_for_model(text: str) -> str:
    """Model-card preprocessing: anonymize mentions and links, keep everything else."""
    out = []
    for tok in text.split():
        if tok.startswith("@") and len(tok) > 1:
            out.append("@user")
        elif tok.startswith("http"):
            out.append("http")
        else:
            out.append(tok)
    return " ".join(out)


def reorder_to_canonical(model_probs: np.ndarray, perm: list[int]) -> np.ndarray:
    canonical = np.zeros_like(model_probs)
    for model_idx, canon_idx in enumerate(perm):
        canonical[:, canon_idx] = model_probs[:, model_idx]
    return canonical


class RobertaClassifier:
    def __init__(self, model_name: str, cache_dir: str | None = None, batch_size: int = 16):
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        self._torch = torch
        self.model_name = model_name
        self.batch_size = batch_size
        self.tokenizer = AutoTokenizer.from_pretrained(model_name, cache_dir=cache_dir)
        self.model = AutoModelForSequenceClassification.from_pretrained(model_name, cache_dir=cache_dir)
        self.model.eval()
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model.to(self.device)
        # Validate the label mapping from the model's own configuration.
        self.perm = validate_label_map(dict(self.model.config.id2label))
        limit = getattr(self.tokenizer, "model_max_length", MODEL_MAX_TOKENS)
        self.max_tokens = min(int(limit), MODEL_MAX_TOKENS) - 2  # room for <s> and </s>

    @property
    def device_name(self) -> str:
        return str(self.device)

    # ---------- chunking ----------
    def _token_len(self, text: str) -> int:
        # Measure the SAME text the model will see (after model-card preprocessing),
        # so a chunk is never longer than the limit and no tail is silently truncated.
        return len(self.tokenizer(preprocess_for_model(text), add_special_tokens=False)["input_ids"])

    def _chunks_for(self, text: str) -> list[str]:
        if self._token_len(text) <= self.max_tokens:
            return [text]
        sentences = [s for s in SENTENCE_SPLIT_RE.split(text) if s.strip()]
        chunks: list[str] = []
        current: list[str] = []
        current_len = 0
        for sent in sentences:
            n = self._token_len(sent)
            if n > self.max_tokens:  # a single over-long sentence: split by words
                for word in sent.split():
                    wlen = self._token_len(word)
                    if current_len + wlen > self.max_tokens and current:
                        chunks.append(" ".join(current))
                        current, current_len = [], 0
                    current.append(word)
                    current_len += wlen
                continue
            if current_len + n > self.max_tokens and current:
                chunks.append(" ".join(current))
                current, current_len = [], 0
            current.append(sent)
            current_len += n
        if current:
            chunks.append(" ".join(current))
        return chunks

    # ---------- inference ----------
    def _forward(self, texts: Sequence[str]) -> np.ndarray:
        torch = self._torch
        enc = self.tokenizer(
            [preprocess_for_model(t) for t in texts],
            padding=True,
            truncation=True,
            max_length=self.max_tokens + 2,
            return_tensors="pt",
        ).to(self.device)
        with torch.inference_mode():
            logits = self.model(**enc).logits
            probs = torch.softmax(logits, dim=-1).cpu().numpy()
        return reorder_to_canonical(probs, self.perm)

    def predict_proba(self, texts: Sequence[str]) -> tuple[np.ndarray, list[int]]:
        """Return (probabilities shaped (n, 3) in canonical order, chunks per text)."""
        all_chunks: list[str] = []
        owners: list[int] = []
        weights: list[int] = []
        chunk_counts: list[int] = []
        for i, text in enumerate(texts):
            chunks = self._chunks_for(text)
            chunk_counts.append(len(chunks))
            for c in chunks:
                all_chunks.append(c)
                owners.append(i)
                weights.append(max(self._token_len(c), 1))

        chunk_probs = np.zeros((len(all_chunks), len(CLASSES)), dtype=np.float64)
        for start in range(0, len(all_chunks), self.batch_size):
            batch = all_chunks[start:start + self.batch_size]
            chunk_probs[start:start + len(batch)] = self._forward(batch)

        out = np.zeros((len(texts), len(CLASSES)), dtype=np.float64)
        totals = np.zeros(len(texts), dtype=np.float64)
        for prob_row, owner, w in zip(chunk_probs, owners, weights):
            out[owner] += prob_row * w
            totals[owner] += w
        out = out / totals[:, None]
        return out, chunk_counts


def occlusion_probs_fn(classifier: RobertaClassifier):
    """Adapter used by the explanation module."""
    def fn(texts: list[str]) -> np.ndarray:
        probs, _ = classifier.predict_proba(texts)
        return probs
    return fn
