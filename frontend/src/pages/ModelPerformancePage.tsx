import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { ArrowDown, BookOpen, Cpu, Layers } from "lucide-react";
import { ApiError } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import type { ComparisonPayload, MetricsPayload, ModelEvaluation, ModelInfo } from "@/types/api";
import { sentimentApi } from "@/services/sentimentApi";
import { PageHeader } from "@/components/common/PageHeader";
import { ErrorState } from "@/components/common/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS, TOOLTIP_STYLE } from "@/components/charts/chartTheme";
import { cn } from "@/lib/utils";

type Metrics = {
  accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  weighted_f1: number;
  latency_ms_per_sample: number;
  test_samples: number;
  dataset?: string;
  per_class: Record<string, { label: string; precision: number; recall: number; f1: number; support: number }>;
  confusion_matrix: { labels: string[]; matrix: number[][] };
  model_label?: string;
  model_type?: string;
  evaluation_type?: string;
  contamination_note?: string;
  trained_with_C?: number;
};

type TrainingReport = {
  trained_at: string;
  dataset: { name: string; source: string; splits: string };
  sample_counts: { train: number; validation: number };
  selected_C: number;
  data_cleaning: Record<string, { class_distribution?: Record<string, number>; rows_in?: number; rows_out?: number }>;
  validation_metrics: { accuracy: number; macro_f1: number };
  hyperparameter_search: { results: { C: number; validation_macro_f1: number }[] };
};

const pct = (v: number | undefined) => (typeof v === "number" ? `${(v * 100).toFixed(2)}%` : "—");

function asMetrics(ev: ModelEvaluation | undefined): Metrics | null {
  if (!ev || ev.status !== "available" || !ev.data) return null;
  const d = ev.data as unknown as Metrics;
  return typeof d.accuracy === "number" ? d : null;
}

