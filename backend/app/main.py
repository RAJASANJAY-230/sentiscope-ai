"""FastAPI application entry point.

Run from the backend/ folder:
    uvicorn app.main:app --reload --port 8000
Interactive API docs: http://localhost:8000/api/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import analysis, analytics, batch, history, models_api
from app.core.config import settings
from app.database.session import init_db
from app.services.csv_utils import CsvValidationError
from app.services.sentiment_service import ModelUnavailableError, sentiment_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("sentiscope")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    sentiment_service.preload()  # loads the Logistic Regression model; RoBERTa loads on first use
    logger.info("SentiScope AI backend ready")
    yield


app = FastAPI(
    title="SentiScope AI API",
    version=settings.app_version,
    description=("Sentiment analysis for feedback with TF-IDF + Logistic Regression and a pretrained "
                 "RoBERTa model. Positive, Negative, and Neutral classes."),
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),  # development origins only; configure for deployment
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def limit_request_size(request: Request, call_next):
    length = request.headers.get("content-length")
    limit = settings.max_upload_bytes + 64 * 1024
    if length and length.isdigit() and int(length) > limit:
        return JSONResponse(status_code=413, content={"error": {
            "code": "payload_too_large", "message": "The request is too large."}})
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(p) for p in first.get("loc", []) if p not in ("body", "query"))
    message = first.get("msg", "Invalid input.")
    if loc:
        message = f"{loc}: {message}"
    return JSONResponse(status_code=422, content={"error": {
        "code": "validation_error", "message": message}})


@app.exception_handler(CsvValidationError)
async def csv_error(_request: Request, exc: CsvValidationError):
    return JSONResponse(status_code=422, content={"error": {"code": "invalid_csv", "message": str(exc)}})


@app.exception_handler(ModelUnavailableError)
async def model_unavailable(_request: Request, exc: ModelUnavailableError):
    return JSONResponse(status_code=503, content={"error": {
        "code": "model_unavailable", "message": exc.detail, "model": exc.model_key, "status": exc.status}})


@app.exception_handler(Exception)
async def unexpected_error(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", type(exc).__name__)  # traceback only, no user content
    return JSONResponse(status_code=500, content={"error": {
        "code": "internal_error", "message": "Something went wrong on the server. Please try again."}})


for router in (analysis.router, history.router, analytics.router, models_api.router, batch.router):
    app.include_router(router)
