"""Pydantic request and response schemas. These mirror frontend/src/types/api.ts."""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Sentiment = Literal["Positive", "Negative", "Neutral"]
ModelKey = Literal["roberta", "logistic_regression"]


class Probabilities(BaseModel):
    positive: float
    negative: float
    neutral: float


class AnalyzeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    model: ModelKey = "roberta"
    save_history: bool = True

    @field_validator("text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Feedback cannot be empty or only spaces.")
        return v


class PredictionOut(BaseModel):
    id: Optional[int] = None
    text: str
    sentiment: Sentiment
    confidence: float
    probabilities: Probabilities
    model: ModelKey
    model_label: str
    processing_time_ms: float
    word_count: int
    character_count: int
    is_uncertain: bool
    uncertainty_message: Optional[str] = None
    chunks: int = 1
    timestamp: datetime
    saved: bool = False


class ExplainRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    model: ModelKey = "roberta"

    @field_validator("text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Feedback cannot be empty or only spaces.")
        return v


class ExplainPhrase(BaseModel):
    phrase: str
    contribution: float
    polarity: Literal["positive", "negative", "neutral"]


class ExplainOut(BaseModel):
    sentiment: Sentiment
    model: ModelKey
    method: Literal["feature_contribution", "occlusion"]
    phrases: list[ExplainPhrase]
    note: str
    truncated: bool = False


class HistoryItem(BaseModel):
    id: int
    text: str
    sentiment: Sentiment
    confidence: float
    probabilities: Probabilities
    model: str
    processing_time_ms: float
    word_count: int
    character_count: int
    is_uncertain: bool
    source_type: str
    batch_id: Optional[str]
    timestamp: datetime


class HistoryPage(BaseModel):
    items: list[HistoryItem]
    total: int
    page: int
    page_size: int


class DeleteSelectedRequest(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=1000)


class DeleteResult(BaseModel):
    deleted: int


class ModelInfo(BaseModel):
    key: ModelKey
    label: str
    type: str
    status: Literal["ready", "not_trained", "not_loaded", "loading", "unavailable"]
    detail: Optional[str] = None
    device: Optional[str] = None
    is_default: bool = False


class HealthOut(BaseModel):
    status: Literal["ok"]
    version: str
    database: Literal["ok"]
    device: str
    models: list[ModelInfo]


class SummaryOut(BaseModel):
    total: int
    positive: int
    negative: int
    neutral: int
    positive_pct: float
    negative_pct: float
    neutral_pct: float
    average_confidence: Optional[float]


class TrendPoint(BaseModel):
    date: str
    positive: int
    negative: int
    neutral: int
    total: int


class TrendsOut(BaseModel):
    points: list[TrendPoint]


class ConfidenceBin(BaseModel):
    label: str
    lower: float
    upper: float
    count: int


class DistributionOut(BaseModel):
    counts: dict[str, int]
    confidence_histogram: list[ConfidenceBin]


class BatchPreview(BaseModel):
    columns: list[str]
    sample_rows: list[dict[str, str]]
    total_rows: int
    suggested_text_column: Optional[str]


class BatchStart(BaseModel):
    job_id: str
    status: str
    total: int


class BatchStatus(BaseModel):
    job_id: str
    status: Literal["queued", "running", "completed", "cancelled", "failed"]
    model: str
    total: int
    processed: int
    failed: int
    positive: int
    negative: int
    neutral: int
    average_confidence: Optional[float]
    processing_time_ms: float
    progress: float
    error: Optional[str] = None
    text_column: str
    columns: list[str]


class BatchRowOut(BaseModel):
    row_number: int
    text: str
    status: Literal["ok", "failed"]
    error: Optional[str] = None
    sentiment: Optional[Sentiment] = None
    confidence: Optional[float] = None
    positive_probability: Optional[float] = None
    negative_probability: Optional[float] = None
    neutral_probability: Optional[float] = None
    model: Optional[str] = None


class BatchResultsPage(BaseModel):
    items: list[BatchRowOut]
    total: int
    page: int
    page_size: int


class ModelMetricsOut(BaseModel):
    key: str
    status: Literal["available", "not_evaluated"]
    data: Optional[dict] = None
    message: Optional[str] = None
