# SentiScope AI

An AI-based sentiment analysis system for short customer feedback. It classifies text as **positive**, **neutral**, or **negative** with two models:

- **TF-IDF + Logistic Regression** (scikit-learn), trained locally, CPU-only.
- **cardiffnlp/twitter-roberta-base-sentiment-latest** (Hugging Face Transformers), used as a pretrained model.

Everything runs locally. No paid AI APIs are used. The app never fabricates predictions, confidence values, or metrics. If a model is unavailable, the API returns an honest error instead of substituting another model.

Developer: Raghuveer Gandhi R. · Wyntrix Innovation OPC Private Limited (AI & ML internship).

## Features

- Single-text analysis with probabilities, confidence, uncertainty flag, and on-demand word-level explanations.
- Batch analysis from CSV upload or pasted comments, with progress, cancel, search/filter/sort, and CSV export.
- History with search, filters, pagination, selection, delete, and export (CSV values are formula-injection safe).
- Dashboard with analytics computed from stored predictions (IST-aware period filters).
- Model Performance page that reads only saved metrics files. It shows "not evaluated" when they are missing.
- Light and dark theme, responsive layout, and an About page.

## Project structure

```
sentiscope-ai/
├── backend/
│   ├── app/            FastAPI app (api/, services/, database/, schemas/, core/)
│   ├── ml/             Training, evaluation, preprocessing, RoBERTa wrapper, explanations
│   ├── tests/          47 backend tests (unit, API, transformer plumbing)
│   ├── artifacts/      Trained LR model (created by training, git-ignored)
│   ├── metrics/        Metrics JSON (created by train/evaluate, git-ignored)
│   ├── data/           SQLite database (created at runtime, git-ignored)
│   ├── requirements.txt
│   └── .env.example
├── frontend/           React + TypeScript + Vite + Tailwind + shadcn-style UI
├── sample_data/        sample_feedback.csv
└── README.md
```

## Prerequisites

- Python 3.11 or newer (3.11 is the target; tested on 3.13)
- Node.js 18 or newer with npm
- Internet access for the first RoBERTa download (about 500 MB) and for TweetEval, or your own labeled CSVs

## Windows setup (PowerShell)

```powershell
# 1. Backend
cd sentiscope-ai\backend
py -3.11 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

# 2. Train the Logistic Regression model (downloads TweetEval on first run)
python -m ml.train

# 3. Evaluate both models (RoBERTa is downloaded on first run; add --skip-roberta to skip it)
python -m ml.evaluate

# 4. Start the API (http://127.0.0.1:8000, docs at /api/docs)
uvicorn app.main:app --reload --port 8000
```

Open a second PowerShell window for the frontend:

```powershell
cd sentiscope-ai\frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to the backend.

macOS/Linux use the same commands with `source .venv/bin/activate`.

## Training with your own data

```
python -m ml.train --train-csv path/train.csv --val-csv path/val.csv --test-csv path/test.csv
```

CSVs need `text` and `label` columns, where `label` is one of `negative`, `neutral`, `positive`. Rows with conflicting or missing labels are dropped. The test split is used only by evaluation, never by training or hyperparameter selection.

## Evaluation and honesty notes

- `ml.evaluate` writes `metrics/evaluation_logistic_regression.json`, `metrics/evaluation_roberta.json` (or a status record if RoBERTa could not load), `metrics/comparison.json`, and `metrics/diagnostics.json`.
- The RoBERTa checkpoint was trained on TweetEval-style data, so its TweetEval scores are contaminated and must be labeled as such. Use an independent CSV (`--independent-csv`) for a fair comparison.
- No metrics are shipped with the repository. Numbers appear only after you run the commands above on your machine.

## API overview

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Backend and model status |
| GET | /api/models | Model statuses |
| POST | /api/analyze | Classify one text (`model`, `save_history`) |
| POST | /api/explain | Word-level explanation |
| GET | /api/history | Search, filter, paginate |
| GET | /api/history/export | CSV export |
| POST | /api/history/delete | Delete selected |
| DELETE | /api/history | Clear all |
| GET | /api/analytics/summary, /trends, /distribution | Dashboard data |
| POST | /api/batch/preview | Validate CSV or pasted comments |
| POST | /api/batch/analyze | Start batch job (202) |
| GET | /api/batch/{id}, /{id}/results, /{id}/download | Poll, page results, download |
| POST | /api/batch/{id}/cancel | Cancel job |
| GET | /api/models/metrics, /comparison | Saved metrics (or "not evaluated") |

Full interactive docs: http://127.0.0.1:8000/api/docs

## Testing

```powershell
# Backend (from backend/, venv active)
python -m pytest -q tests

# Frontend (from frontend/)
npm run typecheck
npm test
npm run build
```

The backend tests use a synthetic template-sentence fixture and a tiny randomly initialized RoBERTa-architecture model. They verify plumbing only, not model quality.

## Configuration

Copy `backend/.env.example` to `backend/.env` if you want to change defaults. Key variables: `SENTISCOPE_DATABASE_URL`, `SENTISCOPE_ARTIFACTS_DIR`, `SENTISCOPE_METRICS_DIR`, `SENTISCOPE_DATA_DIR`, `SENTISCOPE_PRELOAD_ROBERTA`, `HF_HOME`, `SENTISCOPE_CORS_ORIGINS`.

## Troubleshooting

- **RoBERTa returns 503 `model_unavailable`:** the first load needs internet access to huggingface.co. Check the network or set `HF_HOME` to a cache directory you can access.
- **"Logistic Regression not_trained":** run `python -m ml.train` first.
- **Backend offline banner in the UI:** make sure uvicorn is running on port 8000.
- **Torch install is slow:** install the CPU wheel from pytorch.org (`pip install torch --index-url https://download.pytorch.org/whl/cpu`) before `requirements.txt`.

## Deployment notes

The batch job manager runs in-process with daemon threads and in-memory state. Run a single Uvicorn worker. Batch jobs are lost on restart.

## Limitations

- Sarcasm, irony, and domain shift reduce accuracy, and the LR model is weaker than RoBERTa on informal text.
- Confidence is the model's probability, not a calibrated guarantee.
- Explanations for RoBERTa use word occlusion (capped at 60 words) and are approximate.

## Future work

Model calibration, multilingual support, a persistent job queue, and authentication for multi-user deployments.

## Licensing

The RoBERTa model is distributed under its own Hugging Face license. TweetEval has its own dataset terms. Check both before commercial use. Project code: add a license file of your choice.
