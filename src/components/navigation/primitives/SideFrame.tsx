import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/contexts/SideBarContext";
import Backdrop from "@/layouts/admin/components/Backdrop";

/** Fixed panel under the header for the sidebar family. Below lg it is a
 *  drawer opened by the header menu button (doc section 9). */
export function SideAside({ className, children }: { className?: string; children: ReactNode }) {
  const { isMobileOpen } = useSidebar();
  return (
    <aside
      className={cn(
        "fixed left-0 top-(--admin-header-h) z-50 flex h-[calc(100vh-var(--admin-header-h))] transition-all duration-300 ease-out",
        "border-r border-(--admin-border) bg-(--admin-surface) shadow-lg shadow-gray-200/50 dark:shadow-black/30",
        isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        className,
      )}
    >
      {children}
    </aside>
  );
}

/** Page area beside the sidebar. */
export function SideMain({
  padClass,
  top,
  children,
}: {
  padClass: string;
  top?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <Backdrop />
      <main className={cn("pt-1 transition-all duration-300 lg:pt-2", padClass)}>
        <div className="min-h-[calc(100vh-4rem)] px-2 py-4 sm:px-3 lg:px-4 lg:py-6">
          <div className="flex w-full min-w-0 flex-col gap-4">
            {top}
            {children}
          </div>
        </div>
      </main>
    </>
  );
}

