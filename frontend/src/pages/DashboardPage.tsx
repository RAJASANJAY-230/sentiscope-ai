import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, BarChart3, Gauge, Frown, Minus, Smile, Sparkles } from "lucide-react";
import { ApiError } from "@/lib/api";
import { formatNumber, formatDateTime } from "@/lib/utils";
import { SENTIMENT_META } from "@/lib/sentiment";
import type { Distribution, HistoryItem, ModelKey, Summary, TrendPoint } from "@/types/api";
import { sentimentApi, type PeriodFilter } from "@/services/sentimentApi";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { SentimentDonut } from "@/components/charts/SentimentDonut";
import { ConfidenceHistogram, DailyVolumeBar, SentimentStackedBar, SentimentTrendLine } from "@/components/charts/TrendCharts";

interface Data {
  summary: Summary;
  trends: TrendPoint[];
  distribution: Distribution;
  recent: HistoryItem[];
}

export function DashboardPage() {
  const [period, setPeriod] = useState<PeriodFilter["period"]>("7d");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [model, setModel] = useState<ModelKey | "">("");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const filter: PeriodFilter = {
    period,
    model,
    start: period === "custom" ? start : undefined,
    end: period === "custom" ? end : undefined,
  };
  const customIncomplete = period === "custom" && (!start || !end);

  const load = useCallback(async (f: PeriodFilter, signal: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const recentParams = new URLSearchParams({ page_size: "8", sort: "newest" });
      recentParams.set("period", f.period);
      recentParams.set("tz_offset_minutes", String(-new Date().getTimezoneOffset()));
      if (f.period === "custom" && f.start && f.end) {
        recentParams.set("start", f.start);
        recentParams.set("end", f.end);
      }
      if (f.model) recentParams.set("model", f.model);
      const [summary, trends, distribution, recent] = await Promise.all([
        sentimentApi.summary(f),
        sentimentApi.trends(f),
        sentimentApi.distribution(f),
        sentimentApi.historyPage(recentParams),
      ]);
      if (signal.aborted) return;
      setData({ summary, trends: trends.points, distribution, recent: recent.items });
    } catch (err) {
      if (signal.aborted || err instanceof DOMException) return;
      setError(err instanceof ApiError ? err : new ApiError("Could not load analytics.", 0));
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (customIncomplete) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    load(filter, controller.signal);
    return () => controller.abort();
    // filter fields are the dependencies that matter here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, start, end, model, reloadKey, customIncomplete, load]);

  const empty = data && data.summary.total === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics dashboard"
        subtitle="Every number here is calculated from your saved analyses. Nothing is sample data."
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label htmlFor="period" className="block text-xs text-muted">Period</label>
              <Select id="period" value={period} onChange={(e) => setPeriod(e.target.value as PeriodFilter["period"])} className="w-40">
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="all">All time</option>
                <option value="custom">Custom range</option>
              </Select>
            </div>
            {period === "custom" && (
              <>
                <div className="space-y-1">
                  <label htmlFor="start" className="block text-xs text-muted">From</label>
                  <Input id="start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <label htmlFor="end" className="block text-xs text-muted">To</label>
                  <Input id="end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-40" />
                </div>
              </>
            )}
            <div className="space-y-1">
              <label htmlFor="model" className="block text-xs text-muted">Model</label>
              <Select id="model" value={model} onChange={(e) => setModel(e.target.value as ModelKey | "")} className="w-56">
                <option value="">All models</option>
                <option value="roberta">RoBERTa</option>
                <option value="logistic_regression">Logistic Regression</option>
              </Select>
            </div>
          </div>
        }
      />

      {customIncomplete && <p className="text-sm text-muted">Choose both a start and an end date to apply the custom range.</p>}
      {error && <ErrorState message={error.message} onRetry={() => setReloadKey((k) => k + 1)} />}

      {!error && empty && (
        <Card>
          <EmptyState
            icon={BarChart3}
            title="No analyses in this range yet"
            description="Analyze some feedback to start building your dashboard. Charts update from your saved records."
            action={<Link to="/"><Button variant="primary"><Sparkles /> Analyze feedback</Button></Link>}
          />
        </Card>
      )}

      {!error && (loading || (data && !empty)) && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Total analyzed" value={formatNumber(data?.summary.total ?? 0)} icon={Activity} loading={!data} />
            <StatCard label="Positive" value={formatNumber(data?.summary.positive ?? 0)} hint={`${(data?.summary.positive_pct ?? 0).toFixed(1)}% of total`} icon={Smile} tone="positive" loading={!data} />
            <StatCard label="Negative" value={formatNumber(data?.summary.negative ?? 0)} hint={`${(data?.summary.negative_pct ?? 0).toFixed(1)}% of total`} icon={Frown} tone="negative" loading={!data} />
            <StatCard label="Neutral" value={formatNumber(data?.summary.neutral ?? 0)} hint={`${(data?.summary.neutral_pct ?? 0).toFixed(1)}% of total`} icon={Minus} tone="neutral" loading={!data} />
            <StatCard
              label="Avg. model confidence"
              value={data?.summary.average_confidence == null ? "—" : `${(data.summary.average_confidence * 100).toFixed(1)}%`}
              hint="Model probability, not accuracy"
              icon={Gauge}
              loading={!data}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-1">
              <CardHeader>
                <CardTitle>Sentiment distribution</CardTitle>
                <CardDescription>Share of each sentiment in the selected range.</CardDescription>
              </CardHeader>
              <CardContent>
                {data ? <SentimentDonut counts={data.distribution.counts} /> : <Skeleton className="h-56" />}
              </CardContent>
            </Card>
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>Sentiment trends</CardTitle>
                <CardDescription>Daily counts for each sentiment (your local time zone).</CardDescription>
              </CardHeader>
              <CardContent>
                {data ? <SentimentTrendLine points={data.trends} /> : <Skeleton className="h-64" />}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Daily analysis volume</CardTitle>
              </CardHeader>
              <CardContent>{data ? <DailyVolumeBar points={data.trends} /> : <Skeleton className="h-64" />}</CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Sentiment breakdown</CardTitle>
                <CardDescription>Stacked counts per day.</CardDescription>
              </CardHeader>
              <CardContent>{data ? <SentimentStackedBar points={data.trends} /> : <Skeleton className="h-64" />}</CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Confidence distribution</CardTitle>
                <CardDescription>How confident the model was, in 0.1-wide bins.</CardDescription>
              </CardHeader>
              <CardContent>
                {data ? <ConfidenceHistogram bins={data.distribution.confidence_histogram} /> : <Skeleton className="h-64" />}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Recent analyses</CardTitle>
                <CardDescription>The latest records in this range.</CardDescription>
              </div>
              <Link to="/history" className="text-sm font-medium text-primary hover:underline">Open history</Link>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {!data ? (
                <div className="space-y-3 p-6"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
              ) : (
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-y border-border bg-background/50 text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th scope="col" className="px-6 py-3 font-medium">Feedback</th>
                      <th scope="col" className="px-4 py-3 font-medium">Sentiment</th>
                      <th scope="col" className="px-4 py-3 font-medium">Confidence</th>
                      <th scope="col" className="px-4 py-3 font-medium">Model</th>
                      <th scope="col" className="px-6 py-3 font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.recent.map((row) => {
                      const meta = SENTIMENT_META[row.sentiment];
                      const Icon = meta.icon;
                      return (
                        <tr key={row.id} className="hover:bg-surface-2/60">
                          <td className="max-w-md truncate px-6 py-3 text-foreground" title={row.text}>{row.text}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 font-medium ${meta.text}`}><Icon className="h-4 w-4" aria-hidden="true" />{row.sentiment}</span>
                          </td>
                          <td className="px-4 py-3 tabular-nums">{(row.confidence * 100).toFixed(1)}%</td>
                          <td className="px-4 py-3"><Badge>{row.model === "roberta" ? "RoBERTa" : "Logistic Regression"}</Badge></td>
                          <td className="whitespace-nowrap px-6 py-3 text-muted">{formatDateTime(row.timestamp)}</td>
                        </tr>
                      );
                    })}
                    {data.recent.length === 0 && (
                      <tr><td colSpan={5} className="px-6 py-6 text-center text-muted">No records in this range.</td></tr>
                    )}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
