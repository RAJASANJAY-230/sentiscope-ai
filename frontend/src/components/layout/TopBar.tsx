import { Link } from "react-router-dom";
import { Info, Menu, Moon, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { currentNavItem } from "./navigation";
import type { HealthState } from "@/hooks/useHealth";
import { useTheme } from "@/contexts/ThemeContext";

interface Props {
  pathname: string;
  health: HealthState;
  onMenu: () => void;
}

export function TopBar({ pathname, health, onMenu }: Props) {
  const item = currentNavItem(pathname);
  const { resolved, toggle } = useTheme();
  const defaultModel = health.health?.models.find((m) => m.is_default);
  const badgeTone =
    !defaultModel ? "neutral" : defaultModel.status === "ready" ? "success" : defaultModel.status === "not_loaded" ? "primary" : "warning";
  const badgeText = !defaultModel
    ? "Checking models"
    : defaultModel.status === "ready"
      ? "RoBERTa ready"
      : defaultModel.status === "not_loaded"
        ? "RoBERTa loads on first use"
        : `RoBERTa ${defaultModel.status === "unavailable" ? "unavailable" : defaultModel.status.replace("_", " ")}`;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur sm:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open navigation menu">
        <Menu />
      </Button>
      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden text-xs text-muted sm:block">
          <ol className="flex items-center gap-1.5">
            <li><Link to="/" className="hover:text-foreground">SentiScope</Link></li>
            {item.to !== "/" && <li aria-hidden="true">/</li>}
            {item.to !== "/" && <li className="text-foreground">{item.label}</li>}
          </ol>
        </nav>
        <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">{item.title}</h1>
      </div>
      <Badge tone={badgeTone} className="hidden md:inline-flex" aria-live="polite">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
        {badgeText}
      </Badge>
      <Button variant="ghost" size="icon" onClick={toggle} aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
        {resolved === "dark" ? <Sun /> : <Moon />}
      </Button>
      <Link
        to="/about"
        aria-label="Project information"
        className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Info className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Project info</span>
      </Link>
    </header>
  );
}
