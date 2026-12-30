import { apiRequest } from "@/lib/api";
import type {
  BatchPreview,
  BatchResultsPage,
  BatchStart,
  BatchStatus,
  ComparisonPayload,
  Distribution,
  HistoryPage,
  MetricsPayload,
  ModelInfo,
  ModelKey,
  Prediction,
  Summary,
  TrendPoint,
} from "@/types/api";

export interface PeriodFilter {
  period: "today" | "7d" | "30d" | "all" | "custom";
  start?: string;
  end?: string;
  model?: ModelKey | "";
}

/** Minutes east of UTC for the browser's time zone. India (IST) is +330. */
export function timezoneOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

function periodQuery(f: PeriodFilter): string {
  const p = new URLSearchParams({ period: f.period, tz_offset_minutes: String(timezoneOffsetMinutes()) });
  if (f.period === "custom" && f.start && f.end) {
    p.set("start", f.start);
    p.set("end", f.end);
  }
  if (f.model) p.set("model", f.model);
  return p.toString();
}

export const sentimentApi = {
  analyze: (text: string, model: ModelKey, saveHistory: boolean, signal?: AbortSignal) =>
    apiRequest<Prediction>("/analyze", {
      method: "POST",
      body: JSON.stringify({ text, model, save_history: saveHistory }),
      signal,
    }),

  models: () => apiRequest<ModelInfo[]>("/models"),

  recentHistory: (pageSize = 5) => apiRequest<HistoryPage>(`/history?page_size=${pageSize}&sort=newest`),

  summary: (f: PeriodFilter) => apiRequest<Summary>(`/analytics/summary?${periodQuery(f)}`),
  trends: (f: PeriodFilter) => apiRequest<{ points: TrendPoint[] }>(`/analytics/trends?${periodQuery(f)}`),
  distribution: (f: PeriodFilter) => apiRequest<Distribution>(`/analytics/distribution?${periodQuery(f)}`),

  historyPage: (params: URLSearchParams) => apiRequest<HistoryPage>(`/history?${params.toString()}`),
  deleteHistory: (id: number) => apiRequest<{ deleted: number }>(`/history/${id}`, { method: "DELETE" }),
  deleteSelected: (ids: number[]) =>
    apiRequest<{ deleted: number }>("/history/delete", { method: "POST", body: JSON.stringify({ ids }) }),
  clearHistory: () => apiRequest<{ deleted: number }>("/history", { method: "DELETE" }),

  batchPreview: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiRequest<BatchPreview>("/batch/preview", { method: "POST", body });
  },
  batchStart: (body: FormData) => apiRequest<BatchStart>("/batch/analyze", { method: "POST", body }),
  batchStatus: (jobId: string) => apiRequest<BatchStatus>(`/batch/${jobId}`),
  batchResults: (jobId: string, params: URLSearchParams) =>
    apiRequest<BatchResultsPage>(`/batch/${jobId}/results?${params.toString()}`),
  batchCancel: (jobId: string) => apiRequest<BatchStatus>(`/batch/${jobId}/cancel`, { method: "POST" }),

  metrics: () => apiRequest<MetricsPayload>("/models/metrics"),
  comparison: () => apiRequest<ComparisonPayload>("/models/comparison"),
};
