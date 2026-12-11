import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { findNavRoute } from "../navRouteMap";

/**
 * Slim "back to list" link for Add / Edit pages, e.g. "← Trip Plans / Add".
 *
 * List pages show nothing here: every navigation layout already shows the
 * module and page in its own header or sidebar, and the logo links to the
 * dashboard, so a full breadcrumb would only repeat them.
 */
const AdminBreadcrumb: React.FC = () => {
  const location = useLocation();
  const { t } = useTranslation();

  const back = useMemo(() => {
    const path = location.pathname;
    const action = path.endsWith("/new")
      ? t("common.add")
      : path.endsWith("/edit")
        ? t("common.edit")
        : null;
    if (!action) return null;

    const matched = findNavRoute(path);
    if (!matched) return null;
    return { label: t(matched.nameKey), path: matched.path, action };
  }, [location.pathname, t]);

  if (!back) return null;

  return (
    <nav aria-label="breadcrumb" className="mb-3 flex items-center gap-1.5 text-sm">
      <Link
        to={back.path}
        className="group flex items-center gap-1.5 rounded-lg px-1.5 py-1 font-medium text-green-700 transition-colors hover:bg-green-50 hover:text-green-900 dark:text-green-300 dark:hover:bg-green-400/10 dark:hover:text-green-200"
      >
        <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
        {back.label}
      </Link>
      <span className="text-gray-400">/</span>
      <span aria-current="page" className="font-semibold text-gray-900 dark:text-white">
        {back.action}
      </span>
    </nav>
  );
};

export default AdminBreadcrumb;
