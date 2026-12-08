import { forwardRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  /** Count badge (number of choices behind the circle). */
  count?: number;
  /** "module": brand ring; "sub": grey ring. */
  variant?: "module" | "sub";
  /** Small corner badge, e.g. the current submodule's icon (nested orbit). */
  badge?: ReactNode;
  expanded?: boolean;
};

/** The 46px circle that opens a switcher (doc section 8, layouts 5 to 12). */
const HeaderCircle = forwardRef<HTMLButtonElement, Props>(
  ({ icon, label, onClick, count, variant = "module", badge, expanded }, ref) => (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      className={cn(
        "relative flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full border-2 outline-none transition-[transform,box-shadow] duration-200 hover:scale-105 focus-visible:ring-2 focus-visible:ring-green-300 active:scale-95",
        variant === "module"
          ? "border-green-500 bg-green-50 text-green-700 shadow-[0_6px_16px_-6px_rgba(91,78,224,0.45)] dark:border-green-400 dark:bg-green-400/10 dark:text-green-300"
          : "border-(--admin-border) bg-(--admin-surfaceAlt) text-gray-600 dark:text-gray-300",
      )}
    >
      {icon}
      {count !== undefined && count > 0 && (
        <span
          className={cn(
            "absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold",
            variant === "module"
              ? "bg-green-600 text-white dark:bg-green-400 dark:text-green-950"
              : "bg-gray-500 text-white",
          )}
        >
          {count}
        </span>
      )}
      {badge && (
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-(--admin-border) bg-(--admin-surfaceAlt) text-green-700 shadow-sm dark:text-green-300">
          {badge}
        </span>
      )}
    </button>
  ),
);
HeaderCircle.displayName = "HeaderCircle";
export default HeaderCircle;

/** Small caption above a name ("Module", "Submodule"). */
export function CircleCaption({ caption, name, large }: { caption: string; name?: string; large?: boolean }) {
  return (
    <div className="min-w-0 leading-tight">
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">{caption}</p>
      <p
        className={cn(
          "truncate font-bold text-gray-900 dark:text-white",
          large ? "text-base sm:text-lg" : "text-sm",
        )}
      >
        {name ?? "—"}
      </p>
    </div>
  );
}
