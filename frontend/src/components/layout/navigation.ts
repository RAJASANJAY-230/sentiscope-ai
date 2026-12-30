import { BarChart3, FileSpreadsheet, History, Info, LayoutDashboard, Settings, Sparkles, Trophy, type LucideIcon } from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  title: string;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Analyze", icon: Sparkles, title: "Sentiment Analyzer" },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, title: "Analytics Dashboard" },
  { to: "/batch", label: "Batch Analysis", icon: FileSpreadsheet, title: "Batch Analysis" },
  { to: "/history", label: "History", icon: History, title: "Analysis History" },
  { to: "/models", label: "Model Performance", icon: Trophy, title: "Model Performance" },
  { to: "/about", label: "About Project", icon: Info, title: "About Project" },
  { to: "/settings", label: "Settings", icon: Settings, title: "Settings" },
];

export function currentNavItem(pathname: string): NavItem {
  return NAV_ITEMS.find((n) => (n.to === "/" ? pathname === "/" : pathname.startsWith(n.to))) ?? {
    to: pathname, label: "Not found", icon: BarChart3, title: "Page not found",
  };
}
