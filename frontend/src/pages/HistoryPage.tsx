import { useCallback, useEffect, useState } from "react";
import { Download, Eye, Search, Trash2, History as HistoryIcon, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { ApiError, downloadFile } from "@/lib/api";
import { SENTIMENT_META, MODEL_OPTIONS } from "@/lib/sentiment";
import { formatDateTime, formatNumber } from "@/lib/utils";
import type { HistoryItem, HistoryPage as HistoryPageData, ModelKey } from "@/types/api";
import { sentimentApi, timezoneOffsetMinutes } from "@/services/sentimentApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useToast } from "@/contexts/ToastContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, ConfirmDialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { cn } from "@/lib/utils";

type ConfirmKind = { kind: "one"; id: number } | { kind: "selected" } | { kind: "all" };

export function HistoryPage() {
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 350);
  const [sentiment, setSentiment] = useState("");
  const [model, setModel] = useState<ModelKey | "">("");
  const [period, setPeriod] = useState("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<HistoryPageData | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const customIncomplete = period === "custom" && (!start || !end);

  const buildParams = useCallback(() => {
    const p = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
      sort,
      period,
      tz_offset_minutes: String(timezoneOffsetMinutes()),
    });
    if (q.trim()) p.set("q", q.trim());
    if (sentiment) p.set("sentiment", sentiment);
    if (model) p.set("model", model);
    if (period === "custom") {
      p.set("start", start);
      p.set("end", end);
    }
    return p;
  }, [page, pageSize, sort, period, q, sentiment, model, start, end]);

  useEffect(() => setPage(1), [q, sentiment, model, period, start, end, sort, pageSize]);

  useEffect(() => {
    if (customIncomplete) return;
    let cancelled = false;
    setError(null);
    sentimentApi
      .historyPage(buildParams())
      .then((d) => { if (!cancelled) { setData(d); setSelected(new Set()); } })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err : new ApiError("Could not load history.", 0));
      });
    return () => { cancelled = true; };
  }, [buildParams, customIncomplete, reloadKey]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;
  const allOnPageSelected = !!data && data.items.length > 0 && data.items.every((i) => selected.has(i.id));

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const togglePage = () => {
    if (!data) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) data.items.forEach((i) => next.delete(i.id));
      else data.items.forEach((i) => next.add(i.id));
      return next;
    });
  };

  const runConfirmed = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      let deleted = 0;
      if (confirm.kind === "one") deleted = (await sentimentApi.deleteHistory(confirm.id)).deleted;
      else if (confirm.kind === "selected") deleted = (await sentimentApi.deleteSelected([...selected])).deleted;
      else deleted = (await sentimentApi.clearHistory()).deleted;
      notify({ title: `Deleted ${formatNumber(deleted)} ${deleted === 1 ? "record" : "records"}`, tone: "success" });
      setConfirm(null);
      setDetail((d) => (confirm.kind === "one" && d?.id === confirm.id ? null : d));
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify({ title: "Delete failed", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    const p = buildParams();
    p.delete("page");
    p.delete("page_size");
    try {
      await downloadFile(`/history/export?${p.toString()}`, "sentiscope_history.csv");
      notify({ title: "History exported", tone: "success" });
    } catch (err) {
      notify({ title: "Export failed", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    }
  };

  const confirmText: Record<ConfirmKind["kind"], { title: string; description: string; label: string }> = {
    one: { title: "Delete this analysis?", description: "This removes the record from your history. It cannot be undone.", label: "Delete" },
    selected: { title: `Delete ${selected.size} selected ${selected.size === 1 ? "record" : "records"}?`, description: "The selected records are removed permanently.", label: "Delete selected" },
    all: { title: "Clear all history?", description: "Every saved analysis will be deleted permanently. This cannot be undone.", label: "Clear all" },
  };
  const activeConfirm = confirm ? confirmText[confirm.kind] : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analysis history"
        subtitle="Saved analyses from this device. Turn saving off in Settings to stop storing new feedback."
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv} disabled={customIncomplete}><Download /> Export CSV</Button>
            <Button variant="danger" onClick={() => setConfirm({ kind: "all" })} disabled={!data || data.total === 0}><Trash2 /> Clear all</Button>
          </>
        }
      />

      <Card>
        <CardContent className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <label htmlFor="history-search" className="sr-only">Search feedback</label>
            <Input id="history-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search feedback text" className="pl-9" />
          </div>
          <label htmlFor="history-sentiment" className="sr-only">Filter by sentiment</label>
          <Select id="history-sentiment" value={sentiment} onChange={(e) => setSentiment(e.target.value)}>
            <option value="">All sentiments</option>
            <option value="Positive">Positive</option>
            <option value="Negative">Negative</option>
            <option value="Neutral">Neutral</option>
          </Select>
          <label htmlFor="history-model" className="sr-only">Filter by model</label>
          <Select id="history-model" value={model} onChange={(e) => setModel(e.target.value as ModelKey | "")}>
            <option value="">All models</option>
            {MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label.split(" — ")[0]}</option>)}
          </Select>
          <label htmlFor="history-period" className="sr-only">Filter by date</label>
          <Select id="history-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom range</option>
          </Select>
          <label htmlFor="history-sort" className="sr-only">Sort</label>
          <Select id="history-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="confidence_desc">Confidence high → low</option>
            <option value="confidence_asc">Confidence low → high</option>
          </Select>
          {period === "custom" && (
            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-6">
              <label className="space-y-1 text-xs text-muted">From
                <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="space-y-1 text-xs text-muted">To
                <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
              </label>
            </div>
          )}
        </CardContent>
      </Card>

      {customIncomplete && <p className="text-sm text-muted">Choose both dates to apply the custom range.</p>}
      {error && <ErrorState message={error.message} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!error && !data && !customIncomplete && <Skeleton className="h-96" />}

      {!error && data && data.total === 0 && (
        <Card>
          <EmptyState
            icon={HistoryIcon}
            title={q || sentiment || model || period !== "all" ? "No records match these filters" : "No saved analyses yet"}
            description="Analyses appear here when history saving is on. Run an analysis to get started."
            action={<Link to="/"><Button variant="primary"><Sparkles /> Analyze feedback</Button></Link>}
          />
        </Card>
      )}

      {!error && data && data.total > 0 && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle>{formatNumber(data.total)} saved {data.total === 1 ? "analysis" : "analyses"}</CardTitle>
              <CardDescription>Select rows to delete several at once.</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="page-size" className="text-xs text-muted">Rows</label>
              <Select id="page-size" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="w-20">
                {[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
              <Button variant="danger" size="sm" disabled={selected.size === 0} onClick={() => setConfirm({ kind: "selected" })}>
                <Trash2 /> Delete selected ({selected.size})
              </Button>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-y border-border bg-background/50 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="w-10 px-4 py-3">
                    <input type="checkbox" aria-label="Select all on this page" checked={allOnPageSelected} onChange={togglePage} className="h-4 w-4 accent-[var(--primary)]" />
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">Feedback</th>
                  <th scope="col" className="px-4 py-3 font-medium">Sentiment</th>
                  <th scope="col" className="px-4 py-3 font-medium">Confidence</th>
                  <th scope="col" className="px-4 py-3 font-medium">Model</th>
                  <th scope="col" className="px-4 py-3 font-medium">Saved</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((row) => {
                  const meta = SENTIMENT_META[row.sentiment];
                  const Icon = meta.icon;
                  return (
                    <tr key={row.id} className={cn("hover:bg-surface-2/60", selected.has(row.id) && "bg-primary/5")}>
                      <td className="px-4 py-3">
                        <input type="checkbox" aria-label={`Select record ${row.id}`} checked={selected.has(row.id)} onChange={() => toggle(row.id)} className="h-4 w-4 accent-[var(--primary)]" />
                      </td>
                      <td className="max-w-sm truncate px-4 py-3 text-foreground" title={row.text}>{row.text}</td>
                      <td className="px-4 py-3"><span className={cn("inline-flex items-center gap-1.5 font-medium", meta.text)}><Icon className="h-4 w-4" aria-hidden="true" />{row.sentiment}</span></td>
                      <td className="px-4 py-3 tabular-nums">{(row.confidence * 100).toFixed(1)}%</td>
                      <td className="px-4 py-3"><Badge>{row.model === "roberta" ? "RoBERTa" : "Logistic Regression"}</Badge></td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(row.timestamp)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => setDetail(row)} aria-label={`View record ${row.id}`}><Eye /></Button>
                          <Button variant="ghost" size="icon" onClick={() => setConfirm({ kind: "one", id: row.id })} aria-label={`Delete record ${row.id}`}><Trash2 /></Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3 text-sm text-muted">
              <span className="tabular-nums">Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!detail} onClose={() => setDetail(null)} title="Analysis details" className="max-w-xl">
        {detail && (
          <div className="space-y-4 text-sm">
            <p className="whitespace-pre-wrap rounded-lg bg-background/60 p-4 leading-relaxed text-foreground">{detail.text}</p>
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-muted">Sentiment</dt><dd className={cn("font-medium", SENTIMENT_META[detail.sentiment].text)}>{detail.sentiment}</dd></div>
              <div><dt className="text-xs text-muted">Confidence</dt><dd className="font-medium tabular-nums">{(detail.confidence * 100).toFixed(2)}%</dd></div>
              <div><dt className="text-xs text-muted">Positive</dt><dd className="tabular-nums">{(detail.probabilities.positive * 100).toFixed(2)}%</dd></div>
              <div><dt className="text-xs text-muted">Negative</dt><dd className="tabular-nums">{(detail.probabilities.negative * 100).toFixed(2)}%</dd></div>
              <div><dt className="text-xs text-muted">Neutral</dt><dd className="tabular-nums">{(detail.probabilities.neutral * 100).toFixed(2)}%</dd></div>
              <div><dt className="text-xs text-muted">Model</dt><dd>{detail.model === "roberta" ? "RoBERTa" : "Logistic Regression"}</dd></div>
              <div><dt className="text-xs text-muted">Processing time</dt><dd className="tabular-nums">{detail.processing_time_ms.toFixed(0)} ms</dd></div>
              <div><dt className="text-xs text-muted">Words / characters</dt><dd className="tabular-nums">{detail.word_count} / {detail.character_count}</dd></div>
              <div><dt className="text-xs text-muted">Source</dt><dd>{detail.source_type === "batch" ? "Batch upload" : "Single analysis"}</dd></div>
              <div><dt className="text-xs text-muted">Saved</dt><dd>{formatDateTime(detail.timestamp)}</dd></div>
            </dl>
            {detail.is_uncertain && <p className="text-xs text-neutral">Flagged as possibly mixed or ambiguous (confidence below the threshold).</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="danger" size="sm" onClick={() => setConfirm({ kind: "one", id: detail.id })}><Trash2 /> Delete</Button>
            </div>
          </div>
        )}
      </Dialog>

      {activeConfirm && (
        <ConfirmDialog
          open={!!confirm}
          title={activeConfirm.title}
          description={activeConfirm.description}
          confirmLabel={activeConfirm.label}
          onConfirm={runConfirmed}
          onCancel={() => setConfirm(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
