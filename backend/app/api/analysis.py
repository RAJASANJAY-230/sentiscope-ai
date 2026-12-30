"""Health, model list, single-text analysis, and explanations."""
import logging

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.schemas.schemas import (
    AnalyzeRequest,
    ExplainOut,
    ExplainRequest,
    HealthOut,
    ModelInfo,
    PredictionOut,
)
from app.services.history_service import find_recent_duplicate, save_prediction
from app.services.sentiment_service import sentiment_service

logger = logging.getLogger("sentiscope.api")
router = APIRouter(prefix="/api", tags=["analysis"])


@router.get("/health", response_model=HealthOut, summary="Backend health and model readiness")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))  # database connectivity check
    models = sentiment_service.model_statuses()
    return {
        "status": "ok",
        "version": settings.app_version,
        "database": "ok",
        "device": sentiment_service.device_name(),
        "models": models,
    }


@router.get("/models", response_model=list[ModelInfo], summary="Model availability")
def list_models():
    return sentiment_service.model_statuses()


@router.post("/analyze", response_model=PredictionOut, summary="Analyze one piece of feedback")
def analyze(req: AnalyzeRequest, db: Session = Depends(get_db)):
    probs, chunks, elapsed_ms = sentiment_service.predict([req.text], req.model)
    pred = sentiment_service.build_prediction(req.text, probs[0], chunks[0], req.model, elapsed_ms)

    record_id = None
    saved = False
    if req.save_history:
        duplicate = find_recent_duplicate(db, req.text, req.model)
        if duplicate is not None:
            record_id = duplicate.id          # repeated request: reuse, do not save twice
        else:
            record_id = save_prediction(db, pred).id
        saved = True
    pred["id"] = record_id
    pred["saved"] = saved
    logger.info("analyze model=%s chars=%d saved=%s", req.model, len(req.text), saved)  # never log text
    return pred


@router.post("/explain", response_model=ExplainOut, summary="Explain which words influenced the prediction")
def explain(req: ExplainRequest):
    return sentiment_service.explain(req.text, req.model)
