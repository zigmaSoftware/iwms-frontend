import type { StaffUserTypeRow } from "./types";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import { Column } from "primereact/column";
import {
  AddButton,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid, ExpandableDataTable
} from "@/components/common/kit";
import { CheckCircle2, CircleSlash, HardHat, IdCard } from "lucide-react";
import { useTranslation } from "react-i18next";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

import { ActionMenu } from "@/components/ui/ActionMenu";
import { Switch } from "@/components/ui/switch";
import { contractorUserTypeApi, staffUserTypeApi } from "@/helpers/admin";
import { FilterBar } from "@/components/common/FilterBar";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { filterRowsForExport } from "@/utils/adminListExport";

import type { StaffUserType } from "../../screenManagement/shared/admin.types";
import { Can } from "@/contexts/ScreenPermissionContext";
import { useScreenAccess } from "@/contexts/screenPermission";

// Add/Edit open in a slide-over; loaded on first open only.
const StaffUserTypeForm = lazy(() => import("./staffUserTypeForm"));

const STAFF_USER_TYPE_SEARCH_FIELDS = ["name", "usertype_name", "category"];


const toRecordList = (value: unknown): StaffUserType[] => {
  if (Array.isArray(value)) return value as StaffUserType[];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.results)) return record.results as StaffUserType[];
    if (Array.isArray(record.data)) return record.data as StaffUserType[];
  }
  return [];
};

const extractErrorMessage = (error: unknown, fallback: string) => {
  const data = (error as { response?: { data?: unknown } }).response?.data;

  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.join(", ");
  if (data && typeof data === "object") {
    return Object.entries(data as Record<string, unknown>)
      .map(([key, value]) =>
        `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`
      )
      .join("\n");
  }

  return fallback;
};


