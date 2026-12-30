// Types mirror backend/app/schemas/schemas.py. Keep the two files in sync.

export type Sentiment = "Positive" | "Negative" | "Neutral";
export type ModelKey = "roberta" | "logistic_regression";

export interface Probabilities {
  positive: number;
  negative: number;
  neutral: number;
}

export interface Prediction {
  id: number | null;
  text: string;
  sentiment: Sentiment;
  confidence: number;
  probabilities: Probabilities;
  model: ModelKey;
  model_label: string;
  processing_time_ms: number;
  word_count: number;
  character_count: number;
  is_uncertain: boolean;
  uncertainty_message: string | null;
  chunks: number;
  timestamp: string;
  saved: boolean;
}

export interface ExplainPhrase {
  phrase: string;
  contribution: number;
  polarity: "positive" | "negative" | "neutral";
}

export interface Explanation {
  sentiment: Sentiment;
  model: ModelKey;
  method: "feature_contribution" | "occlusion";
  phrases: ExplainPhrase[];
  note: string;
  truncated: boolean;
}

export interface HistoryItem {
  id: number;
  text: string;
  sentiment: Sentiment;
  confidence: number;
  probabilities: Probabilities;
  model: string;
  processing_time_ms: number;
  word_count: number;
  character_count: number;
  is_uncertain: boolean;
  source_type: string;
  batch_id: string | null;
  timestamp: string;
}

export interface HistoryPage {
  items: HistoryItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface ModelInfo {
  key: ModelKey;
  label: string;
  type: string;
  status: "ready" | "not_trained" | "not_loaded" | "loading" | "unavailable";
  detail: string | null;
  device: string | null;
  is_default: boolean;
}

export interface Health {
  status: "ok";
  version: string;
  database: "ok";
  device: string;
  models: ModelInfo[];
}

export interface Summary {
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  positive_pct: number;
  negative_pct: number;
  neutral_pct: number;
  average_confidence: number | null;
}

export interface TrendPoint {
  date: string;
  positive: number;
  negative: number;
  neutral: number;
  total: number;
}

export interface ConfidenceBin {
  label: string;
  lower: number;
  upper: number;
  count: number;
}

export interface Distribution {
  counts: { positive: number; negative: number; neutral: number };
  confidence_histogram: ConfidenceBin[];
}

export interface BatchPreview {
  columns: string[];
  sample_rows: Record<string, string>[];
  total_rows: number;
  suggested_text_column: string | null;
}

export interface BatchStart {
  job_id: string;
  status: string;
  total: number;
}

export interface BatchStatus {
  job_id: string;
  status: "queued" | "running" | "completed" | "cancelled" | "failed";
  model: string;
  total: number;
  processed: number;
  failed: number;
  positive: number;
  negative: number;
  neutral: number;
  average_confidence: number | null;
  processing_time_ms: number;
  progress: number;
  error: string | null;
  text_column: string;
  columns: string[];
}

export interface BatchRow {
  row_number: number;
  text: string;
  status: "ok" | "failed";
  error: string | null;
  sentiment: Sentiment | null;
  confidence: number | null;
  positive_probability: number | null;
  negative_probability: number | null;
  neutral_probability: number | null;
  model: string | null;
}

export interface BatchResultsPage {
  items: BatchRow[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; model?: string; status?: string };
}

export interface ModelEvaluation {
  key: string;
  status: "available" | "not_evaluated";
  data: Record<string, unknown> | null;
  message: string | null;
}

export interface MetricsPayload {
  logistic_regression: ModelEvaluation;
  roberta: ModelEvaluation;
  training: Record<string, unknown> | null;
  diagnostics: Record<string, unknown> | null;
}

export interface ComparisonPayload {
  status: "available" | "not_evaluated";
  message?: string;
  [key: string]: unknown;
}
