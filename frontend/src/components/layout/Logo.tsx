/** Original SentiScope mark: a speech bubble holding a sentiment waveform with an analytics spark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none">
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M7.5 11.2A3.7 3.7 0 0 1 11.2 7.5h9.6a3.7 3.7 0 0 1 3.7 3.7v5.6a3.7 3.7 0 0 1-3.7 3.7h-4.9l-3.9 3v-3h-.8a3.7 3.7 0 0 1-3.7-3.7z"
        className="fill-white"
      />
      <path d="M10.5 14.1l1.9-2.4 1.8 3.5 1.6-2.1 1.4 1.8h2.1" className="stroke-primary" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24.2" cy="8.2" r="1.9" className="fill-white/80" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className="h-8 w-8" />
      <span className="text-[15px] font-semibold tracking-tight text-foreground">SentiScope AI</span>
    </span>
  );
}
