/* Shared class lists, built only from the app's existing theme classes
   (green-* is the app's brand scale, --admin-* the surface tokens). */

export const nodeBase =
  "flex items-center justify-center rounded-full border shadow-sm outline-none transition-[background-color,border-color,color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-green-300";

export const nodeIdle =
  "border-(--admin-border) bg-(--admin-surfaceAlt) text-gray-600 hover:border-green-300 hover:text-green-700 dark:text-gray-300 dark:hover:border-green-400/50 dark:hover:text-green-300";

/** Idle node with a brand-coloured border (inner orbit ring). */
export const nodeIdleBrand =
  "border-green-400 bg-(--admin-surfaceAlt) text-gray-600 hover:border-green-600 hover:text-green-700 dark:border-green-400/60 dark:text-gray-300 dark:hover:text-green-300";

export const nodeActive =
  "border-green-600 bg-linear-to-br from-green-500 to-green-600 text-white shadow-md dark:border-green-400";

export const surfaceCard =
  "rounded-2xl border border-(--admin-border) bg-(--admin-surfaceAlt) shadow-(--admin-cardShadow)";

export const mutedText = "text-gray-500 dark:text-gray-400";
