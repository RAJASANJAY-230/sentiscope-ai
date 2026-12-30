import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ClipboardPaste, Eraser, History, Loader2, Play, Sparkles } from "lucide-react";
import { ApiError } from "@/lib/api";
import { MODEL_OPTIONS, SAMPLE_FEEDBACK, SENTIMENT_META } from "@/lib/sentiment";
import { cn, formatDateTime, formatNumber, wordCount } from "@/lib/utils";
import type { HistoryItem, ModelInfo, ModelKey, Prediction, Summary } from "@/types/api";
import { sentimentApi } from "@/services/sentimentApi";
import { usePreferences } from "@/contexts/PreferencesContext";
import { useToast } from "@/contexts/ToastContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Switch, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { ErrorState } from "@/components/common/ErrorState";
import { EmptyResult } from "@/components/analyzer/EmptyResult";
import { SentimentResult } from "@/components/analyzer/SentimentResult";

const MAX_CHARS = 5000;
const LIVE_DELAY_MS = 850;

export function AnalyzerPage() {
  const { prefs } = usePreferences();
  const { notify } = useToast();
  const reduce = useReducedMotion();

  const [text, setText] = useState("");
  const [model, setModel] = useState<ModelKey>(prefs.defaultModel);
  const [live, setLive] = useState(prefs.liveAnalysis);
  const [result, setResult] = useState<Prediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [recent, setRecent] = useState<HistoryItem[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastRunText, setLastRunText] = useState("");

  const requestSeq = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const debounced = useDebouncedValue(text, LIVE_DELAY_MS);

  const blank = text.trim().length === 0;
  const words = wordCount(text);
  const selectedModel = models.find((m) => m.key === model);
  const modelLabel = MODEL_OPTIONS.find((o) => o.value === model)?.label ?? model;

  useEffect(() => {
    sentimentApi.models().then(setModels).catch(() => setModels([]));
  }, []);

  useEffect(() => {
    sentimentApi.recentHistory(5).then((p) => setRecent(p.items)).catch(() => setRecent([]));
    sentimentApi.summary({ period: "all" }).then(setSummary).catch(() => setSummary(null));
  }, [refreshKey]);

  /** Runs one analysis. Older in-flight requests are aborted and stale responses are ignored. */
  const runAnalysis = useCallback(
    async (value: string, save: boolean) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);
      try {
        const data = await sentimentApi.analyze(value, model, save, controller.signal);
        if (seq !== requestSeq.current) return;
        setResult(data);
        setLastRunText(value);
        if (data.saved) setRefreshKey((k) => k + 1);
      } catch (err) {
        if (err instanceof DOMException || seq !== requestSeq.current) return;
        setError(err instanceof ApiError ? err : new ApiError("Analysis failed. Please try again.", 0));
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [model],
  );

  // Live analysis: runs after the user pauses typing. Live runs are never saved to history.
  useEffect(() => {
    if (!live || !debounced.trim()) return;
    runAnalysis(debounced, false);
  }, [debounced, live, model, runAnalysis]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const analyze = () => {
    if (blank || loading) return;
    runAnalysis(text, prefs.saveHistory);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      analyze();
    }
  };

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      setText(clip.slice(0, MAX_CHARS));
      textareaRef.current?.focus();
    } catch {
      notify({ title: "Clipboard access blocked", description: "Paste with Ctrl+V or Cmd+V instead.", tone: "error" });
    }
  };

  const clear = () => {
    setText("");
    setError(null);
    textareaRef.current?.focus();
  };

  const saveResult = async () => {
    if (!result) return;
    setSaving(true);
    try {
      const saved = await sentimentApi.analyze(result.text, result.model, true);
      setResult(saved);
      setRefreshKey((k) => k + 1);
      notify({ title: "Saved to history", tone: "success" });
    } catch (err) {
      notify({ title: "Could not save", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const insights = useMemo(() => {
    if (!summary || summary.total === 0) return null;
    const ranked = [
      { label: "Positive", count: summary.positive, pct: summary.positive_pct },
      { label: "Negative", count: summary.negative, pct: summary.negative_pct },
      { label: "Neutral", count: summary.neutral, pct: summary.neutral_pct },
    ].sort((a, b) => b.count - a.count);
    return { top: ranked[0], summary };
  }, [summary]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Understand the sentiment behind every word."
        subtitle="Analyze reviews, comments, and customer feedback with machine learning."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        {/* LEFT: input */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Feedback</CardTitle>
            <CardDescription>Paste or type any English review, comment, or message.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="relative">
              <label htmlFor="feedback-input" className="sr-only">Feedback text</label>
              <Textarea
                id="feedback-input"
                ref={textareaRef}
                value={text}
                maxLength={MAX_CHARS}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Paste a customer review, comment, or feedback here..."
                aria-describedby="input-counts"
                className="min-h-[13rem]"
              />
            </div>

            <div id="input-counts" className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                <span className="tabular-nums">{formatNumber(words)}</span> words ·{" "}
                <span className="tabular-nums">{formatNumber(text.length)}</span> / {formatNumber(MAX_CHARS)} characters
              </span>
              <span className="hidden sm:inline">Ctrl/Cmd + Enter to analyze</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={paste}><ClipboardPaste /> Paste from clipboard</Button>
              <Button size="sm" variant="ghost" onClick={clear} disabled={!text}><Eraser /> Clear text</Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="model-select" className="text-xs font-medium text-muted">Prediction model</label>
                <Select id="model-select" value={model} onChange={(e) => setModel(e.target.value as ModelKey)}>
                  {MODEL_OPTIONS.map((o) => {
                    const info = models.find((m) => m.key === o.value);
                    const suffix = info && info.status !== "ready" ? ` (${statusWord(info.status)})` : "";
                    return <option key={o.value} value={o.value}>{o.label}{suffix}</option>;
                  })}
                </Select>
                {selectedModel && selectedModel.status !== "ready" && (
                  <p className="text-xs text-muted">{selectedModel.detail}</p>
                )}
              </div>
              <div className="flex flex-col justify-end gap-1.5">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-foreground">Live analysis</p>
                    <p className="text-xs text-muted">Runs after you pause. Not saved to history.</p>
                  </div>
                  <Switch checked={live} onCheckedChange={setLive} label="Live analysis" />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button variant="primary" size="lg" onClick={analyze} disabled={blank || loading} className="sm:min-w-[11rem]">
                {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Play />}
                {loading ? "Analyzing…" : "Analyze Sentiment"}
              </Button>
              <p className="text-xs text-muted">Using {modelLabel}.</p>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Try an example</p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_FEEDBACK.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => { setText(ex.text); textareaRef.current?.focus(); }}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* RIGHT: result */}
        <section aria-label="Analysis result" aria-live="polite">
          {loading && !result && (
            <Card className="flex min-h-[22rem] flex-col items-center justify-center gap-5 p-8">
              <motion.div
                animate={reduce ? undefined : { rotate: 360 }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
                className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-primary/20 border-t-primary"
                aria-hidden="true"
              />
              <div className="text-center">
                <p className="font-medium text-foreground">Running {modelLabel}…</p>
                <p className="mt-1 text-sm text-muted">The first request can take a little longer while the model loads.</p>
              </div>
              <div className="w-full max-w-sm space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </Card>
          )}

          {!loading && error && (
            <ErrorState
              title={error.code === "model_unavailable" ? "This model is not available" : "Analysis failed"}
              message={error.message}
              onRetry={() => runAnalysis(lastRunText || text, prefs.saveHistory)}
            />
          )}

          {!loading && !error && result && (
            <SentimentResult
              result={result}
              saving={saving}
              onSave={saveResult}
              onCopied={() => notify({ title: "Result copied", tone: "success" })}
              onAnalyzeAnother={() => {
                setResult(null);
                setText("");
                textareaRef.current?.focus();
              }}
            />
          )}

          {!loading && !error && !result && (
            <Card className="h-full">
              <EmptyResult />
            </Card>
          )}
        </section>
      </div>

      {/* Below the cards */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> How the model works</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-muted">
            <p>
              <span className="font-medium text-foreground">RoBERTa</span> is a pretrained transformer that reads the whole
              sentence, so negations like &ldquo;not bad&rdquo; are handled in context.
            </p>
            <p>
              <span className="font-medium text-foreground">Logistic Regression</span> is a lightweight model trained in this
              project on TF-IDF features. It is fast and explainable.
            </p>
            <p className="text-xs">Confidence is the model's own probability. It is not a guarantee of correctness.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Recently analyzed</CardTitle>
            <Link to="/history" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              <History className="h-3.5 w-3.5" aria-hidden="true" /> View all
            </Link>
          </CardHeader>
          <CardContent>
            {recent === null && <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
            {recent && recent.length === 0 && (
              <p className="text-sm text-muted">Saved analyses appear here. Turn on &ldquo;Save analysis history&rdquo; in Settings to keep them.</p>
            )}
            {recent && recent.length > 0 && (
              <ul className="space-y-2">
                {recent.map((item) => {
                  const meta = SENTIMENT_META[item.sentiment];
                  const Icon = meta.icon;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => { setText(item.text); textareaRef.current?.focus(); }}
                        className="flex w-full items-start gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", meta.text)} aria-label={item.sentiment} />
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block text-sm text-foreground">{item.text}</span>
                          <span className="text-xs text-muted">{formatDateTime(item.timestamp)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick insights</CardTitle>
            <CardDescription>From your saved analyses.</CardDescription>
          </CardHeader>
          <CardContent>
            {!insights ? (
              <p className="text-sm text-muted">Insights appear after your first saved analysis.</p>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Total analyzed</span>
                  <span className="font-semibold tabular-nums text-foreground">{formatNumber(insights.summary.total)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Most common</span>
                  <Badge tone={insights.top.label === "Positive" ? "positive" : insights.top.label === "Negative" ? "negative" : "amber"}>
                    {insights.top.label} · {insights.top.pct.toFixed(1)}%
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted">Avg. confidence</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {insights.summary.average_confidence === null ? "—" : `${(insights.summary.average_confidence * 100).toFixed(1)}%`}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function statusWord(status: ModelInfo["status"]): string {
  switch (status) {
    case "not_trained": return "not trained";
    case "unavailable": return "unavailable";
    case "loading": return "loading";
    case "not_loaded": return "loads on first use";
    default: return "ready";
  }
}
