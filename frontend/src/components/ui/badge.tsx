import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", {
  variants: {
    tone: {
      neutral: "bg-surface-2 text-muted border border-border",
      primary: "bg-primary/10 text-primary",
      positive: "bg-positive/10 text-positive",
      negative: "bg-negative/10 text-negative",
      amber: "bg-neutral/10 text-neutral",
      success: "bg-positive/10 text-positive",
      warning: "bg-neutral/10 text-neutral",
      danger: "bg-negative/10 text-negative",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
