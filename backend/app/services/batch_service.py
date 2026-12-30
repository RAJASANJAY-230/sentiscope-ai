"""Batch analysis jobs.

Design (kept simple on purpose for a single-user local app):
- A job is created from validated rows and runs in a background daemon thread.
- Rows are processed in chunks through the model's batch inference (not one HTTP call per row).
- Cancellation is cooperative: the flag is checked between chunks.
- Jobs live in process memory and keep the most recent MAX_JOBS jobs. They are lost on restart.
  Limitation: the server runs a single worker process. Running several uvicorn workers would
  split job state across processes.
"""
from __future__ import annotations

import csv
import io
import logging
import threading
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone

from app.core.config import settings
from app.database.models import AnalysisRecord, utcnow
from app.database.session import SessionLocal
from app.services.csv_utils import CsvValidationError, ParsedCsv, ParsedRow
from app.services.history_service import csv_safe
from app.services.sentiment_service import ModelUnavailableError, sentiment_service

logger = logging.getLogger("sentiscope.batch")
MAX_JOBS = 20
RESULT_COLUMNS = ["Sentiment", "Confidence", "Positive Probability", "Negative Probability",
                  "Neutral Probability", "Model", "Processing Error"]


@dataclass
class BatchJob:
    id: str
    model: str
    text_column: str
    columns: list[str]
    rows: list[ParsedRow]
    save_history: bool
    status: str = "queued"
    error: str | None = None
    processing_ms: float = 0.0
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    cancel_event: threading.Event = field(default_factory=threading.Event)
    lock: threading.Lock = field(default_factory=threading.Lock)
    results: dict[int, dict] = field(default_factory=dict)   # row_number -> prediction fields
    failed_rows: set[int] = field(default_factory=set)

    @property
    def total(self) -> int:
        return len(self.rows)


