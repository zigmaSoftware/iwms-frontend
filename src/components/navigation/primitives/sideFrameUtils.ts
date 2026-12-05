import { useSidebar } from "@/contexts/SideBarContext";

/** Close the drawer after picking something on a phone. */
export function useCloseDrawer() {
  const { isMobileOpen, toggleMobileSidebar } = useSidebar();
  return () => {
    if (isMobileOpen) toggleMobileSidebar();
  };
}

export const groupLabel =
  "text-[10.5px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500";

export const listItem =
  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-green-300";
export const listItemIdle =
  "font-medium text-gray-600 hover:bg-green-50 hover:text-green-700 dark:text-gray-300 dark:hover:bg-green-400/10 dark:hover:text-green-300";
export const listItemActive =
  "bg-green-50 font-semibold text-green-700 dark:bg-green-400/10 dark:text-green-300";