export default function StaffUserTypeList() {
  const { t } = useTranslation();
  const [staffUserTypes, setStaffUserTypes] = useState<StaffUserType[]>([]);
  const [contractorUserTypes, setContractorUserTypes] = useState<StaffUserType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdatingStaff, setIsUpdatingStaff] = useState(false);
  const [isUpdatingContractor, setIsUpdatingContractor] = useState(false);
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const {
    filters,
    onFilter,
    globalFilterValue,
    onGlobalFilterChange,
    statusValue,
    statusFilter,
  } = useFilterBarFilters();

  const { canEdit } = useScreenAccess();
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

  const loadRecords = async () => {
    setIsLoading(true);
    try {
      const [staffRes, contractorRes] = await Promise.all([
        staffUserTypeApi.readAll(),
        contractorUserTypeApi.readAll(),
      ]);
      setStaffUserTypes(toRecordList(staffRes));
      setContractorUserTypes(toRecordList(contractorRes));
    } catch {
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const records = useMemo(() => {
    const isGeneratedUserTypeId = (value: unknown) =>
      typeof value === "string" && value.startsWith("UTYPE-");

    const normalize = (list: StaffUserType[], category: "Staff" | "Contractor") =>
      (list ?? []).map((item) => ({
        ...item,
        usertype_id: isGeneratedUserTypeId(item.usertype_id)
          ? item.usertype_id
          : item.usertype?.unique_id ?? null,
        usertype_name:
          item.usertype_name ??
          item.usertype?.name ??
          (!isGeneratedUserTypeId(item.usertype_id) ? item.usertype_id : null) ??
          category,
        category,
      }));

    return [
      ...normalize(staffUserTypes, "Staff"),
      ...normalize(contractorUserTypes, "Contractor"),
    ];
  }, [staffUserTypes, contractorUserTypes, t]);

  /* -----------------------------------------------------------
     STATUS SWITCH
  ----------------------------------------------------------- */
  const updateStatus = async (row: any, checked: boolean) => {
    const id = String(row.unique_id);
    setPendingStatusId(id);

    try {
      if (row.category === "Contractor") {
        setIsUpdatingContractor(true);
        await contractorUserTypeApi.update(row.unique_id, { is_active: checked });
      } else {
        setIsUpdatingStaff(true);
        await staffUserTypeApi.update(row.unique_id, { is_active: checked });
      }
      await loadRecords();
      Swal.fire({
        icon: "success",
        title: t("common.updated_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error: any) {
      console.error("Update Status Error:", error?.response?.data || error);
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.update_status_failed")),
        "error"
      );
    } finally {
      setIsUpdatingContractor(false);
      setIsUpdatingStaff(false);
      setPendingStatusId(null);
    }
  };

  const statusTemplate = (row: any) => {
    const id = String(row.unique_id);
    const isPending =
      (row.category === "Contractor"
        ? isUpdatingContractor
        : isUpdatingStaff) && pendingStatusId === id;
    return (
      <Switch
        checked={row.is_active}
        disabled={!canEdit || isPending}
        onCheckedChange={(checked) => void updateStatus(row, checked)}
      />
    );
  };

  /* -----------------------------------------------------------
     DELETE
  ----------------------------------------------------------- */
  const handleDelete = async (row: any) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      if (row.category === "Contractor") {
        await contractorUserTypeApi.delete(row.unique_id, withDeleteReason(reason));
      } else {
        await staffUserTypeApi.delete(row.unique_id, withDeleteReason(reason));
      }
      await loadRecords();
      Swal.fire({
        icon: "success",
        title: t("common.deleted_success"),
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        t("common.error"),
        extractErrorMessage(error, t("common.delete_failed")),
        "error",
      );
    }
  };

  /* -----------------------------------------------------------
     ACTION BUTTONS
  ----------------------------------------------------------- */
  const actionTemplate = (row: StaffUserTypeRow) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(String(row.unique_id))}
        onDelete={() => void handleDelete(row)}
      />
    </div>
  );

  /* -----------------------------------------------------------
     INDEX COLUMN
  ----------------------------------------------------------- */
  const indexTemplate = (_: StaffUserType, { rowIndex }: any) =>
    rowIndex + 1;

  const header = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder={t("common.search_placeholder")}
    />
  );

  const exportRows = useMemo(
    () =>
      filterRowsForExport(
        records,
        STAFF_USER_TYPE_SEARCH_FIELDS,
        globalFilterValue,
        statusValue,
      ),
    [records, globalFilterValue, statusValue],
  );

  const activeCount = records.filter((row) => row.is_active).length;
  const contractorCount = records.filter((row) => row.category === "Contractor").length;

  /* -----------------------------------------------------------
     RENDER
  ----------------------------------------------------------- */
  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.nav.staff_user_type")}
        subtitle={t("common.manage_item_records", { item: t("admin.nav.staff_user_type") })}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("common.add_item", { item: t("admin.nav.staff_user_type") })}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={IdCard}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.nav.staff_user_type")}`}
          value={records.length}
          loading={isLoading && records.length === 0}
        />
        <StatCard
          index={1}
          icon={CheckCircle2}
          tone="secondary"
          label={t("common.ui_kit.active")}
          value={activeCount}
          loading={isLoading && records.length === 0}
        />
        <StatCard
          index={2}
          icon={CircleSlash}
          tone="amber"
          label={t("common.ui_kit.inactive")}
          value={records.length - activeCount}
          loading={isLoading && records.length === 0}
          trendTone={records.length - activeCount > 0 ? "amber" : "neutral"}
        />
        <StatCard
          index={3}
          icon={HardHat}
          tone="blue"
          label={t("admin.staff_user_type.contractor_roles", "Contractor roles")}
          value={contractorCount}
          loading={isLoading && records.length === 0}
        />
      </StatGrid>

      {/* Five short columns and nothing else per row, so no expand panel:
          plain table with the modern toolbar. */}
      <ExpandableDataTable
        fitWidth
        paginatorTemplate="CurrentPageReport RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink"
        filterPanel={combineFilters(statusFilter)}
        value={records}
        dataKey="unique_id"
        exportRows={exportRows}
        paginator
        rows={10}
        loading={isLoading && records.length === 0}
        filters={filters}
        onFilter={onFilter}
        rowsPerPageOptions={[5, 10, 25, 50]}
        globalFilterFields={STAFF_USER_TYPE_SEARCH_FIELDS}
        header={header}
        stripedRows
        showGridlines
        emptyMessage={t("common.no_items_found", {
          item: t("admin.nav.staff_user_type"),
        })}
        className="p-datatable-sm"
        documentsSlot={exportSlot}
        onRefresh={() => loadRecords()}
      >
        <Column header={t("common.s_no")} body={indexTemplate} style={{ width: "4.5rem" }} />
        <Column
          field="usertype_name"
          header={t("admin.nav.user_type")}
          sortable
        />
        <Column
          field="name"
          header={t("admin.nav.staff_user_type")}
          sortable
          body={(row: any) => <span className="font-semibold">{row.name}</span>}
        />
        <Column
          header={t("common.status")}
          body={statusTemplate}
          style={{ width: "7.5rem" }}
        />
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <StaffUserTypeForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void loadRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
