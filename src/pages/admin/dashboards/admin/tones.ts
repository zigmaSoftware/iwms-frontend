// Tone → class maps for the Admin Dashboard. Same classes the kit's StatCard
// uses, so no colour codes of our own.

export type Tone = "primary" | "success" | "amber" | "red" | "neutral";

export const CHIP: Record<Tone, string> = {
  primary: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  success: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400",
  neutral: "bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300",
};

export const BAR: Record<Tone, string> = {
  primary: "bg-green-600 dark:bg-green-400",
  success: "bg-success-500",
  amber: "bg-amber-400",
  red: "bg-red-500",
  neutral: "bg-gray-300 dark:bg-gray-600",
};

/** Complaint / status names → tone, for status bars. */
export const statusTone = (status: string): Tone => {
  const s = status.toUpperCase();
  if (/RESOLV|CLOSE|COMPLET|APPROV|VERIF|COLLECTED/.test(s)) return "success";
  if (/ESCALAT|REJECT|CANCEL|MISS|NOT_COLL|NOT COLL|OVERDUE/.test(s)) return "red";
  if (/PROGRESS|ASSIGN|SCHEDUL/.test(s)) return "primary";
  if (/SUBMIT|PENDING|REOPEN|OPEN|REPORT|ACKNOWLEDG/.test(s)) return "amber";
  if (/REPLACEMENT_ARRANGED|AVAILABLE/.test(s)) return "success";
  return "neutral";
};
