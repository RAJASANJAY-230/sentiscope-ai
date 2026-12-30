import type { ApiErrorBody } from "@/types/api";

export const API_BASE = "/api";
export const REQUEST_TIMEOUT_MS = 20000;

export class ApiError extends Error {
  status: number;
  code: string;
  model?: string;
  modelStatus?: string;

  constructor(message: string, status: number, code = "error", extra: Partial<ApiErrorBody["error"]> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.model = extra.model;
    this.modelStatus = extra.status;
  }
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

/** Fetch JSON from the backend. Throws ApiError with the backend's friendly message. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, signal, ...init } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const res = await fetch(`${API_BASE}${path}`, { ...init, headers, signal: controller.signal });
    if (!res.ok) {
      throw await toApiError(res);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (signal?.aborted) throw new DOMException("Request cancelled", "AbortError");
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("The request timed out. The model may still be loading. Try again.", 0, "timeout");
    }
    throw new ApiError(
      "Cannot reach the SentiScope backend. Start it with: uvicorn app.main:app --reload --port 8000",
      0,
      "offline",
    );
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await res.json()) as Partial<ApiErrorBody>;
  } catch {
    /* not JSON */
  }
  const detail = (body as { detail?: unknown }).detail;
  const message =
    body.error?.message ??
    (typeof detail === "string" ? detail : `Request failed (${res.status}).`);
  return new ApiError(message, res.status, body.error?.code, body.error ?? {});
}

/** Download a text response as a file. Uses the server-provided filename when present. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) throw await toApiError(res);
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  saveBlob(blob, match?.[1] ?? fallbackName);
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