class BatchManager:
    def __init__(self) -> None:
        self._jobs: OrderedDict[str, BatchJob] = OrderedDict()
        self._lock = threading.Lock()

    def create(self, parsed: ParsedCsv, text_column: str, model: str, save_history: bool) -> BatchJob:
        if text_column not in parsed.columns:
            raise CsvValidationError(f"Column '{text_column}' was not found in the file.")
        for row in parsed.rows:
            if row.error:
                continue
            text = row.original.get(text_column, "").strip()
            if not text:
                row.error = "Missing text in the selected column."
            elif len(text) > settings.max_text_chars:
                row.error = f"Text is longer than {settings.max_text_chars} characters."
        job = BatchJob(
            id=str(uuid.uuid4()), model=model, text_column=text_column,
            columns=parsed.columns, rows=parsed.rows, save_history=save_history,
        )
        with self._lock:
            self._jobs[job.id] = job
            while len(self._jobs) > MAX_JOBS:
                self._jobs.popitem(last=False)
        thread = threading.Thread(target=self._run, args=(job,), daemon=True, name=f"batch-{job.id[:8]}")
        thread.start()
        return job

    def get(self, job_id: str) -> BatchJob | None:
        with self._lock:
            return self._jobs.get(job_id)

    def cancel(self, job_id: str) -> BatchJob | None:
        job = self.get(job_id)
        if job is not None and job.status in ("queued", "running"):
            job.cancel_event.set()
        return job

    # ---------- worker ----------
    def _run(self, job: BatchJob) -> None:
        job.status = "running"
        valid = [r for r in job.rows if not r.error]
        batch_size = settings.batch_roberta_size if job.model == "roberta" else settings.batch_lr_size
        started = time.perf_counter()
        db = SessionLocal() if job.save_history else None
        try:
            for start in range(0, len(valid), batch_size):
                if job.cancel_event.is_set():
                    job.status = "cancelled"
                    break
                chunk = valid[start:start + batch_size]
                texts = [r.original[job.text_column].strip() for r in chunk]
                try:
                    probs, chunks, ms = sentiment_service.predict(texts, job.model)
                except ModelUnavailableError as exc:
                    job.status = "failed"
                    job.error = exc.detail
                    break
                except Exception:  # isolate unexpected chunk failures; keep the rest of the job
                    logger.exception("Batch chunk failed")
                    with job.lock:
                        for r in chunk:
                            r.error = "Prediction failed for this row."
                    continue
                per_item = ms / max(len(chunk), 1)
                records = []
                with job.lock:
                    for r, text, row_probs, n_chunks in zip(chunk, texts, probs, chunks):
                        pred = sentiment_service.build_prediction(text, row_probs, n_chunks, job.model, per_item)
                        job.results[r.row_number] = pred
                        if db is not None:
                            records.append(AnalysisRecord(
                                input_text=text,
                                predicted_sentiment=pred["sentiment"].lower(),
                                confidence=pred["confidence"],
                                positive_probability=pred["probabilities"]["positive"],
                                negative_probability=pred["probabilities"]["negative"],
                                neutral_probability=pred["probabilities"]["neutral"],
                                model_name=job.model,
                                processing_time_ms=pred["processing_time_ms"],
                                word_count=pred["word_count"],
                                character_count=pred["character_count"],
                                is_uncertain=pred["is_uncertain"],
                                source_type="batch",
                                batch_id=job.id,
                                created_at=utcnow(),
                            ))
                    job.processing_ms = (time.perf_counter() - started) * 1000
                if db is not None and records:
                    db.add_all(records)
                    db.commit()
            else:
                job.status = "completed"
            if job.status == "running":
                job.status = "completed"
        finally:
            job.processing_ms = (time.perf_counter() - started) * 1000
            if db is not None:
                db.close()
            logger.info("Batch %s finished with status %s (%d rows)", job.id[:8], job.status, job.total)

    # ---------- snapshots ----------
    def status(self, job: BatchJob) -> dict:
        with job.lock:
            preds = list(job.results.values())
            processed = len(preds)
            counts = {"positive": 0, "negative": 0, "neutral": 0}
            for p in preds:
                counts[p["sentiment"].lower()] += 1
            failed = sum(1 for r in job.rows if r.error)
            avg = (sum(p["confidence"] for p in preds) / processed) if processed else None
            valid_total = len([r for r in job.rows if not r.error])
            progress = (processed / valid_total) if valid_total else 1.0
            return {
                "job_id": job.id,
                "status": job.status,
                "model": job.model,
                "total": job.total,
                "processed": processed,
                "failed": failed,
                "positive": counts["positive"],
                "negative": counts["negative"],
                "neutral": counts["neutral"],
                "average_confidence": avg,
                "processing_time_ms": round(job.processing_ms, 2),
                "progress": round(progress, 4),
                "error": job.error,
                "text_column": job.text_column,
                "columns": job.columns,
            }

    def result_rows(self, job: BatchJob) -> list[dict]:
        with job.lock:
            out = []
            for r in job.rows:
                text = r.original.get(job.text_column, "") if r.original else ""
                base = {"row_number": r.row_number, "text": text, "status": "failed" if r.error else "ok",
                        "error": r.error,
                        "sentiment": None, "confidence": None, "positive_probability": None,
                        "negative_probability": None, "neutral_probability": None, "model": None}
                pred = job.results.get(r.row_number)
                if pred:
                    base.update({
                        "status": "ok", "error": None,
                        "sentiment": pred["sentiment"],
                        "confidence": pred["confidence"],
                        "positive_probability": pred["probabilities"]["positive"],
                        "negative_probability": pred["probabilities"]["negative"],
                        "neutral_probability": pred["probabilities"]["neutral"],
                        "model": job.model,
                    })
                out.append(base)
            return out

    def export_csv(self, job: BatchJob) -> str:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([csv_safe(c) for c in job.columns] + RESULT_COLUMNS)
        with job.lock:
            for r in job.rows:
                original = [csv_safe(r.original.get(c, "")) for c in job.columns] if r.original else [
                    "" for _ in job.columns]
                pred = job.results.get(r.row_number)
                if pred:
                    tail = [
                        pred["sentiment"],
                        f"{pred['confidence']:.4f}",
                        f"{pred['probabilities']['positive']:.4f}",
                        f"{pred['probabilities']['negative']:.4f}",
                        f"{pred['probabilities']['neutral']:.4f}",
                        job.model,
                        "",
                    ]
                else:
                    err = r.error or "Not processed (the job was cancelled or stopped)."
                    tail = ["", "", "", "", "", job.model, err]
                writer.writerow(original + [csv_safe(v) for v in tail])
        return buf.getvalue()


batch_manager = BatchManager()
