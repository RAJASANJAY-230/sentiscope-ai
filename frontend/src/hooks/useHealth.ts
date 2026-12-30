import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "@/lib/api";
import type { Health } from "@/types/api";

export interface HealthState {
  health: Health | null;
  error: ApiError | null;
  loading: boolean;
  refresh: () => void;
}

/** Polls /api/health so the sidebar and top bar always show the real backend state. */
export function useHealth(intervalMs = 15000): HealthState {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    apiRequest<Health>("/health", { signal: controller.signal, timeoutMs: 8000 })
      .then((data) => {
        if (!cancelled) {
          setHealth(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled && !(err instanceof DOMException)) {
          setError(err instanceof ApiError ? err : new ApiError("Backend unreachable", 0, "offline"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const id = window.setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
    };
  }, [intervalMs, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { health, error, loading, refresh };
}
