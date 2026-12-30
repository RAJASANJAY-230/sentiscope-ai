import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Clipboard, Download, Info, Plus, Save, Sparkles } from "lucide-react";
import type { Prediction } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/tooltip";
import { ConfidenceRing } from "./ConfidenceRing";
import { ProbabilityBars } from "./ProbabilityBars";
import { ExplanationPanel } from "./ExplanationPanel";
import { SENTIMENT_META } from "@/lib/sentiment";
import { formatNumber } from "@/lib/utils";
import { usePreferences } from "@/contexts/PreferencesContext";
import { downloadText } from "@/utils/download";

interface Props {
  result: Prediction;
  onAnalyzeAnother: () => void;
  onSave: () => Promise<void>;
  saving: boolean;
  onCopied: () => void;
}

/** The right-hand result card: sentiment, animated confidence, probability bars and actions. */
export function SentimentResult({ result, onAnalyzeAnother, onSave, saving, onCopied }: Props) {
  const { prefs } = usePreferences();
  const meta = SENTIMENT_META[result.sentiment];
  const Icon = meta.icon;
  const reduce = useReducedMotion();
  const [showExplain, setShowExplain] = useState(false);

  const copy = async () => {
    const summary = `Sentiment: ${result.sentiment}\nConfidence: ${(result.confidence * 100).toFixed(1)}%\nModel: ${result.model_label}\nFeedback: ${result.text}`;
    try {
      await navigator.clipboard.writeText(summary);
      onCopied();
    } catch {
      /* clipboard blocked: the user still has the on-screen text */
    }
  };

  const download = () => {
    const payload = {
      text: result.text,
      sentiment: result.sentiment,
      confidence: result.confidence,
      probabilities: result.probabilities,
      model: result.model,
      processing_time_ms: result.processing_time_ms,
      timestamp: result.timestamp,
    };
    downloadText("sentiscope_result.json", JSON.stringify(payload, null, 2), "application/json");
  };

  return (
    <motion.div
      key={`${result.timestamp}-${result.sentiment}`}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card className="overflow-hidden">
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-2">
            <Badge tone={result.sentiment === "Positive" ? "positive" : result.sentiment === "Negative" ? "negative" : "amber"}
              className="px-3 py-1 text-sm">
              <Icon aria-hidden="true" className="h-4 w-4" />
              {result.sentiment}
            </Badge>
            <p className="text-sm text-muted">{meta.description}</p>
          </div>
          <Tooltip content="Model confidence is the highest class probability the model produced. It describes how strongly the model prefers that class. It is not the same thing as measured accuracy on held-out data.">
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <Info className="h-3.5 w-3.5" aria-hidden="true" /> What is confidence?
            </span>
          </Tooltip>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="flex flex-col items-center gap-4">
            <ConfidenceRing value={result.confidence} strokeClass={meta.ring} />
            {result.is_uncertain && (
              <p role="note" className="flex max-w-md items-start gap-2 rounded-lg border border-neutral/30 bg-neutral/10 px-3 py-2 text-sm text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-neutral" aria-hidden="true" />
                {result.uncertainty_message}
              </p>
            )}
          </div>

          {prefs.showProbabilities && (
            <section aria-labelledby="prob-heading" className="space-y-3">
              <h3 id="prob-heading" className="text-sm font-medium text-foreground">Probability distribution</h3>
              <ProbabilityBars probabilities={result.probabilities} />
            </section>
          )}

          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-background/60 p-4 text-sm sm:grid-cols-4">
            <Meta label="Model" value={result.model_label} />
            <Meta label="Time" value={`${result.processing_time_ms.toFixed(0)} ms`} />
            <Meta label="Words" value={formatNumber(result.word_count)} />
            <Meta label="Characters" value={formatNumber(result.character_count)} />
          </dl>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={copy}><Clipboard /> Copy result</Button>
            <Button size="sm" variant="secondary" onClick={download}><Download /> Download</Button>
            {result.saved ? (
              <Button size="sm" variant="secondary" disabled><Save /> Saved to history</Button>
            ) : (
              <Button size="sm" variant="outline" onClick={onSave} disabled={saving}>
                <Save /> {saving ? "Saving…" : "Save to history"}
              </Button>
            )}
            {prefs.enableExplanations && (
              <Button size="sm" variant="secondary" onClick={() => setShowExplain((s) => !s)} aria-expanded={showExplain}>
                <Sparkles /> {showExplain ? "Hide explanation" : "Explain prediction"}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onAnalyzeAnother}><Plus /> Analyze another</Button>
          </div>

          {prefs.enableExplanations && showExplain && (
            <ExplanationPanel text={result.text} model={result.model} enabled={showExplain} />
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="truncate font-medium text-foreground">{value}</dd>
    </div>
  );
}
