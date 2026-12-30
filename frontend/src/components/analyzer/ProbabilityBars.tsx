import { motion, useReducedMotion } from "framer-motion";
import type { Probabilities } from "@/types/api";
import { formatPercent } from "@/lib/utils";

const ROWS: { key: keyof Probabilities; label: string; bar: string }[] = [
  { key: "positive", label: "Positive", bar: "bg-positive" },
  { key: "neutral", label: "Neutral", bar: "bg-neutral" },
  { key: "negative", label: "Negative", bar: "bg-negative" },
];

/** Probability distribution for all three classes. Values come from the model output. */
export function ProbabilityBars({ probabilities }: { probabilities: Probabilities }) {
  const reduce = useReducedMotion();
  return (
    <ul className="space-y-3" aria-label="Probability distribution">
      {ROWS.map((row, i) => {
        const value = probabilities[row.key];
        return (
          <li key={row.key} className="grid grid-cols-[5.5rem_1fr_3.75rem] items-center gap-3 text-sm">
            <span className="text-muted">{row.label}</span>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="presentation">
              <motion.div
                className={`h-full rounded-full ${row.bar}`}
                initial={{ width: 0 }}
                animate={{ width: `${(value * 100).toFixed(2)}%` }}
                transition={reduce ? { duration: 0 } : { duration: 0.7, delay: 0.1 + i * 0.08, ease: "easeOut" }}
              />
            </div>
            <span className="text-right font-medium tabular-nums text-foreground" data-testid={`prob-${row.key}`}>
              {formatPercent(value)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
