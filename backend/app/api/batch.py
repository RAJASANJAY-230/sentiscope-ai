"""Batch analysis: preview, start, poll, paginate results, cancel, download."""
from typing import Literal, Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse

from app.core.config import settings
from app.schemas.schemas import BatchPreview, BatchResultsPage, BatchStart, BatchStatus
from app.services.batch_service import batch_manager
from app.services.csv_utils import (
    CsvValidationError,
    parse_csv_bytes,
    parse_pasted_comments,
    suggest_text_column,
)
from app.services.sentiment_service import sentiment_service

router = APIRouter(prefix="/api/batch", tags=["batch"])
ModelKey = Literal["roberta", "logistic_regression"]


def _read_upload(file: UploadFile) -> bytes:
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        mb = settings.max_upload_bytes // (1024 * 1024)
        raise CsvValidationError(f"File is larger than {mb} MB. Split it into smaller files.")
    return data


@router.post("/preview", response_model=BatchPreview, summary="Preview columns and first rows of a CSV")
def preview(file: UploadFile = File(...)):
    if not (file.filename or "").lower().endswith((".csv", ".txt")):
        raise CsvValidationError("Upload a .csv file.")
    parsed = parse_csv_bytes(_read_upload(file))
    valid_rows = [r for r in parsed.rows if not r.error]
    return {
        "columns": parsed.columns,
        "sample_rows": [r.original for r in valid_rows[:5]],
        "total_rows": len(parsed.rows),
        "suggested_text_column": suggest_text_column(parsed.columns),
    }


@router.post("/analyze", response_model=BatchStart, status_code=202,
             summary="Start a batch job from a CSV upload or pasted comments")
def start_batch(
    file: Optional[UploadFile] = File(None),
    comments: Optional[str] = Form(None),
    text_column: Optional[str] = Form(None),
    model: ModelKey = Form("roberta"),
    save_history: bool = Form(True),
):
    if file is not None and file.filename:
        if not file.filename.lower().endswith((".csv", ".txt")):
            raise CsvValidationError("Upload a .csv file.")
        parsed = parse_csv_bytes(_read_upload(file))
        column = text_column or suggest_text_column(parsed.columns)
        if not column:
            raise CsvValidationError("Choose the text column to analyze.")
    elif comments and comments.strip():
        parsed = parse_pasted_comments(comments)
        column = "comment"
    else:
        raise HTTPException(status_code=422, detail="Upload a CSV file or paste comments to analyze.")

    # Fail early and clearly if the chosen model cannot be used (no silent substitution).
    sentiment_service.ensure_available(model)

    job = batch_manager.create(parsed, column, model, save_history)
    return {"job_id": job.id, "status": job.status, "total": job.total}


@router.get("/{job_id}", response_model=BatchStatus, summary="Batch progress and summary")
def get_batch(job_id: str):
    job = _require_job(job_id)
    return batch_manager.status(job)


@router.get("/{job_id}/results", response_model=BatchResultsPage, summary="Searchable, sortable, paginated rows")
def batch_results(
    job_id: str,
    q: Optional[str] = Query(None, max_length=200),
    sentiment: Optional[Literal["Positive", "Negative", "Neutral"]] = None,
    sort: Literal["row", "confidence_desc", "confidence_asc"] = "row",
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
):
    job = _require_job(job_id)
    rows = batch_manager.result_rows(job)
    if q:
        needle = q.strip().lower()
        rows = [r for r in rows if needle in r["text"].lower()]
    if sentiment:
        rows = [r for r in rows if r["sentiment"] == sentiment]
    if sort == "confidence_desc":
        rows.sort(key=lambda r: (r["confidence"] is None, -(r["confidence"] or 0)))
    elif sort == "confidence_asc":
        rows.sort(key=lambda r: (r["confidence"] is None, r["confidence"] or 0))
    total = len(rows)
    start = (page - 1) * page_size
    return {"items": rows[start:start + page_size], "total": total, "page": page, "page_size": page_size}


@router.post("/{job_id}/cancel", response_model=BatchStatus, summary="Request cancellation of an active job")
def cancel_batch(job_id: str):
    job = batch_manager.cancel(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="That batch job was not found. It may have expired.")
    return batch_manager.status(job)


@router.get("/{job_id}/download", summary="Download analyzed results as CSV")
def download_batch(job_id: str):
    job = _require_job(job_id)
    content = batch_manager.export_csv(job)
    return StreamingResponse(
        iter([content]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="sentiscope_batch_{job.id[:8]}.csv"'},
    )


def _require_job(job_id: str):
    job = batch_manager.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="That batch job was not found. It may have expired.")
    return job
