import { motion, useReducedMotion } from "framer-motion";

/** Minimal waveform illustration used before the first analysis. */
export function EmptyResult() {
  const reduce = useReducedMotion();
  const bars = [14, 28, 20, 40, 26, 46, 22, 34, 16, 30, 18];
  return (
    <div className="flex h-full min-h-[22rem] flex-col items-center justify-center gap-6 px-6 py-10 text-center">
      <div className="flex h-16 items-end gap-1.5" aria-hidden="true">
        {bars.map((h, i) => (
          <motion.span
            key={i}
            className="w-1.5 rounded-full bg-primary/40"
            style={{ height: h }}
            animate={reduce ? undefined : { scaleY: [1, 0.55, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }}
          />
        ))}
      </div>
      <div>
        <h3 className="text-base font-semibold text-foreground">No analysis yet</h3>
        <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
          Enter feedback on the left, or pick an example, then run the analysis to see the sentiment and model confidence.
        </p>
      </div>
    </div>
  );
}
