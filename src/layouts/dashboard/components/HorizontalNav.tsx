import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import {
  useDashboardActiveNav,
  useDashboardMenuItems,
} from "@/layouts/dashboard/dashboardMenu";

export function HorizontalNav() {
  const { t } = useTranslation();
  const isItemActive = useDashboardActiveNav();
  const { items } = useDashboardMenuItems();

  // Flat tabs in the top bar; the active one gets tinted text and an
  // underline along the bar's bottom edge.
  return (
    <nav className="hidden h-full items-stretch gap-1 lg:flex" aria-label="Dashboard">
      {items.map((item) => {
        const isActive = isItemActive(item);

        return (
          <Link
            key={item.url}
            to={item.url}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-2 px-3 text-sm font-medium transition-colors duration-200",
              "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isActive
                ? "font-semibold text-green-700 after:bg-green-600 dark:text-green-300 dark:after:bg-green-400"
                : "text-gray-600 after:bg-transparent hover:text-gray-900 hover:after:bg-gray-200 dark:text-gray-300 dark:hover:text-white dark:hover:after:bg-white/15",
            )}
          >
            <item.icon
              className={cn(
                "h-4 w-4 transition-transform duration-200",
                !isActive && "group-hover:scale-110",
              )}
            />
            <span>{t(item.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
