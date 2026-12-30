import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Ban, Download, FileUp, Loader2, Play, Search, Table2, Upload, X } from "lucide-react";
import { apiRequest, ApiError, downloadFile } from "@/lib/api";
import { MODEL_OPTIONS, SENTIMENT_META } from "@/lib/sentiment";
import { formatNumber } from "@/lib/utils";
import type { BatchPreview, BatchResultsPage, BatchRow, BatchStatus, ModelKey } from "@/types/api";
import { sentimentApi } from "@/services/sentimentApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useToast } from "@/contexts/ToastContext";
import { usePreferences } from "@/contexts/PreferencesContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Switch, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { ErrorState } from "@/components/common/ErrorState";
import { SentimentDonut } from "@/components/charts/SentimentDonut";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const FINAL = new Set(["completed", "cancelled", "failed"]);

type Mode = "upload" | "paste";

export function BatchPage() {
  const { prefs } = usePreferences();
  const { notify } = useToast();
  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BatchPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [column, setColumn] = useState("");
  const [pasted, setPasted] = useState("");
  const [model, setModel] = useState<ModelKey>(prefs.defaultModel);
  const [saveHistory, setSaveHistory] = useState(prefs.saveHistory);
  const [dragging, setDragging] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<BatchStatus | null>(null);
  const [results, setResults] = useState<BatchResultsPage | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [sentimentFilter, setSentimentFilter] = useState("");
  const [sort, setSort] = useState<"row" | "confidence_desc" | "confidence_asc">("row");
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // ----- file selection and preview -----
  const chooseFile = useCallback(async (picked: File) => {
    setFormError(null);
    if (!picked.name.toLowerCase().endsWith(".csv")) {
      setFormError(new ApiError("Please choose a .csv file.", 422));
      return;
    }
    setFile(picked);
    setPreview(null);
    setPreviewing(true);
    try {
      const body = new FormData();
      body.append("file", picked);
      const p = await apiRequest<BatchPreview>("/batch/preview", { method: "POST", body });
      setPreview(p);
      setColumn(p.suggested_text_column ?? p.columns[0] ?? "");
    } catch (err) {
      setFile(null);
      setFormError(err instanceof ApiError ? err : new ApiError("Could not read that file.", 0));
    } finally {
      setPreviewing(false);
    }
  }, []);

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) chooseFile(dropped);
  };

  const clearFile = () => {
    setFile(null);
    setPreview(null);
    setColumn("");
    if (inputRef.current) inputRef.current.value = "";
  };

  // ----- start and poll -----
  const start = async () => {
    setFormError(null);
    const body = new FormData();
    if (mode === "upload") {
      if (!file) return setFormError(new ApiError("Choose a CSV file first.", 422));
      body.append("file", file);
      body.append("text_column", column);
    } else {
      if (!pasted.trim()) return setFormError(new ApiError("Paste at least one comment, one per line.", 422));
      body.append("comments", pasted);
    }
    body.append("model", model);
    body.append("save_history", String(saveHistory));
    setSubmitting(true);
    try {
      const started = await sentimentApi.batchStart(body);
      setJobId(started.job_id);
      setStatus(null);
      setResults(null);
      setPage(1);
      setSearch("");
      setSentimentFilter("");
      setSort("row");
    } catch (err) {
      setFormError(err instanceof ApiError ? err : new ApiError("Could not start the batch.", 0));
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const s = await sentimentApi.batchStatus(jobId);
        if (stopped) return;
        setStatus(s);
        if (!FINAL.has(s.status)) timer = window.setTimeout(tick, 700);
      } catch (err) {
        if (!stopped) setFormError(err instanceof ApiError ? err : new ApiError("Lost contact with the batch job.", 0));
      }
    };
    tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [jobId]);

  // Load the results table whenever the job, page, filters, or processed count changes.
  useEffect(() => {
    if (!jobId) return;
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE), sort });
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
    if (sentimentFilter) params.set("sentiment", sentimentFilter);
    let cancelled = false;
    sentimentApi.batchResults(jobId, params).then((r) => { if (!cancelled) setResults(r); }).catch(() => {});
    return () => { cancelled = true; };
  }, [jobId, page, sort, debouncedSearch, sentimentFilter, status?.processed, status?.status]);

  useEffect(() => setPage(1), [debouncedSearch, sentimentFilter, sort]);

  const cancel = async () => {
    if (!jobId) return;
    setCancelling(true);
    try {
      setStatus(await sentimentApi.batchCancel(jobId));
      notify({ title: "Cancellation requested", description: "The job stops after the current chunk.", tone: "info" });
    } catch (err) {
      notify({ title: "Could not cancel", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    } finally {
      setCancelling(false);
    }
  };

  const download = async () => {
    if (!jobId) return;
    try {
      await downloadFile(`/batch/${jobId}/download`, "sentiscope_batch.csv");
    } catch (err) {
      notify({ title: "Download failed", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    }
  };

  const running = status !== null && !FINAL.has(status.status);
  const totalPages = results ? Math.max(1, Math.ceil(results.total / PAGE_SIZE)) : 1;
  const progressPct = Math.round((status?.progress ?? 0) * 100);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Batch analysis"
        subtitle="Analyze many comments at once. Upload a CSV or paste one comment per line, then export the results."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>1 · Provide comments</CardTitle>
            <CardDescription>Maximum rows per batch are set by the server (default 1,000).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div role="tablist" aria-label="Input method" className="inline-flex rounded-lg border border-border p-1">
              {(["upload", "paste"] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    mode === m ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
                  )}
                >
                  {m === "upload" ? "Upload CSV" : "Paste comments"}
                </button>
              ))}
            </div>

            {mode === "upload" ? (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={cn(
                    "flex flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors",
                    dragging ? "border-primary bg-primary/5" : "border-border bg-background/50",
                  )}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileUp aria-hidden="true" /></div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Drag and drop a CSV file here</p>
                    <p className="text-xs text-muted">UTF-8 encoded, up to 5 MB, with a header row</p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                    <Upload /> Choose file
                  </Button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    aria-label="Upload CSV file"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) chooseFile(f); }}
                  />
                </div>

                {file && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3 text-sm">
                    <span className="truncate text-foreground">{file.name}</span>
                    <Button variant="ghost" size="icon" onClick={clearFile} aria-label="Remove file"><X /></Button>
                  </div>
                )}
                {previewing && <Skeleton className="h-24" />}

                {preview && (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="text-column" className="text-xs font-medium text-muted">Text column</label>
                        <Select id="text-column" value={column} onChange={(e) => setColumn(e.target.value)}>
                          {preview.columns.map((c) => <option key={c} value={c}>{c}</option>)}
                        </Select>
                      </div>
                      <p className="self-end text-sm text-muted">{formatNumber(preview.total_rows)} data rows detected</p>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full min-w-[320px] text-left text-xs">
                        <caption className="sr-only">Preview of the first rows</caption>
                        <thead className="bg-background/60 text-muted">
                          <tr>{preview.columns.map((c) => <th key={c} scope="col" className={cn("px-3 py-2 font-medium", c === column && "text-primary")}>{c}</th>)}</tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {preview.sample_rows.map((row, i) => (
                            <tr key={i}>{preview.columns.map((c) => <td key={c} className="max-w-[16rem] truncate px-3 py-2 text-foreground">{row[c]}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <p className="text-sm text-muted">
                  Need a starting point?{" "}
                  <a href="/sample_feedback.csv" download className="font-medium text-primary hover:underline">Download sample CSV</a>
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <label htmlFor="pasted" className="text-xs font-medium text-muted">Comments, one per line</label>
                <Textarea id="pasted" value={pasted} onChange={(e) => setPasted(e.target.value)} className="min-h-[14rem] font-mono text-sm"
                  placeholder={"Great service, fast delivery.\nThe box was damaged.\nThe package arrived on Tuesday."} />
                <p className="text-xs text-muted">{pasted.split("\n").filter((l) => l.trim()).length} comments</p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="batch-model" className="text-xs font-medium text-muted">Prediction model</label>
                <Select id="batch-model" value={model} onChange={(e) => setModel(e.target.value as ModelKey)}>
                  {MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </div>
              <div className="flex items-end justify-between gap-3 rounded-lg border border-border px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-foreground">Save to history</p>
                  <p className="text-xs text-muted">Stores each row as a record</p>
                </div>
                <Switch checked={saveHistory} onCheckedChange={setSaveHistory} label="Save batch results to history" />
              </div>
            </div>

            {formError && <ErrorState title="Check your input" message={formError.message} />}

            <Button variant="primary" size="lg" onClick={start} disabled={submitting || running || (mode === "upload" ? !file || !preview : !pasted.trim())}>
              {submitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Play />}
              {submitting ? "Starting…" : "Start batch analysis"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle>2 · Progress and results</CardTitle>
              <CardDescription>{jobId ? `Job ${jobId.slice(0, 8)}` : "Results will appear here once a batch starts."}</CardDescription>
            </div>
            {status && (
              <Badge tone={status.status === "completed" ? "success" : status.status === "failed" ? "danger" : status.status === "cancelled" ? "warning" : "primary"}>
                {status.status}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {!status && !jobId && (
              <div className="flex min-h-[16rem] flex-col items-center justify-center gap-3 text-center">
                <Table2 className="h-8 w-8 text-muted" aria-hidden="true" />
                <p className="text-sm text-muted">No batch has run yet.</p>
              </div>
            )}
            {jobId && !status && <Skeleton className="h-40" />}

            {status && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{running ? "Processing…" : status.status === "completed" ? "Finished" : "Stopped"}</span>
                    <span className="tabular-nums">{progressPct}%</span>
                  </div>
                  <div role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="Batch progress"
                    className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progressPct}%` }} />
                  </div>
                  {status.error && <p className="text-sm text-negative">{status.error}</p>}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <StatCard label="Total" value={formatNumber(status.total)} icon={Table2} />
                  <StatCard label="Processed" value={formatNumber(status.processed)} icon={Play} tone="primary" />
                  <StatCard label="Failed" value={formatNumber(status.failed)} icon={X} tone="negative" />
                  <StatCard label="Avg. confidence" value={status.average_confidence == null ? "—" : `${(status.average_confidence * 100).toFixed(1)}%`} icon={Table2} tone="primary" hint={`${status.processing_time_ms.toFixed(0)} ms total`} />
                </div>

                <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div>
                    <p className="mb-3 text-sm font-medium text-foreground">Sentiment distribution</p>
                    {status.processed > 0 ? (
                      <SentimentDonut counts={{ positive: status.positive, negative: status.negative, neutral: status.neutral }} height={160} />
                    ) : (
                      <p className="text-sm text-muted">The chart fills in as rows are processed.</p>
                    )}
                  </div>
                  <div className="flex flex-col justify-end gap-2">
                    {running && (
                      <Button variant="danger" size="sm" onClick={cancel} disabled={cancelling}>
                        <Ban /> {cancelling ? "Cancelling…" : "Cancel batch"}
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" onClick={download} disabled={status.processed === 0}>
                      <Download /> Download results CSV
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {status && (
        <Card>
          <CardHeader className="flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>Results</CardTitle>
              <CardDescription>Search, filter by sentiment, and sort. Failed rows show the reason.</CardDescription>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <label htmlFor="batch-search" className="sr-only">Search feedback</label>
                <Input id="batch-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search feedback" className="w-56 pl-9" />
              </div>
              <label htmlFor="batch-sentiment" className="sr-only">Filter by sentiment</label>
              <Select id="batch-sentiment" value={sentimentFilter} onChange={(e) => setSentimentFilter(e.target.value)} className="w-40">
                <option value="">All sentiments</option>
                <option value="Positive">Positive</option>
                <option value="Negative">Negative</option>
                <option value="Neutral">Neutral</option>
              </Select>
              <label htmlFor="batch-sort" className="sr-only">Sort results</label>
              <Select id="batch-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="w-44">
                <option value="row">Row order</option>
                <option value="confidence_desc">Confidence high → low</option>
                <option value="confidence_asc">Confidence low → high</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-y border-border bg-background/50 text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Row</th>
                    <th scope="col" className="px-4 py-3 font-medium">Original feedback</th>
                    <th scope="col" className="px-4 py-3 font-medium">Sentiment</th>
                    <th scope="col" className="px-4 py-3 font-medium">Confidence</th>
                    <th scope="col" className="px-4 py-3 font-medium">Positive</th>
                    <th scope="col" className="px-4 py-3 font-medium">Negative</th>
                    <th scope="col" className="px-4 py-3 font-medium">Neutral</th>
                    <th scope="col" className="px-4 py-3 font-medium">Model</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {results?.items.map((row) => <ResultRow key={row.row_number} row={row} />)}
                  {results && results.items.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-muted">No rows match these filters.</td></tr>
                  )}
                  {!results && <tr><td colSpan={8} className="px-4 py-6"><Skeleton className="h-8" /></td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3 text-sm text-muted">
              <span className="tabular-nums">{results ? `${formatNumber(results.total)} rows` : ""}</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <span className="tabular-nums">Page {page} of {totalPages}</span>
                <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ResultRow({ row }: { row: BatchRow }) {
  if (row.status === "failed" || !row.sentiment) {
    return (
      <tr className="bg-negative/5">
        <td className="px-4 py-3 tabular-nums text-muted">{row.row_number}</td>
        <td className="max-w-xs truncate px-4 py-3 text-foreground" title={row.text}>{row.text || "—"}</td>
        <td colSpan={6} className="px-4 py-3 text-negative">{row.error ?? "Not processed"}</td>
      </tr>
    );
  }
  const meta = SENTIMENT_META[row.sentiment];
  const Icon = meta.icon;
  const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
  return (
    <tr className="hover:bg-surface-2/60">
      <td className="px-4 py-3 tabular-nums text-muted">{row.row_number}</td>
      <td className="max-w-xs truncate px-4 py-3 text-foreground" title={row.text}>{row.text}</td>
      <td className="px-4 py-3"><span className={cn("inline-flex items-center gap-1.5 font-medium", meta.text)}><Icon className="h-4 w-4" aria-hidden="true" />{row.sentiment}</span></td>
      <td className="px-4 py-3 tabular-nums">{pct(row.confidence)}</td>
      <td className="px-4 py-3 tabular-nums">{pct(row.positive_probability)}</td>
      <td className="px-4 py-3 tabular-nums">{pct(row.negative_probability)}</td>
      <td className="px-4 py-3 tabular-nums">{pct(row.neutral_probability)}</td>
      <td className="px-4 py-3 text-muted">{row.model === "roberta" ? "RoBERTa" : "Logistic Regression"}</td>
    </tr>
  );
}
