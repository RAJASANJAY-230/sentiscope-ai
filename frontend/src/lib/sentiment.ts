import { Frown, Minus, Smile, type LucideIcon } from "lucide-react";
import type { Sentiment } from "@/types/api";

/** Colors from the design system. Sentiment is never shown by color alone: each has an icon and a label. */
export const SENTIMENT_META: Record<Sentiment, { icon: LucideIcon; text: string; bg: string; ring: string; bar: string; description: string }> = {
  Positive: {
    icon: Smile,
    text: "text-positive",
    bg: "bg-positive/10",
    ring: "stroke-positive",
    bar: "bg-positive",
    description: "The feedback expresses approval, satisfaction, or praise.",
  },
  Negative: {
    icon: Frown,
    text: "text-negative",
    bg: "bg-negative/10",
    ring: "stroke-negative",
    bar: "bg-negative",
    description: "The feedback expresses dissatisfaction, criticism, or complaint.",
  },
  Neutral: {
    icon: Minus,
    text: "text-neutral",
    bg: "bg-neutral/10",
    ring: "stroke-neutral",
    bar: "bg-neutral",
    description: "The feedback is factual, mixed, or without a clear opinion.",
  },
};

export const MODEL_OPTIONS = [
  { value: "roberta", label: "RoBERTa — Advanced NLP" },
  { value: "logistic_regression", label: "Logistic Regression — Traditional ML" },
] as const;

export const SAMPLE_FEEDBACK: { label: string; text: string }[] = [
  { label: "Positive review", text: "I love how quickly the order arrived. Great experience, thank you!" },
  { label: "Negative review", text: "This is absolutely terrible. The item broke after one day." },
  { label: "Neutral statement", text: "The package arrived on Tuesday." },
  { label: "Mixed feedback", text: "The camera is excellent, but the battery is terrible." },
  { label: "Negation example", text: "I am not happy with the service, and the phone is not bad at all." },
  { label: "Emoji feedback", text: "Absolutely amazing sound quality 😍" },
];
