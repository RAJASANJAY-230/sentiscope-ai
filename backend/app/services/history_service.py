"""Saving and querying analysis records. All queries use SQLAlchemy parameter binding."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import Select, and_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.models import AnalysisRecord, utcnow

PERIODS = ("today", "7d", "30d", "all", "custom")


def period_bounds(period: str, start: date | None, end: date | None, tz_offset_minutes: int
                  ) -> tuple[datetime | None, datetime | None]:
    """Convert a user-facing period into a UTC [start, end) range.

    `tz_offset_minutes` is the user's offset east of UTC (India = 330), so "today" means
    the user's local day, not the UTC day.
    """
    if period == "all":
        return None, None
    offset = timedelta(minutes=tz_offset_minutes)
    local_now = utcnow() + offset
    local_today = datetime(local_now.year, local_now.month, local_now.day)
    if period == "today":
        lo, hi = local_today, local_today + timedelta(days=1)
    elif period == "7d":
        lo, hi = local_today - timedelta(days=6), local_today + timedelta(days=1)
    elif period == "30d":
        lo, hi = local_today - timedelta(days=29), local_today + timedelta(days=1)
    elif period == "custom":
        if start is None or end is None:
            raise ValueError("Custom range needs both start and end dates.")
        if end < start:
            raise ValueError("End date must be on or after the start date.")
        lo = datetime(start.year, start.month, start.day)
        hi = datetime(end.year, end.month, end.day) + timedelta(days=1)
    else:
        raise ValueError(f"Unknown period '{period}'.")
    return lo - offset, hi - offset


def filtered_query(*, q: str | None = None, sentiment: str | None = None, model: str | None = None,
                   lo: datetime | None = None, hi: datetime | None = None,
                   source_type: str | None = None, batch_id: str | None = None) -> Select:
    conditions = []
    if q:
        conditions.append(AnalysisRecord.input_text.ilike(f"%{q.strip()}%"))
    if sentiment:
        conditions.append(AnalysisRecord.predicted_sentiment == sentiment)
    if model:
        conditions.append(AnalysisRecord.model_name == model)
    if lo is not None:
        conditions.append(AnalysisRecord.created_at >= lo)
    if hi is not None:
        conditions.append(AnalysisRecord.created_at < hi)
    if source_type:
        conditions.append(AnalysisRecord.source_type == source_type)
    if batch_id:
        conditions.append(AnalysisRecord.batch_id == batch_id)
    stmt = select(AnalysisRecord)
    if conditions:
        stmt = stmt.where(and_(*conditions))
    return stmt


def save_prediction(db: Session, pred: dict, *, source_type: str = "single",
                    batch_id: str | None = None) -> AnalysisRecord:
    record = AnalysisRecord(
        input_text=pred["text"],
        predicted_sentiment=pred["sentiment"].lower(),
        confidence=pred["confidence"],
        positive_probability=pred["probabilities"]["positive"],
        negative_probability=pred["probabilities"]["negative"],
        neutral_probability=pred["probabilities"]["neutral"],
        model_name=pred["model"],
        processing_time_ms=pred["processing_time_ms"],
        word_count=pred["word_count"],
        character_count=pred["character_count"],
        is_uncertain=pred["is_uncertain"],
        source_type=source_type,
        batch_id=batch_id,
        created_at=utcnow(),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def find_recent_duplicate(db: Session, text: str, model: str) -> AnalysisRecord | None:
    """Avoid saving the same single analysis twice when a request is repeated quickly."""
    cutoff = utcnow() - timedelta(seconds=settings.dedupe_window_seconds)
    return db.scalars(
        select(AnalysisRecord)
        .where(AnalysisRecord.input_text == text, AnalysisRecord.model_name == model,
               AnalysisRecord.source_type == "single", AnalysisRecord.created_at >= cutoff)
        .order_by(AnalysisRecord.created_at.desc())
        .limit(1)
    ).first()


def to_history_dict(r: AnalysisRecord) -> dict:
    return {
        "id": r.id,
        "text": r.input_text,
        "sentiment": r.predicted_sentiment.capitalize(),
        "confidence": r.confidence,
        "probabilities": {
            "positive": r.positive_probability,
            "negative": r.negative_probability,
            "neutral": r.neutral_probability,
        },
        "model": r.model_name,
        "processing_time_ms": r.processing_time_ms,
        "word_count": r.word_count,
        "character_count": r.character_count,
        "is_uncertain": r.is_uncertain,
        "source_type": r.source_type,
        "batch_id": r.batch_id,
        "timestamp": _utc_aware(r.created_at),
    }


def _utc_aware(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc)


SORTS = {
    "newest": (AnalysisRecord.created_at.desc(), AnalysisRecord.id.desc()),
    "oldest": (AnalysisRecord.created_at.asc(), AnalysisRecord.id.asc()),
    "confidence_desc": (AnalysisRecord.confidence.desc(), AnalysisRecord.id.desc()),
    "confidence_asc": (AnalysisRecord.confidence.asc(), AnalysisRecord.id.asc()),
}


def apply_sort(stmt: Select, sort: str) -> Select:
    order = SORTS.get(sort, SORTS["newest"])
    return stmt.order_by(*order)


def csv_safe(value) -> str:
    """Prevent spreadsheet formula injection: neutralize cells starting with = + - @ tab or CR."""
    if value is None:
        return ""
    text = str(value)
    if text[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


__all__ = ["PERIODS", "period_bounds", "filtered_query", "save_prediction", "find_recent_duplicate",
           "to_history_dict", "apply_sort", "csv_safe"]
