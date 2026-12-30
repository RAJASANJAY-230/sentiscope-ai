"""Analytics computed with SQL aggregates over stored analysis records. No dummy data."""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Integer, cast, func, select
from sqlalchemy.orm import Session

from app.database.models import AnalysisRecord
from app.services.history_service import period_bounds

SENTIMENTS = ("positive", "negative", "neutral")


def _conditions(lo: datetime | None, hi: datetime | None, model: str | None) -> list:
    conds = []
    if lo is not None:
        conds.append(AnalysisRecord.created_at >= lo)
    if hi is not None:
        conds.append(AnalysisRecord.created_at < hi)
    if model:
        conds.append(AnalysisRecord.model_name == model)
    return conds


def resolve_filters(period: str, start: date | None, end: date | None, tz_offset_minutes: int):
    return period_bounds(period, start, end, tz_offset_minutes)


def summary(db: Session, lo, hi, model) -> dict:
    stmt = (
        select(AnalysisRecord.predicted_sentiment, func.count(), func.avg(AnalysisRecord.confidence))
        .where(*_conditions(lo, hi, model))
        .group_by(AnalysisRecord.predicted_sentiment)
    )
    counts = {s: 0 for s in SENTIMENTS}
    weighted_conf_sum = 0.0
    total = 0
    for sentiment, n, avg_conf in db.execute(stmt).all():
        if sentiment in counts:
            counts[sentiment] = int(n)
            total += int(n)
            weighted_conf_sum += float(avg_conf or 0) * int(n)
    pct = lambda v: round(100.0 * v / total, 1) if total else 0.0  # noqa: E731
    return {
        "total": total,
        "positive": counts["positive"],
        "negative": counts["negative"],
        "neutral": counts["neutral"],
        "positive_pct": pct(counts["positive"]),
        "negative_pct": pct(counts["negative"]),
        "neutral_pct": pct(counts["neutral"]),
        "average_confidence": (weighted_conf_sum / total) if total else None,
    }


def trends(db: Session, lo, hi, model, tz_offset_minutes: int) -> list[dict]:
    day = func.date(AnalysisRecord.created_at, f"{int(tz_offset_minutes)} minutes")
    stmt = (
        select(day.label("day"), AnalysisRecord.predicted_sentiment, func.count())
        .where(*_conditions(lo, hi, model))
        .group_by("day", AnalysisRecord.predicted_sentiment)
        .order_by("day")
    )
    by_day: dict[str, dict] = {}
    for day_str, sentiment, n in db.execute(stmt).all():
        entry = by_day.setdefault(day_str, {"date": day_str, "positive": 0, "negative": 0,
                                            "neutral": 0, "total": 0})
        if sentiment in SENTIMENTS:
            entry[sentiment] = int(n)
            entry["total"] += int(n)
    return [by_day[k] for k in sorted(by_day)]


def distribution(db: Session, lo, hi, model) -> dict:
    conds = _conditions(lo, hi, model)
    count_stmt = (
        select(AnalysisRecord.predicted_sentiment, func.count())
        .where(*conds).group_by(AnalysisRecord.predicted_sentiment)
    )
    counts = {s: 0 for s in SENTIMENTS}
    for sentiment, n in db.execute(count_stmt).all():
        if sentiment in counts:
            counts[sentiment] = int(n)

    # Confidence histogram: 10 bins of width 0.1; a confidence of exactly 1.0 falls in the last bin.
    bin_expr = func.min(cast(AnalysisRecord.confidence * 10, Integer), 9)
    hist_stmt = select(bin_expr.label("bin"), func.count()).where(*conds).group_by("bin")
    hist = {int(b): int(n) for b, n in db.execute(hist_stmt).all() if b is not None}
    histogram = []
    for i in range(10):
        histogram.append({
            "label": f"{i / 10:.1f}–{(i + 1) / 10:.1f}",
            "lower": i / 10,
            "upper": (i + 1) / 10,
            "count": hist.get(i, 0),
        })
    return {"counts": counts, "confidence_histogram": histogram}
