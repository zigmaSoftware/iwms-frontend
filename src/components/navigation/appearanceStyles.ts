import { cn } from "@/lib/utils";

/** Shared look for Appearance panel rows and segmented buttons. */
export const segmentGroup = "grid gap-1 rounded-xl bg-(--admin-surfaceMuted) p-1";
export const segmentButton = (on: boolean) =>
  cn(
    "rounded-lg px-2 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-green-300",
    on
      ? "bg-(--admin-surfaceAlt) font-semibold text-green-700 shadow-sm ring-1 ring-(--admin-border) dark:text-green-300"
      : "text-(--admin-mutedText) hover:text-(--admin-text)",
  );
