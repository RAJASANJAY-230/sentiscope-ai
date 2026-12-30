"""Model registry and inference.

- Both models are loaded at most once per process (lazy, under a lock).
- Inference runs in worker threads, never on the asyncio event loop.
- A semaphore bounds how many inference calls run at the same time.
- If the selected model is unavailable, the caller gets an explicit error. No silent substitution.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone

import numpy as np

from app.core.config import settings
from ml.constants import CLASSES, DISPLAY_NAMES, LR_ARTIFACT
from ml.explain import occlusion_explain
from ml.predict import explain_lr, load_lr_artifact, predict_lr_proba

logger = logging.getLogger("sentiscope.inference")

MODEL_LABELS = {
    "roberta": "RoBERTa Transformer",
    "logistic_regression": "TF-IDF + Logistic Regression",
}
MODEL_TYPES = {
    "roberta": "Pretrained Hugging Face model",
    "logistic_regression": "Trained in this project",
}
DEFAULT_MODEL = "roberta"
NEG, NEU, POS = CLASSES.index("negative"), CLASSES.index("neutral"), CLASSES.index("positive")
UNCERTAIN_MESSAGE = "This feedback may contain mixed or ambiguous sentiment."


class ModelUnavailableError(Exception):
    def __init__(self, model_key: str, status: str, detail: str):
        super().__init__(detail)
        self.model_key = model_key
        self.status = status
        self.detail = detail


class SentimentService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._semaphore = threading.BoundedSemaphore(settings.inference_concurrency)
        self._lr: tuple | None = None
        self._lr_status = "not_loaded"
        self._lr_detail: str | None = None
        self._rob = None
        self._rob_status = "not_loaded"
        self._rob_detail: str | None = None

    # ---------- loading ----------
    def load_logistic_regression(self) -> None:
        with self._lock:
            if self._lr is not None:
                return
            try:
                self._lr = load_lr_artifact(LR_ARTIFACT)
                self._lr_status, self._lr_detail = "ready", None
                logger.info("Logistic Regression model loaded")
            except FileNotFoundError as exc:
                self._lr_status, self._lr_detail = "not_trained", str(exc)
            except Exception as exc:  # corrupt or incompatible artifact
                self._lr_status, self._lr_detail = "unavailable", f"Could not load model: {exc}"
                logger.exception("Logistic Regression artifact failed to load")

    def _ensure_roberta(self):
        with self._lock:
            if self._rob is not None:
                return self._rob
            self._rob_status = "loading"
            try:
                from ml.transformer import RobertaClassifier

                self._rob = RobertaClassifier(settings.roberta_model_id, cache_dir=settings.hf_cache_dir)
                self._rob_status, self._rob_detail = "ready", None
                logger.info("RoBERTa model loaded on %s", self._rob.device_name)
                return self._rob
            except Exception as exc:
                self._rob_status = "unavailable"
                self._rob_detail = (
                    "Could not load the RoBERTa model. The first run needs internet access to download "
                    "about 500 MB, then the file is cached. Check your connection and try again. "
                    f"Details: {str(exc)[:300]}"
                )
                logger.warning("RoBERTa load failed: %s", exc)
                return None

    def preload(self) -> None:
        self.load_logistic_regression()
        if settings.preload_roberta:
            self._ensure_roberta()

    def _get_engine(self, model_key: str):
        if model_key == "logistic_regression":
            if self._lr is None:
                self.load_logistic_regression()
            if self._lr is None:
                raise ModelUnavailableError(model_key, self._lr_status, self._lr_detail or "Model not loaded.")
            return self._lr
        rob = self._ensure_roberta()
        if rob is None:
            raise ModelUnavailableError(model_key, "unavailable", self._rob_detail or "RoBERTa not loaded.")
        return rob

    def ensure_available(self, model_key: str) -> None:
        """Raise ModelUnavailableError if the model cannot be used right now."""
        self._get_engine(model_key)

    # ---------- inference ----------
    def _probs(self, engine, model_key: str, texts: list[str]) -> tuple[np.ndarray, list[int]]:
        if model_key == "logistic_regression":
            pipeline = engine[0]
            return predict_lr_proba(pipeline, texts), [1] * len(texts)
        return engine.predict_proba(texts)

    def predict(self, texts: list[str], model_key: str) -> tuple[np.ndarray, list[int], float]:
        """Return (probabilities (n,3) canonical order, chunks per text, total ms). Thread-safe."""
        engine = self._get_engine(model_key)
        with self._semaphore:
            start = time.perf_counter()
            probs, chunks = self._probs(engine, model_key, texts)
            elapsed = (time.perf_counter() - start) * 1000
        return probs, chunks, elapsed

    def build_prediction(self, text: str, probs_row: np.ndarray, chunks: int,
                         model_key: str, processing_ms: float) -> dict:
        idx = int(np.argmax(probs_row))
        confidence = float(probs_row[idx])
        return {
            "text": text,
            "sentiment": DISPLAY_NAMES[CLASSES[idx]],
            "confidence": confidence,
            "probabilities": {
                "positive": float(probs_row[POS]),
                "negative": float(probs_row[NEG]),
                "neutral": float(probs_row[NEU]),
            },
            "model": model_key,
            "model_label": MODEL_LABELS[model_key],
            "processing_time_ms": round(processing_ms, 2),
            "word_count": len(text.split()),
            "character_count": len(text),
            "is_uncertain": confidence < settings.uncertainty_threshold,
            "uncertainty_message": UNCERTAIN_MESSAGE if confidence < settings.uncertainty_threshold else None,
            "chunks": int(chunks),
            "timestamp": datetime.now(timezone.utc),
        }

    def explain(self, text: str, model_key: str) -> dict:
        engine = self._get_engine(model_key)
        with self._semaphore:  # one acquisition for the whole explanation
            probs, chunks = self._probs(engine, model_key, [text])
            idx = int(np.argmax(probs[0]))
            sentiment = DISPLAY_NAMES[CLASSES[idx]]
            if model_key == "logistic_regression":
                phrases = explain_lr(engine[0], text)
                return {
                    "sentiment": sentiment, "model": model_key, "method": "feature_contribution",
                    "phrases": phrases, "truncated": False,
                    "note": ("Approximate attribution from the learned TF-IDF weights. It shows which "
                             "word and phrase features pushed the score, not guaranteed reasoning."),
                }
            result = occlusion_explain(text, lambda t: engine.predict_proba(t)[0])
            return {
                "sentiment": sentiment, "model": model_key, "method": "occlusion",
                "phrases": result["phrases"], "truncated": result["truncated"],
                "note": result["note"] or ("Approximate attribution: each word was removed in turn and "
                                           "the change in probabilities was measured. This is not guaranteed reasoning."),
            }

    # ---------- status ----------
    def model_statuses(self) -> list[dict]:
        if self._lr is None and self._lr_status == "not_loaded":
            self.load_logistic_regression()
        device = "cpu"
        try:
            import torch

            device = "cuda" if torch.cuda.is_available() else "cpu"
        except Exception:
            device = "cpu"
        if self._rob is not None:
            device = self._rob.device_name
        return [
            {
                "key": "roberta", "label": MODEL_LABELS["roberta"], "type": MODEL_TYPES["roberta"],
                "status": self._rob_status if self._rob_status != "not_loaded" else "not_loaded",
                "detail": self._rob_detail or (
                    "Loads on first use. The first run downloads the model." if self._rob_status == "not_loaded" else None),
                "device": device, "is_default": True,
            },
            {
                "key": "logistic_regression", "label": MODEL_LABELS["logistic_regression"],
                "type": MODEL_TYPES["logistic_regression"],
                "status": self._lr_status,
                "detail": self._lr_detail if self._lr_status != "ready" else None,
                "device": "cpu", "is_default": False,
            },
        ]

    def device_name(self) -> str:
        return next((m["device"] for m in self.model_statuses() if m["device"]), "cpu")


sentiment_service = SentimentService()
