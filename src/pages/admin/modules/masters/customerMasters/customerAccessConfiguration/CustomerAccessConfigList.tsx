import { useEffect, useMemo, useState } from "react";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import { FormSelect } from "@/components/common/FormSelect";
import { FilterSection } from "@/components/common/ListToolbar";
import { FilterBar } from "@/components/common/FilterBar";
import {
  ExpandableDataTable,
  ExportSlot,
  FormDrawer,
  FormSection,
  PageHeader,
  StatCard,
  StatGrid,
  StatusBadge,
  ValidatedField,
  type DetailField,
} from "@/components/common/kit";
import { Button } from "@/components/ui/button";
import { Check, CircleSlash, ShieldCheck, Smartphone, Users } from "lucide-react";
import { Column } from "primereact/column";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { customerAccessConfigurationApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { useDraftFilter } from "@/components/filters/useDraftFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useScreenAccess } from "@/contexts/screenPermission";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";

type CustomerOption = {
  unique_id: string;
  customer_name: string;
  contact_no: string | null;
  username: string | null;
  app_module: string | null;
  has_access_configuration: boolean;
};

type AvailableScreens = {
  app_modules: { uniqueId: string; surfaceKey: string; label: string }[];
  screens: { userScreenId: string; userScreenName: string; label: string }[];
};

type ConfigRecord = {
  unique_id: string;
  customer_id: string;
  app_module_ids?: string[];
  app_screen_ids?: string[];
};

const toList = <T,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { results?: unknown }).results)
  ) {
    return (value as { results: T[] }).results;
  }
  return [];
};

/**
 * Customer Access Configuration.
 *
 * Customers are not staff, so they have no Staff Access Configuration to hang
 * grants off — and no web screens to inherit, because every citizen API route
 * is self-scoped to the signed-in customer. So this is the one place where app
 * screens are ticked directly: the module tick decides whether they can sign
 * in, the screen ticks decide what they see.
 */
