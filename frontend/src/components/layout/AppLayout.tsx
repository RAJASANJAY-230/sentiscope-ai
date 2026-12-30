import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { SidebarContent } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useHealth } from "@/hooks/useHealth";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

/** Application shell: fixed sidebar on desktop, drawer on mobile, top bar, and routed content. */
export function AppLayout() {
  const location = useLocation();
  const health = useHealth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-border bg-surface lg:block" aria-label="Sidebar">
        <SidebarContent health={health} />
      </aside>

      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
            <motion.div
              className="absolute inset-0 bg-slate-950/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              initial={reduce ? false : { x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-border bg-surface shadow-soft"
            >
              <div className="absolute right-3 top-4 z-10">
                <Button variant="ghost" size="icon" onClick={() => setDrawerOpen(false)} aria-label="Close navigation menu">
                  <X />
                </Button>
              </div>
              <SidebarContent health={health} onNavigate={() => setDrawerOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="lg:pl-64">
        <TopBar pathname={location.pathname} health={health} onMenu={() => setDrawerOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {health.error && (
            <div role="alert" className="mb-6 rounded-card border border-negative/30 bg-negative/5 px-5 py-3 text-sm">
              <span className="font-medium text-foreground">Backend not reachable.</span>{" "}
              <span className="text-muted">Start it with <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">uvicorn app.main:app --reload --port 8000</code> in the backend folder, then click retry.</span>{" "}
              <button type="button" onClick={health.refresh} className="font-medium text-primary underline-offset-2 hover:underline">Retry</button>
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
