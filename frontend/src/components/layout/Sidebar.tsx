import { NavLink } from "react-router-dom";
import { Moon, Sun, Monitor, Wifi, WifiOff, Cpu, Circle } from "lucide-react";
import { Wordmark } from "./Logo";
import { NAV_ITEMS } from "./navigation";
import { cn } from "@/lib/utils";
import { useTheme } from "@/contexts/ThemeContext";
import type { HealthState } from "@/hooks/useHealth";
import { Tooltip } from "@/components/ui/tooltip";

export function SidebarContent({ health, onNavigate }: { health: HealthState; onNavigate?: () => void }) {
  const { preference, setPreference } = useTheme();
  const backendOnline = !!health.health && !health.error;
  const readyModel = health.health?.models.find((m) => m.status === "ready");
  const modelStatusText = !backendOnline
    ? "Unknown"
    : readyModel
      ? `${readyModel.label} ready`
      : "No model ready";

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <NavLink to="/" onClick={onNavigate} aria-label="SentiScope AI home">
          <Wordmark />
        </NavLink>
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-2">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                isActive ? "bg-primary/10 text-primary" : "text-muted hover:bg-surface-2 hover:text-foreground",
              )
            }
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 border-t border-border p-4 text-xs">
        <div className="space-y-2">
          <StatusRow
            icon={backendOnline ? Wifi : WifiOff}
            label="Backend"
            value={backendOnline ? "Connected" : health.loading ? "Checking…" : "Offline"}
            tone={backendOnline ? "positive" : "negative"}
          />
          <StatusRow
            icon={Cpu}
            label="Models"
            value={modelStatusText}
            tone={readyModel ? "positive" : "neutral"}
          />
          {backendOnline && health.health && (
            <StatusRow icon={Circle} label="Device" value={health.health.device.toUpperCase()} tone="neutral" />
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-muted">Theme</span>
          <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-lg border border-border p-0.5">
            {(["light", "dark", "system"] as const).map((t) => {
              const Icon = t === "light" ? Sun : t === "dark" ? Moon : Monitor;
              const active = preference === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`${t} theme`}
                  onClick={() => setPreference(t)}
                  className={cn(
                    "flex h-6 w-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    active ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>

        <p className="pt-1 leading-relaxed text-muted">
          Developed by <span className="font-medium text-foreground">Raghuveer Gandhi R</span>
          <br />
          Wyntrix Innovation OPC Private Limited
        </p>
        <Tooltip content={`SentiScope AI v${health.health?.version ?? "—"}`} className="text-muted">
          <span>v{health.health?.version ?? "—"}</span>
        </Tooltip>
      </div>
    </div>
  );
}

function StatusRow({ icon: Icon, label, value, tone }: { icon: typeof Wifi; label: string; value: string; tone: "positive" | "negative" | "neutral" }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 text-muted">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </span>
      <span className="flex items-center gap-1.5 font-medium text-foreground">
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 rounded-full", tone === "positive" && "bg-positive", tone === "negative" && "bg-negative", tone === "neutral" && "bg-neutral")}
        />
        <span className="max-w-[9rem] truncate">{value}</span>
      </span>
    </div>
  );
}