export default function CustomerAccessConfigList() {
  const { t } = useTranslation();
  const { canAdd, canEdit } = useScreenAccess();
  const selection = useCompanyProjectSelection({
    isEdit: false,
    defaultToAll: true,
  });
  const { companies, isSuperAdmin } = selection;

  // Company only (no project here). A super admin picks it in the Filters
  // panel; everyone else is pinned to their own company, as before.
  const companyFilter = useDraftFilter({
    empty: { company: "" },
    chips: {
      company: {
        label: "Company",
        format: (id) =>
          companies.find((company) => company.value === id)?.label ?? id,
      },
    },
  });
  const companyUniqueId = isSuperAdmin
    ? companyFilter.applied.company
    : selection.companyUniqueId;

  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [available, setAvailable] = useState<AvailableScreens | null>(null);
  const [configs, setConfigs] = useState<Record<string, ConfigRecord>>({});
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftModules, setDraftModules] = useState<string[]>([]);
  const [draftScreens, setDraftScreens] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // The drawer stays mounted after closing so its slide-out can play.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  // Client-side search over the loaded customers (no status column here).
  const { filters, onFilter, globalFilterValue, onGlobalFilterChange } =
    useFilterBarFilters({ withStatusFilter: false });

  useEffect(() => {
    customerAccessConfigurationApi
      .action("available-screens")
      .then((res: unknown) => setAvailable(res as AvailableScreens))
      .catch(() => setAvailable(null));
  }, []);

  const load = useMemo(
    () => () => {
      if (!companyUniqueId) {
        setCustomers([]);
        return;
      }
      setLoading(true);
      Promise.all([
        customerAccessConfigurationApi.action("customer-options", undefined, {
          params: { company_id: companyUniqueId },
        }),
        customerAccessConfigurationApi.readAll(),
      ])
        .then(([options, existing]) => {
          setCustomers(toList<CustomerOption>(options));
          setConfigs(
            Object.fromEntries(
              toList<ConfigRecord>(existing).map((row) => [
                row.customer_id,
                row,
              ]),
            ),
          );
        })
        .catch(() => setCustomers([]))
        .finally(() => setLoading(false));
    },
    [companyUniqueId],
  );

  useEffect(load, [load]);

  const startEdit = (row: CustomerOption) => {
    const existing = configs[row.unique_id];
    setEditing(row.unique_id);
    setDrawerOpen(true);
    setDraftModules(
      existing?.app_module_ids ??
        available?.app_modules.map((m) => m.uniqueId) ??
        [],
    );
    setDraftScreens(
      existing?.app_screen_ids ??
        available?.screens.map((s) => s.userScreenId) ??
        [],
    );
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const existing = configs[editing];
      const payload = {
        customer_unique_id: editing,
        app_module_ids: draftModules,
        app_screen_ids: draftScreens,
      };
      if (existing) {
        await customerAccessConfigurationApi.update(editing, payload);
      } else {
        await customerAccessConfigurationApi.create(payload);
      }
      Swal.fire(t("common.success"), "App access saved.", "success");
      setDrawerOpen(false);
      load();
    } catch {
      Swal.fire(t("common.error"), "Could not save app access.", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggle = (
    list: string[],
    setter: (next: string[]) => void,
    id: string,
  ) =>
    setter(
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );

  const closeDrawer = () => setDrawerOpen(false);

  const moduleLabels = (row: CustomerOption) => {
    const ids = configs[row.unique_id]?.app_module_ids ?? [];
    return available?.app_modules
      .filter((module) => ids.includes(module.uniqueId))
      .map((module) => module.label)
      .join(", ");
  };
  const screenLabels = (row: CustomerOption) => {
    const ids = configs[row.unique_id]?.app_screen_ids ?? [];
    return available?.screens
      .filter((screen) => ids.includes(screen.userScreenId))
      .map((screen) => screen.label)
      .join(", ");
  };

  const detailFields: DetailField<CustomerOption>[] = [
    { key: "username", label: "Username", value: (row) => row.username },
    { key: "app_module", label: "App module", value: (row) => row.app_module },
    { key: "apps", label: "Apps they may sign into", value: moduleLabels, full: true },
    { key: "screens", label: "Screens they can see", value: screenLabels, full: true },
  ];

  const configuredCount = customers.filter((row) => row.has_access_configuration).length;
  const editingCustomer = customers.find((c) => c.unique_id === editing);

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title="Customer Access Configuration"
        subtitle={t(
          "admin.customer_access_config.subtitle",
          "Which app a customer may sign into, and which screens they see once inside.",
        )}
        actions={<ExportSlot slotRef={setExportSlot} />}
      />
      <p className="-mt-2 mb-4 text-xs text-gray-500 dark:text-gray-400">
        Customers have no web screens — every citizen request is scoped
        to the signed-in customer already — so these ticks are the whole of
        their app access.
      </p>

      <StatGrid>
        <StatCard
          index={0}
          icon={Users}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.customer_access_config.customers", "Customers")}`}
          value={customers.length}
          loading={loading && customers.length === 0}
        />
        <StatCard
          index={1}
          icon={ShieldCheck}
          tone="secondary"
          label={t("admin.customer_access_config.configured", "Configured")}
          value={configuredCount}
          loading={loading}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("admin.customer_access_config.no_app_access", "No app access")}
          value={customers.length - configuredCount}
          loading={loading}
          trendTone={customers.length - configuredCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={Smartphone}
          tone="blue"
          label={t("admin.customer_access_config.app_screens", "App screens")}
          value={available?.screens.length ?? 0}
          loading={!available && loading}
        />
      </StatGrid>

      {/* Always rendered: the Company picker lives in its Filters panel. */}
      <ExpandableDataTable<CustomerOption>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.customer_access_config.customers", "Customers"),
            })}
          />
        }
        value={customers}
        loading={loading}
        dataKey="unique_id"
        stripedRows
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={["customer_name", "contact_no", "username", "app_module"]}
        exportSheetName="CustomerAccessConfiguration"
        documentsSlot={exportSlot}
        onRefresh={() => load()}
        detailFields={detailFields}
        className="p-datatable-sm"
        filterPanel={combineFilters({
          ...companyFilter,
          field: (
            <FilterSection label="Company">
              <FormSelect
                label="Company"
                value={
                  isSuperAdmin
                    ? companyFilter.draft.company
                    : selection.companyUniqueId
                }
                onChange={(value) => companyFilter.setField("company", value)}
                options={companies}
                placeholder={t("common.all_companies") || "All Companies"}
                disabled={!isSuperAdmin || companies.length === 0}
              />
            </FilterSection>
          ),
        })}
        emptyMessage={
          companyUniqueId
            ? undefined
            : "Select a company to list its customers."
        }
      >
        <Column
          field="customer_name"
          header="Customer"
          body={(row: CustomerOption) => (
            <span className="font-semibold">{row.customer_name}</span>
          )}
        />
        <Column
          field="contact_no"
          header="Contact"
          style={{ width: "11rem" }}
        />
        <Column
          header="App access"
          style={{ width: "10rem" }}
          body={(row: CustomerOption) =>
            row.has_access_configuration ? (
              <StatusBadge tone="success">Configured</StatusBadge>
            ) : (
              <StatusBadge tone="warning">No app access</StatusBadge>
            )
          }
        />
        <Column
          header={t("common.actions")}
          style={{ width: "8.5rem", textAlign: "center" }}
          body={(row: CustomerOption) =>
            // Saving creates the configuration when there is none yet and
            // updates it otherwise, so it needs the matching grant.
            (configs[row.unique_id] ? canEdit : canAdd) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => startEdit(row)}
              >
                Configure
              </Button>
            ) : null
          }
        />
      </ExpandableDataTable>

      {editing && available && (
        <FormDrawer
          open={drawerOpen}
          onOpenChange={(next) => {
            if (!next) closeDrawer();
          }}
          title="App access"
          description={editingCustomer?.customer_name}
          width="md"
          footer={
            <>
              <Button type="button" variant="outline" onClick={closeDrawer} className="rounded-lg">
                Cancel
              </Button>
              <Button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg">
                {saving ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
                ) : (
                  <Check className="h-4 w-4" aria-hidden />
                )}
                Save
              </Button>
            </>
          }
        >
          <div className="space-y-3 sm:space-y-4">
            <FormSection
              index={1}
              title="Apps they may sign into"
              description="Without one, their mobile sign-in is refused."
              columns={1}
            >
              <ValidatedField>
                <div className="flex flex-wrap gap-2">
                  {available.app_modules.map((module) => (
                    <label
                      key={module.uniqueId}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={draftModules.includes(module.uniqueId)}
                        onChange={() =>
                          toggle(draftModules, setDraftModules, module.uniqueId)
                        }
                      />
                      {module.label}
                    </label>
                  ))}
                </div>
              </ValidatedField>
            </FormSection>

            <FormSection
              index={2}
              title="Screens they can see"
              description={t(
                "admin.customer_access_config.screens_desc",
                "App screens shown once they are signed in.",
              )}
              columns={1}
            >
              <ValidatedField>
                <div className="flex flex-wrap gap-2">
                  {available.screens.map((screen) => (
                    <label
                      key={screen.userScreenId}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={draftScreens.includes(screen.userScreenId)}
                        onChange={() =>
                          toggle(
                            draftScreens,
                            setDraftScreens,
                            screen.userScreenId,
                          )
                        }
                      />
                      {screen.label}
                    </label>
                  ))}
                </div>
              </ValidatedField>
            </FormSection>
          </div>
        </FormDrawer>
      )}
    </div>
  );
}
