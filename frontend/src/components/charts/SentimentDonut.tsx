import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CHART_COLORS, TOOLTIP_STYLE } from "./chartTheme";
import { formatNumber } from "@/lib/utils";

interface Props {
  counts: { positive: number; negative: number; neutral: number };
  height?: number;
}

/** Donut chart of sentiment counts with a legend that also shows the numbers (not color alone). */
export function SentimentDonut({ counts, height = 220 }: Props) {
  const data = [
    { name: "Positive", value: counts.positive, color: CHART_COLORS.positive },
    { name: "Negative", value: counts.negative, color: CHART_COLORS.negative },
    { name: "Neutral", value: counts.neutral, color: CHART_COLORS.neutral },
  ];
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative" style={{ width: height, height }} role="img" aria-label={`Sentiment distribution: ${data.map((d) => `${d.name} ${d.value}`).join(", ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" innerRadius="64%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => formatNumber(v)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums text-foreground">{formatNumber(total)}</span>
          <span className="text-xs text-muted">analyzed</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm sm:w-auto">
        {data.map((d) => (
          <li key={d.name} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-2 text-muted">
              <i className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
              {d.name}
            </span>
            <span className="font-medium tabular-nums text-foreground">
              {formatNumber(d.value)}
              <span className="ml-1.5 text-xs text-muted">{total ? `${((d.value / total) * 100).toFixed(1)}%` : "0%"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
