import { useEffect, useState } from "react";
import { Download, Monitor, Moon, Sun, Trash2, ShieldCheck } from "lucide-react";
import { ApiError, downloadFile } from "@/lib/api";
import { MODEL_OPTIONS } from "@/lib/sentiment";
import { formatDateTime } from "@/lib/utils";
import type { Health, ModelKey } from "@/types/api";
import { sentimentApi } from "@/services/sentimentApi";
import { useTheme, type ThemePreference } from "@/contexts/ThemeContext";
import { usePreferences } from "@/contexts/PreferencesContext";
import { useToast } from "@/contexts/ToastContext";
import { useHealth } from "@/hooks/useHealth";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Select, Switch } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

export function SettingsPage() {
  const { preference, setPreference } = useTheme();
  const { prefs, update } = usePreferences();
  const { notify } = useToast();
  const health = useHealth(30000);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<Health | null>(null);

  useEffect(() => {
    if (health.health) setInfo(health.health);
  }, [health.health]);

  const defaultModelLabel = MODEL_OPTIONS.find((o) => o.value === prefs.defaultModel)?.label ?? prefs.defaultModel;
  const current = info?.models.find((m) => m.key === prefs.defaultModel);

  const clear = async () => {
    setBusy(true);
    try {
      const r = await sentimentApi.clearHistory();
      notify({ title: `Cleared ${r.deleted} saved ${r.deleted === 1 ? "analysis" : "analyses"}`, tone: "success" });
      setConfirmClear(false);
    } catch (err) {
      notify({ title: "Could not clear history", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const exportHistory = async () => {
    try {
      await downloadFile("/history/export", "sentiscope_history.csv");
      notify({ title: "History exported", tone: "success" });
    } catch (err) {
      notify({ title: "Export failed", description: err instanceof ApiError ? err.message : "Try again.", tone: "error" });
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Settings" subtitle="Preferences are saved in this browser. The backend stores only what you choose to save." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Light, dark, or follow your system setting.</CardDescription>
          </CardHeader>
          <CardContent>
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3">
              {THEMES.map((t) => {
                const Icon = t.icon;
                const active = preference === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPreference(t.value)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-card border p-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      active ? "border-primary bg-primary/5 text-primary" : "border-border text-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Analysis preferences</CardTitle>
            <CardDescription>Defaults used by the analyzer and batch pages.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="default-model" className="text-sm font-medium text-foreground">Default prediction model</label>
              <Select id="default-model" value={prefs.defaultModel} onChange={(e) => update({ defaultModel: e.target.value as ModelKey })}>
                {MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
              <p className="text-xs text-muted">Current choice: {defaultModelLabel}. The app never switches models silently.</p>
            </div>
            <ToggleRow label="Live analysis" hint="Analyze as you type, after a short pause. Live results are not saved." checked={prefs.liveAnalysis} onChange={(v) => update({ liveAnalysis: v })} />
            <ToggleRow label="Show probability distribution" hint="Display the bars for positive, neutral, and negative." checked={prefs.showProbabilities} onChange={(v) => update({ showProbabilities: v })} />
            <ToggleRow label="Enable optional explanations" hint="Show the Explain button on results. Explanations are approximate." checked={prefs.enableExplanations} onChange={(v) => update({ enableExplanations: v })} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> Privacy</CardTitle>
            <CardDescription>When saving is off, new feedback text and predictions are not stored.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ToggleRow label="Save analysis history" hint="Store completed analyses in the local SQLite database." checked={prefs.saveHistory} onChange={(v) => update({ saveHistory: v })} />
            <div className="flex flex-wrap gap-2 border-t border-border pt-5">
              <Button variant="secondary" onClick={exportHistory}><Download /> Export personal history</Button>
              <Button variant="danger" onClick={() => setConfirmClear(true)}><Trash2 /> Clear history</Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>System information</CardTitle>
            <CardDescription>Live values from the backend.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <Info label="Backend status">
                {health.error ? <Badge tone="danger">Offline</Badge> : info ? <Badge tone="success">Connected</Badge> : <Badge>Checking…</Badge>}
              </Info>
              <Info label="Model readiness">
                {current ? <Badge tone={current.status === "ready" ? "success" : "warning"}>{current.status.replace("_", " ")}</Badge> : "—"}
              </Info>
              <Info label="Current model">{defaultModelLabel}</Info>
              <Info label="Compute device">{info ? info.device.toUpperCase() : "—"}</Info>
              <Info label="Application version">{info?.version ?? "—"}</Info>
              <Info label="Last checked">{health.health ? formatDateTime(new Date().toISOString()) : "—"}</Info>
            </dl>
            <div className="mt-6 space-y-2 border-t border-border pt-4 text-xs text-muted">
              {info?.models.map((m) => (
                <p key={m.key}><span className="font-medium text-foreground">{m.label}:</span> {m.detail ?? m.type}</p>
              ))}
            </div>
            <Button variant="ghost" size="sm" className="mt-4" onClick={health.refresh}>Refresh status</Button>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear all saved analyses?"
        description="Every record in your history will be deleted permanently. This cannot be undone."
        confirmLabel="Clear history"
        onCancel={() => setConfirmClear(false)}
        onConfirm={clear}
        busy={busy}
      />
    </div>
  );
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} label={label} />
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-medium text-foreground">{children}</dd>
    </div>
  );
}
