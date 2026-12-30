import { Database, Cpu, GitBranch, Layers, Monitor, Server, ShieldCheck, Sparkles, Target } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const SECTIONS = [
  {
    id: "abstract", title: "Project abstract",
    body: "SentiScope AI classifies feedback, reviews, and comments as Positive, Negative, or Neutral. It combines a pretrained RoBERTa transformer with a traditional TF-IDF and Logistic Regression model trained in this project. Results include a model-generated confidence, the full probability distribution, optional word-level explanations, batch processing, history, and analytics computed from stored records.",
  },
  {
    id: "problem", title: "Problem statement",
    body: "Organizations receive large volumes of customer feedback that is slow to read by hand. Keyword counting misses negation ('not bad') and context. A practical tool needs a real model, honest confidence, and a clear view of where it is weak.",
  },
  {
    id: "objectives", title: "Project objectives",
    body: "Build a working three-class sentiment classifier; compare a transformer with a classical model on the same held-out data; expose predictions, probabilities, and explanations through an API and a web interface; store and analyze results; and report only metrics that were actually computed.",
  },
  {
    id: "solution", title: "Proposed solution",
    body: "A FastAPI backend loads both models once per process, runs inference in worker threads, and stores results in SQLite. A React interface calls the API for live analysis, batch CSV processing, history search, dashboards, and model evaluation. Training and evaluation are separate scripts so the numbers can be reproduced.",
  },
];

const STACK = [
  { icon: Monitor, label: "Frontend", items: "React, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts, React Router" },
  { icon: Server, label: "Backend", items: "Python 3.11+, FastAPI, Pydantic, SQLAlchemy, SQLite, Pandas, NumPy" },
  { icon: Cpu, label: "Machine learning", items: "PyTorch, Hugging Face Transformers, scikit-learn, Joblib" },
  { icon: Database, label: "Data", items: "TweetEval sentiment (Hugging Face), official train / validation / test splits" },
];

