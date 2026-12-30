"""Analysis history: search, filter, sort, paginate, view, delete, export."""
import io
import csv
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.database.models import AnalysisRecord
from app.database.session import get_db
from app.schemas.schemas import DeleteResult, DeleteSelectedRequest, HistoryItem, HistoryPage
from app.services.history_service import (
    PERIODS,
    apply_sort,
    csv_safe,
    filtered_query,
    period_bounds,
    to_history_dict,
)

router = APIRouter(prefix="/api/history", tags=["history"])
MAX_EXPORT_ROWS = 10000
SentimentFilter = Optional[Literal["Positive", "Negative", "Neutral"]]
SortKey = Literal["newest", "oldest", "confidence_desc", "confidence_asc"]


def _bounds(period: str, start: Optional[date], end: Optional[date], tz: int):
    try:
        return period_bounds(period, start, end, tz)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


def _filters(q, sentiment, model, period, start, end, tz):
    lo, hi = _bounds(period, start, end, tz)
    return filtered_query(
        q=q,
        sentiment=sentiment.lower() if sentiment else None,
        model=model,
        lo=lo,
        hi=hi,
    )


@router.get("", response_model=HistoryPage, summary="List saved analyses")
def list_history(
    q: Optional[str] = Query(None, max_length=200),
    sentiment: SentimentFilter = None,
    model: Optional[Literal["roberta", "logistic_regression"]] = None,
    period: str = Query("all"),
    start: Optional[date] = None,
    end: Optional[date] = None,
    tz_offset_minutes: int = Query(0, ge=-900, le=900),
    sort: SortKey = "newest",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if period not in PERIODS:
        raise HTTPException(status_code=422, detail=f"period must be one of {PERIODS}")
    stmt = _filters(q, sentiment, model, period, start, end, tz_offset_minutes)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(apply_sort(stmt, sort).offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [to_history_dict(r) for r in rows], "total": int(total or 0),
            "page": page, "page_size": page_size}


@router.get("/export", summary="Export filtered history as CSV")
def export_history(
    q: Optional[str] = Query(None, max_length=200),
    sentiment: SentimentFilter = None,
    model: Optional[Literal["roberta", "logistic_regression"]] = None,
    period: str = Query("all"),
    start: Optional[date] = None,
    end: Optional[date] = None,
    tz_offset_minutes: int = Query(0, ge=-900, le=900),
    db: Session = Depends(get_db),
):
    stmt = _filters(q, sentiment, model, period, start, end, tz_offset_minutes)
    rows = db.scalars(apply_sort(stmt, "newest").limit(MAX_EXPORT_ROWS)).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "created_at_utc", "feedback", "sentiment", "confidence",
                     "positive_probability", "negative_probability", "neutral_probability",
                     "model", "word_count", "character_count", "source_type", "batch_id"])
    for r in rows:
        writer.writerow([
            r.id, r.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"), csv_safe(r.input_text),
            r.predicted_sentiment.capitalize(), f"{r.confidence:.4f}",
            f"{r.positive_probability:.4f}", f"{r.negative_probability:.4f}",
            f"{r.neutral_probability:.4f}", r.model_name, r.word_count, r.character_count,
            r.source_type, r.batch_id or "",
        ])
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sentiscope_history.csv"'},
    )


@router.get("/{record_id}", response_model=HistoryItem, summary="View one saved analysis")
def get_history_item(record_id: int, db: Session = Depends(get_db)):
    record = db.get(AnalysisRecord, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="That analysis was not found. It may have been deleted.")
    return to_history_dict(record)


@router.post("/delete", response_model=DeleteResult, summary="Delete selected analyses")
def delete_selected(body: DeleteSelectedRequest, db: Session = Depends(get_db)):
    result = db.execute(delete(AnalysisRecord).where(AnalysisRecord.id.in_(body.ids)))
    db.commit()
    return {"deleted": int(result.rowcount or 0)}


@router.delete("/{record_id}", response_model=DeleteResult, summary="Delete one analysis")
def delete_one(record_id: int, db: Session = Depends(get_db)):
    result = db.execute(delete(AnalysisRecord).where(AnalysisRecord.id == record_id))
    db.commit()
    if not result.rowcount:
        raise HTTPException(status_code=404, detail="That analysis was not found.")
    return {"deleted": 1}


@router.delete("", response_model=DeleteResult, summary="Clear all saved analyses")
def clear_history(db: Session = Depends(get_db)):
    result = db.execute(delete(AnalysisRecord))
    db.commit()
    return {"deleted": int(result.rowcount or 0)}
