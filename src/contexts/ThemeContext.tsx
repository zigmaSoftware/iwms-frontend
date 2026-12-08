import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";

import { runThemeTransition, type ThemeTransitionOrigin } from "@/lib/themeTransition";

type Theme = "light" | "dark";

type ThemePalette = {
  primary: string;
  primaryHover: string;
  primarySoft: string;
  primaryGradient: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  surface: string;
  surfaceMuted: string;
  surfaceAlt: string;
  border: string;
  text: string;
  mutedText: string;
  cardShadow: string;
};

interface ThemeContextType {
  theme: Theme;
  /** Pass the click event to animate the sun / moon from the clicked button. */
  toggleTheme: (origin?: ThemeTransitionOrigin) => void;
  palette: ThemePalette;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_PALETTES: Record<Theme, ThemePalette> = {
  // Professional palette: deep blue brand on cool slate neutrals with a warm
  // amber accent; kept in sync with the --admin-* defaults in index.css.
  light: {
    primary: "#3b82f6",
    primaryHover: "#2563eb",
    primarySoft: "#eff6ff",
    primaryGradient: "#2563eb",
    accent: "#f59e0b",
    accentHover: "#d97706",
    accentSoft: "#fffbeb",
    surface: "#f8fafc",
    surfaceMuted: "#f1f5f9",
    surfaceAlt: "#ffffff",
    border: "#e2e8f0",
    text: "#1e293b",
    mutedText: "#64748b",
    cardShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 12px 32px -12px rgba(37, 99, 235, 0.10)",
  },
  dark: {
    primary: "#3b82f6",
    primaryHover: "#60a5fa",
    primarySoft: "rgba(59, 130, 246, 0.16)",
    primaryGradient: "#2563eb",
    accent: "#f59e0b",
    accentHover: "#fbbf24",
    accentSoft: "rgba(245, 158, 11, 0.16)",
    surface: "#0f172a",
    surfaceMuted: "#1e293b",
    surfaceAlt: "#1e293b",
    border: "#334155",
    text: "#f1f5f9",
    mutedText: "#94a3b8",
    cardShadow: "0 10px 30px -12px rgba(0, 0, 0, 0.6)",
  },
};

function applyThemeToDocument(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  Object.entries(THEME_PALETTES[theme]).forEach(([token, value]) => {
    root.style.setProperty(`--admin-${token}`, value);
  });
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("iwms-theme");
    return (saved as Theme) || "light";
  });

  const palette = useMemo(() => THEME_PALETTES[theme], [theme]);

  useEffect(() => {
    localStorage.setItem("iwms-theme", theme);
    applyThemeToDocument(theme);
  }, [theme]);

  const toggleTheme = (origin?: ThemeTransitionOrigin) => {
    const next: Theme = theme === "light" ? "dark" : "light";
    void runThemeTransition(
      next,
      () => {
        // Must land synchronously so the view transition snapshots the new theme.
        applyThemeToDocument(next);
        flushSync(() => setTheme(next));
      },
      origin,
    );
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, palette }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}