export function AboutPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="About SentiScope AI" subtitle="An academic internship project in applied machine learning and natural language processing." />

      <Card>
        <CardContent className="grid gap-6 p-6 md:grid-cols-2 lg:grid-cols-4">
          <Field label="Project title" value="AI-Based Sentiment Analysis System" />
          <Field label="Application name" value="SentiScope AI" />
          <Field label="Developed by" value="Raghuveer Gandhi R" />
          <Field label="Internship organization" value="Wyntrix Innovation OPC Private Limited" />
          <Field label="Internship domain" value="Artificial Intelligence and Machine Learning" />
          <Field label="Tagline" value="Turn feedback into meaningful insights." />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.id} id={s.id}>
            <CardHeader><CardTitle>{s.title}</CardTitle></CardHeader>
            <CardContent><p className="text-sm leading-relaxed text-muted">{s.body}</p></CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><GitBranch className="h-4 w-4 text-primary" aria-hidden="true" /> System architecture</CardTitle>
        </CardHeader>
        <CardContent>
          <ArchitectureDiagram />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Technology stack</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {STACK.map((s) => (
              <div key={s.label} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><s.icon className="h-4 w-4" aria-hidden="true" /></span>
                <div>
                  <p className="text-sm font-medium text-foreground">{s.label}</p>
                  <p className="text-sm text-muted">{s.items}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Machine learning methodology</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-muted">
            <p>Data is cleaned (missing values, exact duplicates, and texts with conflicting labels are removed) and checked for leakage between splits.</p>
            <p>The TF-IDF vectorizer is fitted on training data only. The regularization strength is chosen on the validation split. The test split is used once, in the evaluation script.</p>
            <p>Negations such as &ldquo;not&rdquo; and &ldquo;never&rdquo; and contractions like &ldquo;didn't&rdquo; are preserved as features, and unigrams plus bigrams capture phrases like &ldquo;not good&rdquo;.</p>
            <p>The transformer is used with its model-card preprocessing. Long texts are split into sentence-aware chunks and averaged by token count, so nothing is silently cut off.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Dataset information</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-muted">
            <p>
              <span className="font-medium text-foreground">TweetEval (sentiment)</span>, published by Barbieri et al. (2020) on Hugging Face as <code className="text-xs">tweet_eval</code>. Its three labels are negative, neutral, and positive.
            </p>
            <p>Tweets are informal and short, which differs from product reviews. Results on other kinds of feedback can differ, so an independent evaluation set is recommended.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Model evaluation methodology</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-muted">
            <p>Metrics are accuracy, macro and weighted F1, per-class precision and recall, and a confusion matrix. Each figure on the Model Performance page is read from the evaluation output file.</p>
            <p>Pretrained models may have seen similar public data, so benchmark numbers are labeled as benchmark results. Confidence is shown separately from accuracy.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Real-world applications</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
              <li>Triage of customer support and product reviews</li>
              <li>Tracking sentiment over time with the analytics dashboard</li>
              <li>Batch review of survey comments exported as CSV</li>
              <li>Teaching NLP, including how explanations and metrics are produced</li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Limitations</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
              <li>English is the primary supported language. Other languages are not evaluated.</li>
              <li>Sarcasm and irony are often misread (for example, &ldquo;Great, another delivery delay.&rdquo;).</li>
              <li>Very short texts carry little signal and are less reliable.</li>
              <li>Confidence is a model output, not a guarantee of correctness.</li>
              <li>Batch jobs run in one server process and are kept in memory.</li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Future enhancements</CardTitle></CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
              <li>Probability calibration fitted on validation data, with calibration metrics</li>
              <li>An independent, manually labeled product review evaluation set</li>
              <li>Authentication and per-user isolation if the app is ever deployed publicly</li>
              <li>Persistent batch jobs and background workers</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" aria-hidden="true" /> References and acknowledgments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted">
          <ul className="list-disc space-y-2 pl-5">
            <li>Barbieri, F., Camacho-Collados, J., Espinosa-Anke, L., &amp; Neves, L. (2020). TweetEval: Unified benchmark and comparative evaluation for tweet classification. <em>Findings of EMNLP</em>.</li>
            <li>Liu, Y. et al. (2019). RoBERTa: A robustly optimized BERT pretraining approach. <a className="text-primary hover:underline" href="https://arxiv.org/abs/1907.11692" target="_blank" rel="noreferrer">arXiv:1907.11692</a>.</li>
            <li>Model card: <a className="text-primary hover:underline" href="https://huggingface.co/cardiffnlp/twitter-roberta-base-sentiment-latest" target="_blank" rel="noreferrer">cardiffnlp/twitter-roberta-base-sentiment-latest</a>.</li>
            <li>Dataset: <a className="text-primary hover:underline" href="https://huggingface.co/datasets/tweet_eval" target="_blank" rel="noreferrer">tweet_eval</a>.</li>
            <li>Built with open-source libraries including FastAPI, scikit-learn, PyTorch, Hugging Face Transformers, React, and Recharts.</li>
          </ul>
          <p className="pt-2 text-xs">This page lists only the people and sources that contributed to the project. It does not claim any endorsement or award.</p>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2 text-xs text-muted">
        <Badge tone="positive"><ShieldCheck className="h-3 w-3" aria-hidden="true" /> No paid AI APIs</Badge>
        <Badge tone="primary"><Target className="h-3 w-3" aria-hidden="true" /> Model outputs only</Badge>
        <Badge tone="neutral"><Layers className="h-3 w-3" aria-hidden="true" /> Runs locally on CPU</Badge>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 font-medium text-foreground">{value}</p>
    </div>
  );
}

function ArchitectureDiagram() {
  const box = "fill-surface stroke-border";
  return (
    <div className="overflow-x-auto">
      <svg viewBox="0 0 960 300" role="img" aria-labelledby="arch-title arch-desc" className="mx-auto min-w-[640px] w-full">
        <title id="arch-title">SentiScope AI architecture</title>
        <desc id="arch-desc">The React frontend calls the FastAPI backend, which runs the RoBERTa and Logistic Regression models and stores results in SQLite.</desc>
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" className="fill-muted" />
          </marker>
        </defs>
        <g className="text-[13px]">
          <rect x="20" y="110" width="170" height="80" rx="14" className={box} strokeWidth="1.2" />
          <text x="105" y="142" textAnchor="middle" className="fill-foreground font-semibold">React frontend</text>
          <text x="105" y="164" textAnchor="middle" className="fill-muted text-[11px]">Analyzer · Batch · Dashboard</text>

          <rect x="250" y="40" width="250" height="220" rx="16" className="fill-primary/5 stroke-primary" strokeWidth="1.2" />
          <text x="375" y="68" textAnchor="middle" className="fill-foreground font-semibold">FastAPI backend</text>
          <text x="375" y="88" textAnchor="middle" className="fill-muted text-[11px]">/api/analyze · /api/batch · /api/history</text>
          <rect x="275" y="110" width="200" height="40" rx="10" className={box} strokeWidth="1" />
          <text x="375" y="135" textAnchor="middle" className="fill-foreground">Model registry (cached)</text>
          <rect x="275" y="165" width="200" height="40" rx="10" className={box} strokeWidth="1" />
          <text x="375" y="190" textAnchor="middle" className="fill-foreground">Batch jobs · Analytics</text>
          <rect x="275" y="220" width="200" height="26" rx="8" className={box} strokeWidth="1" />
          <text x="375" y="238" textAnchor="middle" className="fill-foreground text-[11px]">SQLAlchemy → SQLite</text>

          <rect x="580" y="30" width="170" height="80" rx="14" className={box} strokeWidth="1.2" />
          <text x="665" y="60" textAnchor="middle" className="fill-foreground font-semibold">RoBERTa</text>
          <text x="665" y="82" textAnchor="middle" className="fill-muted text-[11px]">PyTorch · pretrained</text>
          <rect x="580" y="150" width="170" height="80" rx="14" className={box} strokeWidth="1.2" />
          <text x="665" y="180" textAnchor="middle" className="fill-foreground font-semibold">TF-IDF + LR</text>
          <text x="665" y="202" textAnchor="middle" className="fill-muted text-[11px]">scikit-learn · joblib</text>

          <rect x="580" y="250" width="170" height="30" rx="8" className={box} strokeWidth="1" />
          <text x="665" y="270" textAnchor="middle" className="fill-muted text-[11px]">metrics/*.json (evaluation)</text>
        </g>
        <g stroke="currentColor" className="text-muted" strokeWidth="1.4" fill="none" markerEnd="url(#arrow)">
          <path d="M190 150 H250" />
          <path d="M500 130 H580" transform="translate(0,-20)" />
          <path d="M500 190 H580" transform="translate(0,-20)" />
        </g>
      </svg>
    </div>
  );
}
