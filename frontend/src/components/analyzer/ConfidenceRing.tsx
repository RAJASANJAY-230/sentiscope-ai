import { motion, useReducedMotion } from "framer-motion";
import { cn, formatPercent } from "@/lib/utils";

interface Props {
  value: number; // 0..1, model-generated
  strokeClass: string;
  size?: number;
}

/** Animated circular progress for the model's confidence (max class probability). */
export function ConfidenceRing({ value, strokeClass, size = 168 }: Props) {
  const reduce = useReducedMotion();
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-surface-2" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          className={cn(strokeClass)}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value) }}
          transition={reduce ? { duration: 0 } : { duration: 0.9, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-3xl font-semibold tabular-nums text-foreground">{formatPercent(value)}</span>
        <span className="text-xs text-muted">Model confidence</span>
      </div>
    </div>
  );
}
