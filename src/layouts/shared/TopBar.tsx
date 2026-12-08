import { useEffect, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { useTheme } from "@/contexts/ThemeContext";
import { glassClasses } from "@/layouts/glassStyles";
import { useAccessibilityPrefs } from "@/utils/accessibilityPrefs";
import { topBarIconButton } from "./topBarStyles";

/**
 * Shared top bar for the admin and dashboard views: one flat, full-width
 * bar (56px, `h-14`) with a hairline bottom border, so switching views never
 * reshuffles the frame. Keep `--admin-header-h` in AdminLayout at 56px
 * (sidebars and sticky sub-navs sit below it).
 */
export function TopBar({ children, className }: { children: ReactNode; className?: string }) {
  const [scrolled, setScrolled] = useState(false);
  // Appearance > Top bar: solid card colour or the translucent glass look.
  const glass = useAccessibilityPrefs().topBar === "glass";
  const { theme } = useTheme();
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "app-header sticky top-0 z-60 h-14 w-full border-b backdrop-blur-xl transition-shadow duration-300",
        glass
          ? theme === "dark" ? glassClasses.dark : glassClasses.light
          : "border-(--admin-border) bg-card/90",
        scrolled && "shadow-[0_6px_20px_-12px_rgba(15,23,42,0.25)]",
        className,
      )}
    >
      <div className="flex h-full w-full min-w-0 items-center gap-2 px-2 sm:gap-3 sm:px-3 lg:px-4">
        {children}
      </div>
    </header>
  );
}

/** Thin vertical rule between groups of controls. */
export function TopBarDivider({ className }: { className?: string }) {
  return <span aria-hidden className={cn("h-5 w-px shrink-0 bg-(--admin-border)", className)} />;
}

/** Logo tile + product/company name. */
export function TopBarBrand({
  logo,
  name,
  title,
}: {
  logo: ReactNode;
  name: string;
  title?: string;
}) {
  return (
    <span className="flex min-w-0 select-none items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white ring-1 ring-(--admin-border)">
        {logo}
      </span>
      <span
        className="hidden truncate text-[15px] font-bold tracking-tight text-gray-900 dark:text-white sm:block sm:max-w-[160px] lg:max-w-[220px]"
        title={title ?? name}
      >
        {name}
      </span>
    </span>
  );
}

/**
 * Search field look-alike that opens the menu search (Ctrl/Cmd + K).
 * Collapses to an icon button below `md`.
 */
export function TopBarSearch({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const { t } = useTranslation();
  const label = t("common.search_menus", "Search menus…");
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        aria-keyshortcuts="Control+K"
        className={cn(
          "hidden h-9 w-full max-w-[340px] items-center gap-2 rounded-lg border border-(--admin-border) bg-(--admin-surface) px-3 text-left text-[13px] text-gray-400 transition-colors md:flex",
          "hover:border-gray-300 hover:bg-card dark:hover:border-white/20",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <kbd className="hidden shrink-0 rounded-md border border-(--admin-border) bg-card px-1.5 py-0.5 font-sans text-[10.5px] font-semibold text-gray-500 lg:inline">
          Ctrl K
        </kbd>
      </button>
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        title={label}
        className={cn(topBarIconButton, "md:hidden")}
      >
        <Search className="h-[18px] w-[18px]" aria-hidden />
      </button>
    </>
  );
}
