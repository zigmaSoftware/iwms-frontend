import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { X, XCircle } from "lucide-react";

import { cn } from "@/lib/utils";
import { findNavRoute } from "@/layouts/admin/navRouteMap";
import { useWorkspaceTabs, type WorkspaceTab } from "./useWorkspaceTabs";

function useTabTitle() {
  const { t } = useTranslation();
  return (tab: WorkspaceTab) => {
    const { pathname } = tab.location;
    const route = findNavRoute(pathname);
    const base = route
      ? t(route.nameKey)
      : pathname.startsWith("/admin")
        ? t("admin.nav.dashboard")
        : t("common.workspace_tabs.untitled");
    if (pathname.endsWith("/new")) return `${base} · ${t("common.workspace_tabs.add")}`;
    if (pathname.endsWith("/edit")) return `${base} · ${t("common.workspace_tabs.edit")}`;
    if (pathname.endsWith("/report")) return `${base} · ${t("common.workspace_tabs.report")}`;
    return base;
  };
}

/** The row of open pages above the page card. */
export function WorkspaceTabBar() {
  const { t } = useTranslation();
  const { tabs, activeKey, activateTab, closeTab, closeOtherTabs } = useWorkspaceTabs();
  const titleOf = useTabTitle();
  const activeRef = useRef<HTMLDivElement | null>(null);

  // Keep the active tab in view when the row scrolls sideways (only the row
  // scrolls; scrollIntoView would also move the page).
  useEffect(() => {
    const tab = activeRef.current;
    const row = tab?.parentElement;
    if (!tab || !row) return;
    const left = tab.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft) {
      row.scrollLeft = left;
    } else if (left + tab.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = left + tab.offsetWidth - row.clientWidth;
    }
  }, [activeKey, tabs.length]);

  if (tabs.length === 0) return null;
  const canClose = tabs.length > 1;

  return (
    <div className="mb-3 flex items-center gap-2">
      <div
        role="tablist"
        aria-label={t("common.workspace_tabs.label")}
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeKey;
          const title = titleOf(tab);
          return (
            <div
              key={tab.key}
              ref={active ? activeRef : undefined}
              className={cn(
                "group flex max-w-[16rem] shrink-0 items-center rounded-lg border text-sm transition-colors",
                active
                  ? "border-green-300 bg-green-50 text-green-800 shadow-sm dark:border-green-400/40 dark:bg-green-400/10 dark:text-green-200"
                  : "border-(--admin-border) bg-(--admin-surface) text-(--admin-mutedText) hover:bg-(--admin-surfaceAlt) hover:text-(--admin-text)",
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={title}
                onClick={() => activateTab(tab.key)}
                onAuxClick={(event) => {
                  // Middle-click closes, as in a browser.
                  if (event.button === 1 && canClose) {
                    event.preventDefault();
                    closeTab(tab.key);
                  }
                }}
                className={cn(
                  "min-w-0 truncate py-1.5 pl-3 text-left",
                  canClose ? "pr-1" : "pr-3",
                  active && "font-semibold",
                )}
              >
                {title}
              </button>
              {canClose && (
                <button
                  type="button"
                  aria-label={`${t("common.workspace_tabs.close")}: ${title}`}
                  title={t("common.workspace_tabs.close")}
                  onClick={() => closeTab(tab.key)}
                  className="mr-1 rounded p-0.5 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {canClose && activeKey && (
        <button
          type="button"
          onClick={() => closeOtherTabs(activeKey)}
          title={t("common.workspace_tabs.close_others")}
          aria-label={t("common.workspace_tabs.close_others")}
          className="mb-1 flex shrink-0 items-center gap-1 rounded-lg border border-(--admin-border) bg-(--admin-surface) px-2 py-1.5 text-xs text-(--admin-mutedText) hover:bg-(--admin-surfaceAlt) hover:text-(--admin-text)"
        >
          <XCircle className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t("common.workspace_tabs.close_others")}</span>
        </button>
      )}
    </div>
  );
}
