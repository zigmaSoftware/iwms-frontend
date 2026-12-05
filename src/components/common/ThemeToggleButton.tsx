import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { useTheme } from "@/contexts/ThemeContext";

interface ThemeToggleButtonProps {
  className?: string;
  showLabel?: boolean;
  /** "icon": one square button showing the current mode's icon (sun / moon). */
  variant?: "switch" | "icon";
}

export function ThemeToggleButton({
  className,
  showLabel = true,
  variant = "switch",
}: ThemeToggleButtonProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const { t } = useTranslation();
  const modeLabel = isDark ? t("common.theme_dark") : t("common.theme_light");

  if (variant === "icon") {
    const next = isDark ? t("common.theme_light") : t("common.theme_dark");
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={t("common.theme_mode_label", "Theme") + ": " + modeLabel}
        title={next}
        onClick={toggleTheme}
        className={cn("grid place-items-center", className)}
      >
        {isDark ? (
          <Moon className="h-[18px] w-[18px]" aria-hidden />
        ) : (
          <Sun className="h-[18px] w-[18px]" aria-hidden />
        )}
      </button>
    );
  }

  // Icon-only: a small sun | moon switch — the active mode is highlighted,
  // so it reads at a glance which theme is on and what a click changes to.
  if (!showLabel) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={t("common.theme_mode_label", "Theme") + ": " + modeLabel}
        title={modeLabel}
        onClick={toggleTheme}
        className={cn(
          "relative inline-flex h-8 items-center gap-0.5 rounded-full border p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2",
          isDark
            ? "border-white/10 bg-white/[0.06] focus-visible:ring-white/30"
            : "border-[var(--admin-border)] bg-white/70 focus-visible:ring-[var(--admin-primarySoft)]",
          className,
          "w-auto",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid h-7 w-7 place-items-center rounded-full transition-all duration-300",
            !isDark ? "bg-amber-100 text-amber-600 shadow-sm" : "text-gray-500",
          )}
        >
          <Sun className="h-4 w-4" />
        </span>
        <span
          aria-hidden
          className={cn(
            "grid h-7 w-7 place-items-center rounded-full transition-all duration-300",
            isDark ? "bg-indigo-500/25 text-indigo-200 shadow-sm" : "text-gray-400",
          )}
        >
          <Moon className="h-4 w-4" />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label="Toggle theme"
      title={!showLabel ? modeLabel : undefined}
      onClick={toggleTheme}
      className={cn(
        "rainbow-border flex items-center rounded-full border py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2",
        showLabel ? "gap-2 px-3" : "h-11 w-11 justify-center px-0",
        isDark
          ? "border-white/15 bg-white/5 text-white focus-visible:ring-white/30"
          : "border-[var(--admin-border)] bg-white/90 text-[var(--admin-text)] shadow-[0_10px_24px_rgba(9,74,141,0.08)] focus-visible:ring-[var(--admin-primarySoft)]",
        className,
      )}
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-full transition",
          "h-8 w-8",
          isDark
            ? "bg-white/10 text-white"
            : "bg-[var(--admin-primarySoft)]/80 text-[var(--admin-primary)]",
        )}
      >
        {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      </span>
      {showLabel && (
        <span className="flex flex-col text-left leading-none">
          <span className="text-[10px] uppercase tracking-[0.3em] text-[var(--admin-mutedText)]">
            {t("common.theme_mode_label")}
          </span>
          <span>{modeLabel}</span>
        </span>
      )}
    </button>
  );
}
