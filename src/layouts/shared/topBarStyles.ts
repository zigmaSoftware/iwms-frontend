import { cn } from "@/lib/utils";

/** One look for every icon control in the bar (32px square, same hover). */
export const topBarIconButton = cn(
  "relative grid h-8 w-8 shrink-0 place-items-center rounded-lg text-gray-500 transition-colors",
  "hover:bg-gray-100 hover:text-gray-900 active:scale-95",
  "dark:text-gray-400 dark:hover:bg-white/[0.07] dark:hover:text-white",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
);
