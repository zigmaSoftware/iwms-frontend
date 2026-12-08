import type { Company } from "./types";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  AddButton,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  type DetailField,
} from "@/components/common/kit";
import { Building2, CheckCircle2, CircleSlash } from "lucide-react";
import { Column } from "primereact/column";
import { FilterMatchMode } from "primereact/api";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { Switch } from "@/components/ui/switch";

import { companyApi } from "@/helpers/admin";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { getLatestServerListMetadata } from "@/helpers/admin/serverListMode";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const CompanyForm = lazy(() => import("./companyForm"));

export default function CompanyList() {
  const { t } = useTranslation();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);
  const { canEdit } = useScreenAccess();

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters({
    initialFilters: {
      name: { value: null, matchMode: FilterMatchMode.STARTS_WITH },
    },
  });

  // Add/Edit drawer: `key` bumps on every open so the form starts fresh; the
  // form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openFormDrawer = (id: string | null) =>
    setFormDrawer((current) => ({ open: true, id, key: current.key + 1 }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);
  // Rows of the page the table is showing. On a server-paginated route the
  // table fetches pages itself; transformServerRows reports each one here so
  // the "on this page" stats follow it.
  const [pageRows, setPageRows] = useState<Company[] | null>(null);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await companyApi.readAll();
      setCompanies(data);
      setPageRows(null);
    } catch {
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const getFilteredExportRows = (): Company[] => {
    const search = globalFilterValue.trim().toLowerCase();
    return companies.filter((company) => {
      if (statusValue !== "all") {
        const wantActive = statusValue === "active";
        if (Boolean(company.is_active) !== wantActive) return false;
      }
      if (!search) return true;
      return String(company.name ?? "")
        .toLowerCase()
        .includes(search);
    });
  };

  const statusBodyTemplate = (row: Company) => {
    const updateStatus = async (checked: boolean) => {
      try {
        await companyApi.update(row.unique_id, {
          name: row.name,
          is_active: checked,
        });

        Swal.fire({
          icon: "success",
          title: t("common.updated_success"),
          timer: 1500,
          showConfirmButton: false,
        });
        fetchCompanies();
      } catch {
        Swal.fire(t("common.error"), t("common.update_status_failed"), "error");
      }
    };

    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit}
        onCheckedChange={updateStatus}
      />
    );
  };

  const handleDelete = async (id: string) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await companyApi.delete(id, withDeleteReason(reason));
      setCompanies((current) => current.filter((item) => item.unique_id !== id));
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: t("common.delete_failed"),
        text: String(error ?? t("common.request_failed")),
      });
    }
  };

  const actionBodyTemplate = (row: Company) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row.unique_id)}
        onDelete={() => void handleDelete(row.unique_id)}
      />
    </div>
  );

  const indexTemplate = (_row: Company, options: { rowIndex: number }) =>
    options.rowIndex + 1;

  const detailFields: DetailField<Company>[] = [
    {
      key: "description",
      label: t("common.description"),
      value: (row) => row.description,
      full: true,
    },
  ];

  const statRows = pageRows ?? companies;
  const activeOnPage = statRows.filter((row) => row.is_active).length;
  const totalCompanies =
    getLatestServerListMetadata(companyApi)?.count ?? companies.length;
  const statsLoading = loading && companies.length === 0;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.company")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.company") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.company") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          index={0}
          icon={Building2}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.company")}`}
          value={totalCompanies}
          loading={statsLoading}
          trend={t("common.ui_kit.across_all_pages")}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={statRows.length - activeOnPage}
          loading={statsLoading}
          trend={t("common.ui_kit.on_this_page")}
          trendTone={statRows.length - activeOnPage > 0 ? "amber" : "neutral"}
        />
      </StatGrid>

      <ExpandableDataTable<Company>
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t("common.search_placeholder", {
              item: t("admin.nav.company"),
            })}
          />
        }
        filterPanel={combineFilters(statusFilter)}
        loadExportRows={async () => getFilteredExportRows()}
        value={companies}
        dataKey="unique_id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        filters={filters}
        onFilter={onFilter}
        globalFilterFields={["name"]}
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("common.no_items_found", { item: t("admin.nav.company") })}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        transformServerRows={(rows) => {
          setPageRows(rows as Company[]);
          return rows;
        }}
      >
        <Column
          header={t("common.s_no")}
          body={indexTemplate}
          style={{ width: "4.5rem" }}
        />

        <Column
          field="name"
          header={t("common.item_name", { item: t("admin.nav.company") })}
          body={(row: Company) => <span className="font-semibold">{row.name}</span>}
          sortable
        />

        <Column
          header={t("common.status")}
          body={statusBodyTemplate}
          style={{ width: "7.5rem" }}
        />

        <Column
          header={t("common.actions")}
          body={actionBodyTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <CompanyForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void fetchCompanies();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
