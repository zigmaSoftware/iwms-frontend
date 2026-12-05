import { useMemo, useState, type CSSProperties } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import Overlay from "./Overlay";
import { arrowFocus } from "./arrowFocus";
import { nodeActive, nodeBase, nodeIdle } from "./styles";
import { ModuleIcon } from "../navIcons";
import type { NavGroup, NavModule, NavSettings } from "../types";

/**
 * Bubble launcher (layouts 7, 11, 12): centred card up to 720 px, search on
 * top, 58 px bubbles with a label underneath, grouped. Typing filters and
 * hides empty groups; Enter opens the first match. The current module is
 * filled.
 */
export default function Launcher({
  open,
  onClose,
  groups,
  current,
  settings,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  groups: NavGroup[];
  current?: NavModule;
  settings: NavSettings;
  onSelect: (m: NavModule) => void;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        modules: g.modules.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.subs.some((s) => s.label.toLowerCase().includes(q)),
        ),
      }))
      .filter((g) => g.modules.length > 0);
  }, [groups, query]);

  const pick = (m: NavModule) => {
    onSelect(m);
    setQuery("");
    onClose();
  };

  let n = 0;
  return (
    <Overlay
      open={open}
      onClose={() => {
        setQuery("");
        onClose();
      }}
      label="Open a module"
      className="flex items-start justify-center overflow-y-auto p-2 pt-[8vh] sm:p-6 sm:pt-[10vh]"
    >
      <div
        className="w-full max-w-[720px] rounded-[20px] border border-(--admin-border) bg-(--admin-surfaceAlt) p-4 shadow-2xl sm:p-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center gap-2">
          <label className="flex h-11 flex-1 items-center gap-2 rounded-xl border border-(--admin-border) bg-(--admin-surface) px-3 focus-within:ring-2 focus-within:ring-green-300">
            <Search className="h-4 w-4 shrink-0 text-gray-400" />
            <input
              data-autofocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtered[0]?.modules[0]) pick(filtered[0].modules[0]);
              }}
              placeholder="Search modules and pages…"
              aria-label="Search modules"
              className="h-full w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
            />
          </label>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-gray-500 hover:bg-green-50 hover:text-green-700 dark:hover:bg-green-400/10 dark:hover:text-green-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1" onKeyDown={(e) => arrowFocus(e)}>
          {filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No module matches “{query}”.</p>
          )}
          {filtered.map((g) => (
            <section key={g.key}>
              <h3 className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                {g.title}
              </h3>
              <div className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(96px,1fr))]">
                {g.modules.map((m) => {
                  const active = m === current;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-node
                      aria-label={m.label}
                      aria-current={active ? "true" : undefined}
                      onClick={() => pick(m)}
                      className="nav-rise group flex flex-col items-center gap-1.5 rounded-xl p-1 outline-none focus-visible:ring-2 focus-visible:ring-green-300"
                      style={{ "--i": n++ } as CSSProperties}
                    >
                      <span
                        className={cn(
                          nodeBase,
                          "h-[58px] w-[58px] group-hover:-translate-y-0.5",
                          active ? nodeActive : nodeIdle,
                        )}
                      >
                        <ModuleIcon module={m} size={24} style={settings.navIconStyle} />
                      </span>
                      <span
                        className={cn(
                          "line-clamp-2 text-center text-xs leading-tight",
                          active ? "font-semibold text-green-700 dark:text-green-300" : "text-gray-600 dark:text-gray-300",
                        )}
                      >
                        {m.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </Overlay>
  );
}
