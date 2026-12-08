import { useEffect, useMemo, useState } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatusBadge,
  type DetailField,
} from "@/components/common/kit";
import { Column } from "primereact/column";
import { Button } from "primereact/button";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { appModuleApi } from "@/helpers/admin";
import { useScreenAccess } from "@/contexts/screenPermission";
import { FilterBar } from "@/components/common/FilterBar";

/** One row of the mobile app module master. */
type AppModuleRow = {
  unique_id: string;
  module_key: string;
  surface_key: string;
  label: string;
  route: string;
  order_no: number;
  description: string | null;
  is_active: boolean;
  screen_count: number;
};

const toRows = (value: unknown): AppModuleRow[] => {
  if (Array.isArray(value)) return value as AppModuleRow[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: AppModuleRow[] }).results;
  }
  return [];
};

/**
 * App Modules — one row per app in the mobile build.
 *
 * Rows cannot be added or deleted here: a module only means anything if the
 * app has screens and a route for it, so the set changes with an app release.
 * The label, ordering and active flag are maintained inline.
 */
export default function AppModuleList() {
  const { t } = useTranslation();
  const { canEdit } = useScreenAccess();
  const [rows, setRows] = useState<AppModuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  // Small, unpaged list: search filters the loaded rows in the browser.
  const visibleRows = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      [row.module_key, row.surface_key, row.label, row.route, row.description ?? ""]
        .some((value) => value.toLowerCase().includes(term)),
    );
  }, [rows, searchText]);
  const [drafts, setDrafts] = useState<
    Record<string, { label: string; order_no: number }>
  >({});

  const load = () => {
    setLoading(true);
    appModuleApi
      .readAll()
      .then((res: unknown) => {
        const list = toRows(res);
        setRows(list);
        setDrafts(
          Object.fromEntries(
            list.map((row) => [
              row.unique_id,
              { label: row.label, order_no: row.order_no },
            ]),
          ),
        );
      })
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const save = async (row: AppModuleRow) => {
    const draft = drafts[row.unique_id];
    if (!draft) return;
    setSavingId(row.unique_id);
    try {
      await appModuleApi.update(row.unique_id, {
        label: draft.label.trim() || row.label,
        order_no: Number(draft.order_no) || 0,
      });
      Swal.fire(t("common.success"), `${draft.label} saved.`, "success");
      load();
    } catch {
      Swal.fire(t("common.error"), "Could not save the module.", "error");
    } finally {
      setSavingId(null);
    }
  };

  const toggleActive = async (row: AppModuleRow) => {
    setSavingId(row.unique_id);
    try {
      await appModuleApi.update(row.unique_id, { is_active: !row.is_active });
      Swal.fire({ icon: "success", title: t("common.updated_success"), timer: 1500, showConfirmButton: false });
      load();
    } catch {
      Swal.fire(t("common.error"), "Could not change the module.", "error");
    } finally {
      setSavingId(null);
    }
  };

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const detailFields: DetailField<AppModuleRow>[] = [
    { key: "surface", label: t("admin.app_modules.surface", "Surface"), group: t("common.ui_kit.details"), value: (row) => row.surface_key },
    { key: "route", label: t("admin.app_modules.opens", "Opens"), group: t("common.ui_kit.details"), value: (row) => row.route },
    { key: "description", label: t("common.description"), group: t("common.ui_kit.details"), value: (row) => row.description, full: true },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.app_modules.title", "App Modules")}
        subtitle={t(
          "admin.app_modules.subtitle",
          "One row per app in the mobile build. Grant a module under Mobile App Access in Staff (or Customer) Access Configuration; what people can do inside it comes from the ordinary screen permissions.",
        )}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />
      <p className="mb-4 rounded-lg border-l-2 border-blue-500 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:bg-blue-950/40 dark:text-blue-200">
        {t(
          "admin.app_modules.no_add_note",
          "Modules cannot be added or deleted here. Each one is backed by screens and a route that ship inside the app, so a module invented here would appear in every dropdown and lead nowhere. Deactivate one instead to stop new people being granted it.",
        )}
      </p>

      <ExpandableDataTable<AppModuleRow>
        value={visibleRows}
        header={
          <FilterBar
            searchValue={searchText}
            onSearchChange={setSearchText}
            searchPlaceholder={t("common.search_placeholder", { item: t("admin.nav.app_modules") })}
          />
        }
        loading={loading}
        dataKey="unique_id"
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("common.no_records")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        onRefresh={load}
      >
        <Column
          field="module_key"
          header={t("admin.app_modules.key", "Key")}
          style={{ width: "12rem" }}
          body={(row: AppModuleRow) => (
            <div className="min-w-0 leading-tight">
              <code className="break-all text-xs font-semibold text-gray-800 dark:text-gray-100">{row.module_key}</code>
              <div className="truncate text-xs text-gray-500" title={row.route}>{row.route}</div>
            </div>
          )}
        />
        <Column
          header={t("admin.app_modules.label", "Label")}
          body={(row: AppModuleRow) => (
            <input
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-shadow focus:border-green-500 focus:ring-4 focus:ring-green-100 disabled:opacity-60 dark:focus:ring-green-500/20"
              disabled={!canEdit}
              aria-label={t("admin.app_modules.label", "Label")}
              value={drafts[row.unique_id]?.label ?? row.label}
              onChange={(event) =>
                setDrafts((current) => ({
                  ...current,
                  [row.unique_id]: {
                    ...(current[row.unique_id] ?? { order_no: row.order_no }),
                    label: event.target.value,
                  },
                }))
              }
            />
          )}
        />
        <Column
          header={t("common.order")}
          style={{ width: "6.5rem" }}
          body={(row: AppModuleRow) => (
            <input
              type="number"
              className="h-9 w-20 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-shadow focus:border-green-500 focus:ring-4 focus:ring-green-100 disabled:opacity-60 dark:focus:ring-green-500/20"
              disabled={!canEdit}
              aria-label={t("common.order")}
              value={drafts[row.unique_id]?.order_no ?? row.order_no}
              onChange={(event) =>
                setDrafts((current) => ({
                  ...current,
                  [row.unique_id]: {
                    ...(current[row.unique_id] ?? { label: row.label }),
                    order_no: Number(event.target.value),
                  },
                }))
              }
            />
          )}
        />
        <Column
          header={t("admin.app_modules.screens", "Screens")}
          style={{ width: "6rem" }}
          body={(row: AppModuleRow) => `${row.screen_count}`}
        />
        <Column
          header={t("common.status")}
          style={{ width: "8rem" }}
          body={(row: AppModuleRow) => (
            <button
              type="button"
              onClick={() => toggleActive(row)}
              disabled={!canEdit || savingId === row.unique_id}
              title={t("admin.app_modules.toggle_active", "Click to activate / deactivate")}
              className="rounded-full disabled:cursor-not-allowed disabled:opacity-70"
            >
              <StatusBadge tone={row.is_active ? "success" : "neutral"}>
                {row.is_active ? t("common.active") : t("common.inactive")}
              </StatusBadge>
            </button>
          )}
        />
        <Column
          header={t("common.actions")}
          style={{ width: "6.5rem", textAlign: "center" }}
          body={(row: AppModuleRow) =>
            canEdit ? (
              <Button
                label={t("common.save")}
                size="small"
                loading={savingId === row.unique_id}
                onClick={() => save(row)}
              />
            ) : null
          }
        />
      </ExpandableDataTable>
    </div>
  );
}
