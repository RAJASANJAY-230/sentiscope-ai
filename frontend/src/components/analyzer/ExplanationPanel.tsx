import { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import { apiRequest, ApiError } from "@/lib/api";
import type { Explanation, ModelKey } from "@/types/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const POLARITY_CLASS: Record<string, string> = {
  positive: "bg-positive/15 text-positive ring-positive/30",
  negative: "bg-negative/15 text-negative ring-negative/30",
  neutral: "bg-neutral/15 text-neutral ring-neutral/30",
};
const POLARITY_LABEL: Record<string, string> = {
  positive: "Pushes toward Positive",
  negative: "Pushes toward Negative",
  neutral: "Contextual / Neutral",
};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Shows which words or phrases influenced the prediction, with highlighted matches in the text. */
export function ExplanationPanel({ text, model, enabled }: { text: string; model: ModelKey; enabled: boolean }) {
  const [data, setData] = useState<Explanation | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiRequest<Explanation>("/explain", {
      method: "POST",
      body: JSON.stringify({ text, model }),
      signal: controller.signal,
      timeoutMs: 60000,
    })
      .then(setData)
      .catch((err: unknown) => {
        if (err instanceof DOMException) return;
        setError(err instanceof ApiError ? err : new ApiError("Explanation failed.", 0));
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [text, model, enabled, attempt]);

  const highlighted = useMemo(() => {
    if (!data || data.phrases.length === 0) return null;
    const phrases = [...data.phrases].sort((a, b) => b.phrase.length - a.phrase.length);
    const pattern = new RegExp(`(${phrases.map((p) => escapeRegExp(p.phrase)).join("|")})`, "gi");
    const parts = text.split(pattern);
    return parts.map((part, i) => {
      const match = phrases.find((p) => p.phrase.toLowerCase() === part.toLowerCase());
      if (!match) return <span key={i}>{part}</span>;
      return (
        <mark key={i} className={cn("rounded px-1 py-0.5 ring-1", POLARITY_CLASS[match.polarity])}
          title={`${POLARITY_LABEL[match.polarity]} (${match.contribution.toFixed(3)})`}>
          {part}
        </mark>
      );
    });
  }, [data, text]);

  if (!enabled) return null;

  return (
    <div className="space-y-4 rounded-lg border border-border bg-background/60 p-4" aria-live="polite">
      {loading && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Computing word-level attribution…
        </p>
      )}
      {error && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <p className="text-negative">{error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            <RefreshCcw /> Retry
          </Button>
        </div>
      )}
      {data && (
        <>
          <p className="text-xs leading-relaxed text-muted">{data.note}</p>
          {highlighted ? (
            <p className="text-sm leading-7 text-foreground">{highlighted}</p>
          ) : (
            <p className="text-sm text-muted">No individual words or phrases could be attributed for this text.</p>
          )}
          {data.phrases.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Influential phrases">
              {data.phrases.map((p) => (
                <li key={`${p.phrase}-${p.polarity}`}
                  className={cn("rounded-full px-2.5 py-1 text-xs font-medium ring-1", POLARITY_CLASS[p.polarity])}>
                  {p.phrase} · {POLARITY_LABEL[p.polarity]}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-positive" />Positive contribution</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-negative" />Negative contribution</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-neutral" />Neutral or contextual</span>
          </div>
          {data.truncated && <p className="text-xs text-muted">Only the first 60 words were analyzed for speed.</p>}
        </>
      )}
    </div>
  );
}