export function ModelPerformancePage() {
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [comparison, setComparison] = useState<ComparisonPayload | null>(null);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.all([sentimentApi.metrics(), sentimentApi.comparison(), sentimentApi.models()])
      .then(([m, c, list]) => {
        if (cancelled) return;
        setMetrics(m);
        setComparison(c);
        setModels(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err : new ApiError("Could not load model data.", 0));
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  if (error) return <ErrorState message={error.message} onRetry={() => setReloadKey((k) => k + 1)} />;
  if (!metrics || !models) {
    return <div className="space-y-6"><Skeleton className="h-10 w-72" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  }

  const lr = asMetrics(metrics.logistic_regression);
  const rob = asMetrics(metrics.roberta);
  const training = (metrics.training as TrainingReport | null) ?? null;
  const statusOf = (key: string) => models.find((m) => m.key === key);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Model performance"
        subtitle="Real numbers from the evaluation files produced by `python -m ml.evaluate`. Nothing on this page is typed in by hand."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <ModelCard
          title="TF-IDF + Logistic Regression"
          origin="Trained by this project"
          status={statusOf("logistic_regression")}
          architecture="TF-IDF vectorizer (unigrams and bigrams, min_df = 2, sublinear TF) → multinomial Logistic Regression, inside a scikit-learn Pipeline."
          description="A linear model over word and phrase features. It is fast on a CPU and its weights can be inspected for explanations."
          trainingMethod={training ? `Trained on the ${training.dataset.name} training split. C = ${training.selected_C} was chosen by validation macro F1, using the validation split only.` : "Not trained yet."}
          dataset={training?.dataset.name ?? "Not trained yet"}
          sampleCounts={{
            train: training?.sample_counts.train,
            validation: training?.sample_counts.validation,
            test: lr?.test_samples,
          }}
          classes={3}
          empty={{ title: "Model not trained", steps: ["Run: python -m ml.train", "Then: python -m ml.evaluate"] }}
          trained={!!training}
        />
        <ModelCard
          title="RoBERTa Transformer"
          origin="Pretrained on Hugging Face (not trained by this project)"
          status={statusOf("roberta")}
          architecture="RoBERTa-base encoder with a sequence-classification head, from cardiffnlp/twitter-roberta-base-sentiment-latest."
          description="A transformer that reads the whole sentence with attention, which helps with negation and word order. It is heavier than the linear model and needs the model download once."
          trainingMethod="Fine-tuned for sentiment by its authors on Twitter data. This project only loads it, validates its label map, and runs inference."
          dataset="TweetEval-family tweet sentiment (see contamination note below)"
          sampleCounts={{ test: rob?.test_samples }}
          classes={3}
          empty={{ title: "Evaluation not available", steps: ["Run: python -m ml.evaluate", "The first run downloads about 500 MB"] }}
          trained={!!rob}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Held-out test metrics</CardTitle>
          <CardDescription>Computed by ml.evaluate on the test split. The validation split was used only for choosing settings.</CardDescription>
        </CardHeader>
        <CardContent>
          {!lr && !rob ? (
            <p className="text-sm text-muted">Evaluation not available. Run <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">python -m ml.evaluate</code> in the backend folder.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="py-3 pr-4 font-medium">Model</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Accuracy</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Macro precision</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Macro recall</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Macro F1</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Weighted F1</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Latency / sample</th>
                    <th scope="col" className="py-3 pl-4 text-right font-medium">Test samples</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[{ name: "TF-IDF + Logistic Regression", m: lr }, { name: "RoBERTa (pretrained)", m: rob }].map(({ name, m }) => (
                    <tr key={name}>
                      <td className="py-3 pr-4 font-medium text-foreground">{name}</td>
                      {m ? (
                        <>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(m.accuracy)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(m.macro_precision)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(m.macro_recall)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(m.macro_f1)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{pct(m.weighted_f1)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{m.latency_ms_per_sample.toFixed(2)} ms</td>
                          <td className="py-3 pl-4 text-right tabular-nums">{formatNumber(m.test_samples)}</td>
                        </>
                      ) : (
                        <td colSpan={7} className="px-4 py-3 text-muted">Evaluation not available</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rob?.contamination_note && (
            <p className="mt-4 rounded-lg border border-neutral/30 bg-neutral/10 p-3 text-xs leading-relaxed text-foreground">
              <span className="font-medium">Benchmark caveat:</span> {rob.contamination_note}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Confusion matrix</CardTitle>
            <CardDescription>Rows are the true label, columns are the predicted label. Hover a cell for details.</CardDescription>
          </CardHeader>
          <CardContent>
            {lr ? <ConfusionMatrix cm={lr.confusion_matrix} title="TF-IDF + Logistic Regression" /> : <p className="text-sm text-muted">Evaluation not available.</p>}
            {rob && <div className="mt-8"><ConfusionMatrix cm={rob.confusion_matrix} title="RoBERTa (pretrained)" /></div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Per-class performance</CardTitle>
            <CardDescription>Precision, recall, and F1 for each sentiment class.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {lr || rob ? (
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                    <th scope="col" className="px-3 py-2 font-medium">Class</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Precision</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Recall</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">F1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[{ n: "LR", m: lr }, { n: "RoBERTa", m: rob }].flatMap(({ n, m }) =>
                    m ? Object.entries(m.per_class).map(([key, c]) => (
                      <tr key={`${n}-${key}`}>
                        <td className="py-2 pr-3 text-muted">{n}</td>
                        <td className="px-3 py-2 font-medium">{c.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(c.precision)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(c.recall)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(c.f1)}</td>
                      </tr>
                    )) : [],
                  )}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted">Evaluation not available.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Model comparison</CardTitle>
            <CardDescription>
              {comparison?.status === "available" ? "Same test split for both models." : "Shown after both models are evaluated."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ComparisonChart lr={lr} rob={rob} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Training class distribution</CardTitle>
            <CardDescription>Cleaned training split of the Logistic Regression model.</CardDescription>
          </CardHeader>
          <CardContent>
            <ClassDistribution training={training} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Machine learning workflow</CardTitle>
          <CardDescription>How a sentence becomes a sentiment label in this project.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 md:grid-cols-3 xl:grid-cols-9">
            {[
              "Raw dataset", "Data cleaning", "Text preprocessing", "Feature extraction / tokenization",
              "Model training or pretrained loading", "Model evaluation", "Sentiment prediction", "API integration",
            ].map((step, i, arr) => (
              <li key={step} className="relative flex flex-col gap-2 rounded-lg border border-border bg-background/60 p-3 text-sm">
                <span className="text-xs font-medium text-primary">Step {i + 1}</span>
                <span className="font-medium text-foreground">{step}</span>
                {i < arr.length - 1 && (
                  <ArrowDown className="absolute -bottom-3 left-1/2 z-10 h-4 w-4 -translate-x-1/2 text-muted md:hidden" aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <section aria-labelledby="concepts" className="space-y-4">
        <h2 id="concepts" className="text-lg font-semibold text-foreground">Key concepts</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {CONCEPTS.map((c) => (
            <Card key={c.title}>
              <CardContent className="space-y-2 p-6">
                <h3 className="flex items-center gap-2 font-semibold text-foreground"><BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />{c.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{c.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}

function ModelCard(props: {
  title: string;
  origin: string;
  status?: ModelInfo;
  architecture: string;
  description: string;
  trainingMethod: string;
  dataset: string;
  sampleCounts: { train?: number; validation?: number; test?: number };
  classes: number;
  empty: { title: string; steps: string[] };
  trained: boolean;
}) {
  const s = props.status?.status ?? "not_loaded";
  const tone = s === "ready" ? "success" : s === "unavailable" ? "danger" : s === "not_trained" ? "warning" : "primary";
  const label = s === "not_loaded" ? "loads on first use" : s.replace("_", " ");
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">{props.title.includes("Logistic") ? <Layers className="h-4 w-4 text-primary" /> : <Cpu className="h-4 w-4 text-primary" />}{props.title}</CardTitle>
          <CardDescription className="mt-1">{props.origin}</CardDescription>
        </div>
        <Badge tone={tone}>{label}</Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted">{props.description}</p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Info label="Architecture" value={props.architecture} wide />
          <Info label="Training method" value={props.trainingMethod} wide />
          <Info label="Dataset source" value={props.dataset} wide />
          <Info label="Sentiment classes" value={`${props.classes} (Positive, Negative, Neutral)`} />
          <Info label="Training samples" value={props.sampleCounts.train != null ? formatNumber(props.sampleCounts.train) : "Not applicable / not known"} />
          <Info label="Validation samples" value={props.sampleCounts.validation != null ? formatNumber(props.sampleCounts.validation) : "Not applicable / not known"} />
          <Info label="Test samples" value={props.sampleCounts.test != null ? formatNumber(props.sampleCounts.test) : "Not evaluated yet"} />
        </dl>
        {!props.trained && (
          <div className="rounded-lg border border-dashed border-border p-4">
            <p className="font-medium text-foreground">{props.empty.title}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
              {props.empty.steps.map((st) => <li key={st}><code className="text-xs">{st.replace(/^(Run: |Then: )/, "")}</code></li>)}
            </ol>
          </div>
        )}
        {props.status?.detail && <p className="text-xs text-muted">{props.status.detail}</p>}
      </CardContent>
    </Card>
  );
}

function Info({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn("min-w-0", wide && "sm:col-span-2")}>
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-foreground">{value}</dd>
    </div>
  );
}

function ConfusionMatrix({ cm, title }: { cm: { labels: string[]; matrix: number[][] }; title: string }) {
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const max = Math.max(1, ...cm.matrix.flat());
  const rowTotals = cm.matrix.map((row) => row.reduce((a, b) => a + b, 0));
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-foreground">{title}</p>
      <div className="grid grid-cols-[6rem_repeat(3,minmax(0,1fr))] gap-1.5 text-xs">
        <span />
        {cm.labels.map((l) => <span key={`h-${l}`} className="pb-1 text-center font-medium text-muted">Pred. {l}</span>)}
        {cm.matrix.map((row, r) => (
          <FragmentRow key={`r-${r}`}>
            <span className="flex items-center font-medium text-muted">True {cm.labels[r]}</span>
            {row.map((v, c) => {
              const intensity = v / max;
              const rowPct = rowTotals[r] ? (v / rowTotals[r]) * 100 : 0;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onMouseEnter={() => setHover({ r, c })}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover({ r, c })}
                  onBlur={() => setHover(null)}
                  aria-label={`True ${cm.labels[r]}, predicted ${cm.labels[c]}: ${v} (${rowPct.toFixed(1)}% of true ${cm.labels[r]})`}
                  className={cn(
                    "flex h-14 flex-col items-center justify-center rounded-lg border border-border tabular-nums transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    r === c ? "text-foreground" : "text-foreground",
                    hover?.r === r && hover?.c === c && "scale-[1.03] border-primary",
                  )}
                  style={{ background: r === c ? `rgba(79,70,229,${0.12 + intensity * 0.5})` : `rgba(220,38,38,${0.06 + intensity * 0.35})` }}
                >
                  <span className="text-sm font-semibold">{formatNumber(v)}</span>
                </button>
              );
            })}
          </FragmentRow>
        ))}
      </div>
      <p className="mt-3 min-h-[2.5rem] text-xs text-muted" aria-live="polite">
        {hover ? (
          <>
            <span className="font-medium text-foreground">True {cm.labels[hover.r]}</span> predicted as{" "}
            <span className="font-medium text-foreground">{cm.labels[hover.c]}</span>: {formatNumber(cm.matrix[hover.r][hover.c])} cases
            ({rowTotals[hover.r] ? ((cm.matrix[hover.r][hover.c] / rowTotals[hover.r]) * 100).toFixed(1) : "0.0"}% of true {cm.labels[hover.r]}).
          </>
        ) : (
          "Diagonal cells are correct predictions. Off-diagonal cells are mistakes."
        )}
      </p>
    </div>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <Fragment>{children}</Fragment>;
}

function ComparisonChart({ lr, rob }: { lr: Metrics | null; rob: Metrics | null }) {
  if (!lr && !rob) return <p className="text-sm text-muted">Evaluation not available.</p>;
  const rows = [
    { metric: "Accuracy", lr: lr?.accuracy ?? 0, roberta: rob?.accuracy ?? 0 },
    { metric: "Macro precision", lr: lr?.macro_precision ?? 0, roberta: rob?.macro_precision ?? 0 },
    { metric: "Macro recall", lr: lr?.macro_recall ?? 0, roberta: rob?.macro_recall ?? 0 },
    { metric: "Macro F1", lr: lr?.macro_f1 ?? 0, roberta: rob?.macro_f1 ?? 0 },
  ];
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
        <YAxis domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => `${(v * 100).toFixed(2)}%`} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="lr" name="TF-IDF + LR" fill={CHART_COLORS.primary} radius={[6, 6, 0, 0]} maxBarSize={36} />
        <Bar dataKey="roberta" name="RoBERTa" fill={CHART_COLORS.neutral} radius={[6, 6, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function ClassDistribution({ training }: { training: TrainingReport | null }) {
  const dist = training?.data_cleaning?.train?.class_distribution;
  if (!dist) return <p className="text-sm text-muted">Available after the Logistic Regression model is trained.</p>;
  const colors: Record<string, string> = { positive: CHART_COLORS.positive, neutral: CHART_COLORS.neutral, negative: CHART_COLORS.negative };
  const data = Object.entries(dist).map(([k, v]) => ({ name: k[0].toUpperCase() + k.slice(1), value: v, key: k }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART_COLORS.axis }} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => formatNumber(v)} />
        <Bar dataKey="value" name="Training rows" radius={[6, 6, 0, 0]} maxBarSize={48}>
          {data.map((d) => <Cell key={d.key} fill={colors[d.key]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

const CONCEPTS = [
  { title: "What is NLP?", body: "Natural Language Processing is the part of AI that turns human text into something a computer can use, such as labels, numbers, or summaries. Sentiment analysis is one NLP task." },
  { title: "What is TF-IDF?", body: "Term Frequency–Inverse Document Frequency scores each word or phrase by how often it appears in one text, weighted down when it appears in almost every text. Words like 'great' get high weight; words like 'the' get low weight." },
  { title: "What is Logistic Regression?", body: "A linear classifier that learns a weight for each feature and converts the weighted sum into class probabilities with a softmax. Because the weights are visible, its predictions are easy to explain." },
  { title: "What is RoBERTa?", body: "A transformer language model. It uses self-attention, so each word's meaning depends on the words around it. That is why 'not bad' can be read differently from 'bad' even though they share a word." },
  { title: "What is a confusion matrix?", body: "A table of true labels against predicted labels. Diagonal cells are correct; off-diagonal cells show which classes the model confuses. It shows the kind of errors, not just how many." },
  { title: "Why is macro F1 important?", body: "Macro F1 averages F1 across the three classes with equal weight. A model that ignores the smallest class gets a poor macro F1 even if its accuracy looks high. Use it alongside accuracy." },
  { title: "Confidence vs. accuracy", body: "Confidence is the probability the model gives its own top class for one input. Accuracy is the share of correct predictions across a labeled test set. A model can be confident and wrong, so confidence is not a measure of correctness." },
];

