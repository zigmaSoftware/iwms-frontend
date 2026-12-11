import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SideMain } from "../primitives/SideFrame";
import { ModuleIcon, SubIcon } from "../navIcons";
import { groupSubs } from "./groupSubs";
import type { NavModel, NavModule, NavSettings, NavShellProps, NavSub } from "../types";

/** Subs with no named group show as plain links; named groups get a menu. */
const PLAIN_GROUP = "General";

/** Which ends of a horizontal scroller still have hidden items. */
function useOverflow(ref: RefObject<HTMLDivElement | null>) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () =>
      setEdges({
        left: el.scrollLeft > 2,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
      });
    // ResizeObserver also fires once right away, which sets the first state.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [ref]);
  return edges;
}

function ScrollArrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      onClick={onClick}
      className={cn(
        "absolute top-1/2 z-10 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full border border-(--admin-border) bg-(--admin-surfaceAlt) text-gray-500 shadow-sm transition-colors hover:text-green-700 dark:text-gray-300 dark:hover:text-green-300",
        side === "left" ? "left-1" : "right-1",
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/** A row that scrolls sideways, with ‹ › buttons when items are hidden. */
function ScrollRow({ children, className, label }: { children: React.ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { left, right } = useOverflow(ref);
  const by = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.6, behavior: "smooth" });
  return (
    <div className="relative">
      {left && <ScrollArrow side="left" onClick={() => by(-1)} />}
      <div ref={ref} role="menubar" aria-label={label} className={cn("nav-scroll-x flex items-center overflow-x-auto", className)}>
        {children}
      </div>
      {right && <ScrollArrow side="right" onClick={() => by(1)} />}
    </div>
  );
}

function ModuleButton({ module, active, settings, onSelect }: { module: NavModule; active: boolean; settings: NavSettings; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-current={active ? "true" : undefined}
      onClick={onSelect}
      className={cn(
        "relative flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm outline-none transition-colors duration-200 focus-visible:bg-green-50 dark:focus-visible:bg-green-400/10",
        active
          ? "font-semibold text-green-700 dark:text-green-300"
          : "font-medium text-gray-600 hover:text-green-700 dark:text-gray-300 dark:hover:text-green-300",
      )}
    >
      <ModuleIcon module={module} size={16} style={settings.navIconStyle} />
      {module.label}
      {active && <span aria-hidden className="nav-swap absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-green-600 dark:bg-green-400" />}
    </button>
  );
}

const pageLink = (active: boolean) =>
  cn(
    "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-green-300",
    active
      ? "bg-green-50 font-semibold text-green-700 dark:bg-green-400/10 dark:text-green-300"
      : "font-medium text-gray-600 hover:bg-(--admin-surfaceMuted) hover:text-green-700 dark:text-gray-300 dark:hover:text-green-300",
  );

/** Named page group (e.g. "Planning") as a drop-down menu. */
function GroupMenu({ model, module, name, subs, settings }: { model: NavModel; module: NavModule; name: string; subs: NavSub[]; settings: NavSettings }) {
  const [open, setOpen] = useState(false);
  const hasCurrent = subs.includes(model.currentSub as NavSub);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="menuitem" aria-haspopup="menu" className={pageLink(hasCurrent)}>
          {name}
          {hasCurrent && model.currentSub && (
            <span className="hidden font-normal text-(--admin-mutedText) md:inline">· {model.currentSub.label}</span>
          )}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-60 rounded-xl p-1.5">
        <div role="menu" aria-label={name}>
          {subs.map((s) => {
            const active = s === model.currentSub;
            return (
              <button
                key={s.id}
                type="button"
                role="menuitem"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setOpen(false);
                  model.go(module, s);
                }}
                className={cn(pageLink(active), "w-full justify-start gap-2.5 px-2.5")}
              >
                <SubIcon sub={s} size={16} style={settings.navIconStyle} />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Top menu bar (sidebar family, no sidebar): modules in one row under the
 *  header, the open module's pages in a second row. Grouped pages (e.g.
 *  Daily Operations' Planning / Tracking) open from drop-down menus. */
export default function TopBarMenu({ model, settings, children }: NavShellProps) {
  const { groups, current } = model;
  const moduleRow = useRef<HTMLDivElement>(null);

  // Keep the open module visible in the row.
  useEffect(() => {
    moduleRow.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const pageGroups = current ? groupSubs(current.subs) : [];

  return (
    <>
      <nav
        aria-label="Main menu"
        className="sticky top-14 z-40 border-b border-(--admin-border) bg-card/90 backdrop-blur-xl"
      >
        <div ref={moduleRow} className="px-1 sm:px-2 lg:px-3">
          <ScrollRow label="Modules">
            {groups.map((g, gi) => (
              <Fragment key={g.key}>
                {gi > 0 && <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-(--admin-border)" />}
                {g.modules.map((m) => (
                  <ModuleButton key={m.id} module={m} active={m === current} settings={settings} onSelect={() => model.go(m)} />
                ))}
              </Fragment>
            ))}
          </ScrollRow>
        </div>

        {current && pageGroups.length > 0 && (
          <div key={current.id} className="nav-rise border-t border-(--admin-border) px-2 py-1.5 sm:px-3 lg:px-4">
            <ScrollRow label={`${current.label} pages`} className="gap-1">
              {pageGroups.map((g) =>
                g.name === PLAIN_GROUP || pageGroups.length === 1 ? (
                  g.subs.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="menuitem"
                      aria-current={s === model.currentSub ? "page" : undefined}
                      onClick={() => model.go(current, s)}
                      className={pageLink(s === model.currentSub)}
                    >
                      {s.label}
                    </button>
                  ))
                ) : (
                  <GroupMenu key={g.name} model={model} module={current} name={g.name} subs={g.subs} settings={settings} />
                ),
              )}
            </ScrollRow>
          </div>
        )}
      </nav>

      <SideMain padClass="">{children}</SideMain>
    </>
  );
}
