import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Page frame for the switcher families (5 to 12): no sidebar, a sticky
 *  compact bar (circles + pills) above the page card. */
export default function SwitcherShell({
  bar,
  children,
  extra,
  contentClassName,
  barClassName,
}: {
  bar: ReactNode;
  children: ReactNode;
  /** Floating controls (edge circle, live dial). */
  extra?: ReactNode;
  contentClassName?: string;
  barClassName?: string;
}) {
  return (
    <main className="px-2 pb-4 pt-1 sm:px-3 lg:px-4 lg:pt-2">
      <div
        className={cn(
          "sticky top-(--admin-header-h) z-30 -mx-1 mb-3 rounded-2xl bg-(--admin-surface)/90 px-1 py-1.5 backdrop-blur",
          barClassName,
        )}
      >
        {bar}
      </div>
      <div className={cn("min-h-[calc(100vh-10rem)]", contentClassName)}>{children}</div>
      {extra}
    </main>
  );
}
