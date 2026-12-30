import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { ModelKey } from "@/types/api";

export interface Preferences {
  defaultModel: ModelKey;
  liveAnalysis: boolean;
  showProbabilities: boolean;
  enableExplanations: boolean;
  saveHistory: boolean;
}

const DEFAULTS: Preferences = {
  defaultModel: "roberta",
  liveAnalysis: false,
  showProbabilities: true,
  enableExplanations: true,
  saveHistory: true,
};
const STORAGE_KEY = "sentiscope.preferences";

function load(): Preferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      ...DEFAULTS,
      ...parsed,
      defaultModel: parsed.defaultModel === "logistic_regression" ? "logistic_regression" : "roberta",
    };
  } catch {
    return DEFAULTS;
  }
}

interface PreferencesValue {
  prefs: Preferences;
  update: (patch: Partial<Preferences>) => void;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(load);
  const update = useCallback((patch: Partial<Preferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  const value = useMemo(() => ({ prefs, update }), [prefs, update]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}
