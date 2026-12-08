import AppSidebar from "@/layouts/admin/components/AppSidebar";
import { useSidebar } from "@/contexts/SideBarContext";
import { SideMain } from "../primitives/SideFrame";
import SubPills from "../primitives/SubPills";
import { ModuleIcon } from "../navIcons";
import type { NavShellProps } from "../types";

/** 1. classic-bar: the existing grouped sidebar + one row of submodule tabs
 *  with "+N more" (never wraps, so it takes one line). */
export default function ClassicBar({ model, settings, children }: NavShellProps) {
  const { isExpanded, isMobileOpen } = useSidebar();
  const pad = isExpanded || isMobileOpen ? "lg:pl-64" : "lg:pl-[72px]";
  const { current } = model;

  return (
    <>
      <AppSidebar />
      <SideMain
        padClass={pad}
        top={
          current && (
            <div className="sticky top-(--admin-header-h) z-30 -my-1 flex min-w-0 items-center gap-3 rounded-2xl bg-(--admin-surface)/90 py-1 backdrop-blur">
              <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-gray-100 bg-white py-1.5 pl-1.5 pr-4 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.12)] dark:border-white/10 dark:bg-(--admin-surfaceAlt) dark:shadow-none">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-green-50 text-green-700 dark:bg-green-400/10 dark:text-green-300">
                  <ModuleIcon module={current} size={18} style={settings.navIconStyle} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase leading-tight tracking-wider text-gray-400 dark:text-gray-500">
                    {current.groupTitle}
                  </p>
                  <p className="max-w-[180px] truncate text-sm font-bold leading-tight text-gray-900 dark:text-white">
                    {current.label}
                  </p>
                </div>
              </div>
              <SubPills model={model} settings={settings} className="flex-1" />
            </div>
          )
        }
      >
        {children}
      </SideMain>
    </>
  );
}
