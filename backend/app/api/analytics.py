"""Analytics endpoints. All values are SQL aggregates over stored analysis records."""
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.schemas import DistributionOut, SummaryOut, TrendsOut
from app.services import analytics_service as svc
from app.services.history_service import PERIODS, period_bounds

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
ModelFilter = Optional[Literal["roberta", "logistic_regression"]]


def _range(period, start, end, tz):
    if period not in PERIODS:
        raise HTTPException(status_code=422, detail=f"period must be one of {PERIODS}")
    try:
        return period_bounds(period, start, end, tz)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/summary", response_model=SummaryOut, summary="Totals, percentages, average confidence")
def summary(period: str = Query("all"), start: Optional[date] = None, end: Optional[date] = None,
            model: ModelFilter = None, tz_offset_minutes: int = Query(0, ge=-900, le=900),
            db: Session = Depends(get_db)):
    lo, hi = _range(period, start, end, tz_offset_minutes)
    return svc.summary(db, lo, hi, model)


@router.get("/trends", response_model=TrendsOut, summary="Daily sentiment counts")
def trends(period: str = Query("all"), start: Optional[date] = None, end: Optional[date] = None,
           model: ModelFilter = None, tz_offset_minutes: int = Query(0, ge=-900, le=900),
           db: Session = Depends(get_db)):
    lo, hi = _range(period, start, end, tz_offset_minutes)
    return {"points": svc.trends(db, lo, hi, model, tz_offset_minutes)}


@router.get("/distribution", response_model=DistributionOut, summary="Sentiment counts and confidence histogram")
def distribution(period: str = Query("all"), start: Optional[date] = None, end: Optional[date] = None,
                 model: ModelFilter = None, tz_offset_minutes: int = Query(0, ge=-900, le=900),
                 db: Session = Depends(get_db)):
    lo, hi = _range(period, start, end, tz_offset_minutes)
    return svc.distribution(db, lo, hi, model)
