import type { HouseholdPickupEventRecord } from "./types";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";
import { useTranslation } from "react-i18next";

import {
  AddButton,
  ColumnVisibilityMenu,
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  useColumnVisibility,
  type DetailField,
} from "@/components/common/kit";
import { CalendarClock, Home, Scale, Truck } from "lucide-react";
import { Column } from "primereact/column";

import { ActionMenu } from "@/components/ui/ActionMenu";
import {
  createCrudHelpers,
  customerCreationApi,
  propertiesApi,
  staffCreationApi,
  subPropertiesApi,
  vehicleCreationApi,
  zoneApi,
} from "@/helpers/admin";
import { normalizeList } from "@/utils/forms";
import { useFieldVisibility } from "@/hooks/useFieldVisibility";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import {
  exportRecordsToExcel,
  getAdminScreenExcelFilename,
} from "@/utils/exportExcel";
import { Can } from "@/contexts/ScreenPermissionContext";

const householdPickupEventApi = createCrudHelpers<HouseholdPickupEventRecord>(
  "customer-masters/household-pickup-events",
);

const buildLookup = (items: any[], key: string, label: string) =>
  items.reduce<Record<string, string>>((acc, item) => {
    const lookupKey = item?.[key];
    if (lookupKey !== undefined && lookupKey !== null) {
      acc[String(lookupKey)] = String(item?.[label] ?? lookupKey);
    }
    return acc;
  }, {});

const HOUSEHOLD_PICKUP_COLUMN_FIELDS: Record<string, string[]> = {
  customer_id: ["customer_id", "customer"],
  zone_id: ["zone_id", "zone"],
  property_id: ["property_id", "property"],
  sub_property_id: ["sub_property_id", "sub_property"],
  pickup_time: ["pickup_time"],
  weight_kg: ["weight_kg"],
  collector_staff_id: ["collector_staff_id", "collector"],
  vehicle_id: ["vehicle_id", "vehicle"],
  source: ["source"],
};

// Add/Edit open in a slide-over; loaded on first open only.
const HouseholdPickupEventForm = lazy(() => import("./householdPickupEventForm"));

export default function HouseholdPickupEventList() {
  const { t } = useTranslation();
  const { showColumn: showCol } = useFieldVisibility(
    "customer-master",
    "household-pickup-event",
    HOUSEHOLD_PICKUP_COLUMN_FIELDS,
  );
  // Add/Edit drawer: `key` bumps on every open so the form starts fresh; the
  // form stays mounted after closing so its slide-out can play.
  const [formDrawer, setFormDrawer] = useState<{
    open: boolean;
    id: string | null;
    record: HouseholdPickupEventRecord | null;
    key: number;
  }>({ open: false, id: null, record: null, key: 0 });
  const openFormDrawer = (record: HouseholdPickupEventRecord | null) =>
    setFormDrawer((current) => ({
      open: true,
      id: record ? String(record.id) : null,
      record,
      key: current.key + 1,
    }));
  const closeFormDrawer = () => setFormDrawer((current) => ({ ...current, open: false }));
  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const [records, setRecords] = useState<HouseholdPickupEventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [customerLookup, setCustomerLookup] = useState<Record<string, string>>(
    {},
  );
  const [zoneLookup, setZoneLookup] = useState<Record<string, string>>({});
  const [propertyLookup, setPropertyLookup] = useState<Record<string, string>>(
    {},
  );
  const [subPropertyLookup, setSubPropertyLookup] = useState<
    Record<string, string>
  >({});
  const [collectorLookup, setCollectorLookup] = useState<
    Record<string, string>
  >({});
  const [vehicleLookup, setVehicleLookup] = useState<Record<string, string>>(
    {},
  );

  const { filters, globalFilterValue, onGlobalFilterChange } =
    useFilterBarFilters({
      withStatusFilter: false,
    });

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const [
        pickupRes,
        customerRes,
        zoneRes,
        propertyRes,
        subPropertyRes,
        userRes,
        vehicleRes,
      ] = await Promise.all([
        householdPickupEventApi.readAll(),
        customerCreationApi.readAll(),
        zoneApi.readAll(),
        propertiesApi.readAll(),
        subPropertiesApi.readAll(),
        staffCreationApi.readAll(),
        vehicleCreationApi.readAll(),
      ]);

      const staffUsers = normalizeList(userRes).filter(
        (u: any) => String(u?.user_type_name ?? "").toLowerCase() === "staff",
      );

      setRecords(normalizeList(pickupRes));
      setCustomerLookup(
        buildLookup(normalizeList(customerRes), "unique_id", "customer_name"),
      );
      setZoneLookup(buildLookup(normalizeList(zoneRes), "unique_id", "name"));
      setPropertyLookup(
        buildLookup(normalizeList(propertyRes), "unique_id", "property_name"),
      );
      setSubPropertyLookup(
        buildLookup(
          normalizeList(subPropertyRes),
          "unique_id",
          "sub_property_name",
        ),
      );
      setCollectorLookup(buildLookup(staffUsers, "unique_id", "staff_name"));
      setVehicleLookup(
        buildLookup(normalizeList(vehicleRes), "unique_id", "vehicle_no"),
      );
    } catch {
      Swal.fire(t("common.error"), t("common.fetch_failed"), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const formatDate = (value?: string | null) =>
    value ? new Date(value).toLocaleString() : "-";

  const filteredExportRows = (): HouseholdPickupEventRecord[] => {
    const search = globalFilterValue.trim().toLowerCase();
    if (!search) return records;
    return records.filter((record) =>
      [
        customerLookup[record.customer_id] ?? record.customer_id,
        zoneLookup[record.zone_id] ?? record.zone_id,
        propertyLookup[record.property_id] ?? record.property_id,
        subPropertyLookup[record.sub_property_id] ?? record.sub_property_id,
        collectorLookup[record.collector_staff_id] ?? record.collector_staff_id,
        vehicleLookup[record.vehicle_id] ?? record.vehicle_id,
        record.source,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search)),
    );
  };

  const handleDelete = async (id: number) => {
    const reason = await confirmDeleteWithReason();
    if (reason === null) return;

    try {
      await householdPickupEventApi.delete(String(id), withDeleteReason(reason));
      setRecords((current) => current.filter((item) => item.id !== id));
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

  const actionTemplate = (row: HouseholdPickupEventRecord) => (
    <div className="flex justify-center">
      <ActionMenu
        onEdit={() => openFormDrawer(row)}
        onDelete={() => void handleDelete(row.id)}
      />
    </div>
  );

  // Optional columns (Columns menu); hidden ones move into the expand panel.
  const columnState = useColumnVisibility(
    "household-pickup-events",
    useMemo(
      () => [
        { key: "customer", label: t("admin.household_pickup_event.customer"), locked: true },
        { key: "location", label: t("common.location"), defaultVisible: false },
        { key: "property", label: t("admin.household_pickup_event.property") },
        { key: "collector", label: t("admin.household_pickup_event.collector") },
        { key: "weight_kg", label: t("admin.household_pickup_event.weight_kg") },
      ],
      [t],
    ),
  );

  const detailFields: DetailField<HouseholdPickupEventRecord>[] = [
    {
      key: "pickup_time",
      label: t("admin.household_pickup_event.pickup_time"),
      group: t("common.ui_kit.details"),
      value: (row) => formatDate(row.pickup_time),
      hidden: !showCol("pickup_time"),
    },
    {
      key: "source",
      label: t("admin.household_pickup_event.source"),
      group: t("common.ui_kit.details"),
      value: (row) => row.source,
      hidden: !showCol("source"),
    },
    {
      key: "weight_kg",
      label: t("admin.household_pickup_event.weight_kg"),
      group: t("common.ui_kit.details"),
      value: (row) => row.weight_kg,
      hidden: !showCol("weight_kg") || columnState.isVisible("weight_kg"),
    },
    {
      key: "created_at",
      label: t("admin.household_pickup_event.created_at", "Recorded at"),
      group: t("common.ui_kit.details"),
      value: (row) => (row.created_at ? formatDate(row.created_at) : ""),
    },
    {
      key: "zone",
      label: t("admin.household_pickup_event.zone"),
      group: t("common.location"),
      value: (row) => zoneLookup[row.zone_id] ?? row.zone_id,
      hidden: !showCol("zone_id") || columnState.isVisible("location"),
    },
    {
      key: "property",
      label: t("admin.household_pickup_event.property"),
      group: t("common.location"),
      value: (row) => propertyLookup[row.property_id] ?? row.property_id,
      hidden: !showCol("property_id") || columnState.isVisible("property"),
    },
    {
      key: "sub_property",
      label: t("admin.household_pickup_event.sub_property"),
      group: t("common.location"),
      value: (row) => subPropertyLookup[row.sub_property_id] ?? row.sub_property_id,
      hidden: !showCol("sub_property_id") || columnState.isVisible("property"),
    },
    {
      key: "collector",
      label: t("admin.household_pickup_event.collector"),
      group: t("admin.household_pickup_event.section_collection", "Collection crew"),
      value: (row) => collectorLookup[row.collector_staff_id] ?? row.collector_staff_id,
      hidden: !showCol("collector_staff_id") || columnState.isVisible("collector"),
    },
    {
      key: "vehicle",
      label: t("admin.household_pickup_event.vehicle"),
      group: t("admin.household_pickup_event.section_collection", "Collection crew"),
      value: (row) => vehicleLookup[row.vehicle_id] ?? row.vehicle_id,
      hidden: !showCol("vehicle_id") || columnState.isVisible("collector"),
    },
  ];

  const totalWeight = records.reduce(
    (sum, row) => sum + (Number.isFinite(Number(row.weight_kg)) ? Number(row.weight_kg ?? 0) : 0),
    0,
  );
  const todayKey = new Date().toDateString();
  const todayCount = records.filter(
    (row) => row.pickup_time && new Date(row.pickup_time).toDateString() === todayKey,
  ).length;
  const vehicleCount = new Set(records.map((row) => row.vehicle_id).filter(Boolean)).size;

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={t("admin.household_pickup_event.list_title")}
        subtitle={t("admin.household_pickup_event.list_subtitle")}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            <Can action="add">
              <AddButton
                label={t("admin.household_pickup_event.create_button")}
                onClick={() => openFormDrawer(null)}
              />
            </Can>
          </>
        }
      />

      <StatGrid>
        <StatCard
          index={0}
          icon={Home}
          tone="primary"
          label={`${t("common.ui_kit.total")} · ${t("admin.household_pickup_event.list_title")}`}
          value={records.length}
          loading={loading && records.length === 0}
        />
        <StatCard
          index={1}
          icon={CalendarClock}
          tone="secondary"
          label={t("common.ui_kit.today")}
          value={todayCount}
          loading={loading}
        />
        {showCol("weight_kg") && (
          <StatCard
            index={2}
            icon={Scale}
            tone="amber"
            label={t("admin.household_pickup_event.weight_kg")}
            value={totalWeight}
            decimals={totalWeight % 1 === 0 ? 0 : 2}
            loading={loading}
          />
        )}
        {showCol("vehicle_id") && (
          <StatCard
            index={3}
            icon={Truck}
            tone="blue"
            label={t("admin.household_pickup_event.vehicle")}
            value={vehicleCount}
            loading={loading}
          />
        )}
      </StatGrid>

      <ExpandableDataTable<HouseholdPickupEventRecord>
        loadExportRows={async () => filteredExportRows()}
        value={records}
        dataKey="id"
        paginator
        rows={10}
        rowsPerPageOptions={[5, 10, 25, 50]}
        loading={loading}
        filters={filters}
        globalFilterFields={[
          "customer_id",
          "zone_id",
          "property_id",
          "sub_property_id",
          "collector_staff_id",
          "vehicle_id",
          "source",
        ]}
        header={
          <FilterBar
            searchValue={globalFilterValue}
            onSearchChange={onGlobalFilterChange}
            searchPlaceholder={t(
              "admin.household_pickup_event.search_placeholder",
            )}
          />
        }
        stripedRows
        showGridlines
        className="p-datatable-sm"
        emptyMessage={t("admin.household_pickup_event.empty_message")}
        detailFields={detailFields}
        documentsSlot={exportSlot}
        toolbarExtras={<ColumnVisibilityMenu state={columnState} compact />}
        onRefresh={() => fetchRecords()}
      >
        <Column
          header={t("common.s_no")}
          body={(_, { rowIndex }) => rowIndex + 1}
          style={{ width: "4.5rem" }}
        />
        {(showCol("customer_id") ||
          showCol("pickup_time") ||
          showCol("source")) && (
          <Column
            header={t("admin.household_pickup_event.customer")}
            body={(row: HouseholdPickupEventRecord) => (
              <StackCell
                primary={
                  showCol("customer_id") &&
                  (customerLookup[row.customer_id] ?? row.customer_id)
                }
                lines={[
                  showCol("pickup_time") && {
                    icon: "pi-clock",
                    title: t("admin.household_pickup_event.pickup_time"),
                    value: formatDate(row.pickup_time),
                  },
                  showCol("source") && {
                    label: t("admin.household_pickup_event.source"),
                    value: row.source,
                  },
                ]}
              />
            )}
          />
        )}
        {columnState.isVisible("location") && locationColumn<HouseholdPickupEventRecord>({
          header: t("common.location"),
          levels: [
            showCol("zone_id") && {
              label: t("admin.household_pickup_event.zone"),
              value: (row) => zoneLookup[row.zone_id] ?? row.zone_id,
            },
          ],
        })}
        {columnState.isVisible("property") && (showCol("property_id") || showCol("sub_property_id")) && (
          <Column
            header={t("admin.household_pickup_event.property")}
            body={(row: HouseholdPickupEventRecord) => (
              <StackCell
                primary={
                  showCol("property_id") &&
                  (propertyLookup[row.property_id] ?? row.property_id)
                }
                lines={[
                  showCol("sub_property_id") && {
                    label: t("admin.household_pickup_event.sub_property"),
                    value:
                      subPropertyLookup[row.sub_property_id] ??
                      row.sub_property_id,
                  },
                ]}
              />
            )}
          />
        )}
        {columnState.isVisible("collector") && (showCol("collector_staff_id") || showCol("vehicle_id")) && (
          <Column
            header={t("admin.household_pickup_event.collector")}
            body={(row: HouseholdPickupEventRecord) => (
              <StackCell
                primary={
                  showCol("collector_staff_id") &&
                  (collectorLookup[row.collector_staff_id] ??
                    row.collector_staff_id)
                }
                lines={[
                  showCol("vehicle_id") && {
                    icon: "pi-truck",
                    title: t("admin.household_pickup_event.vehicle"),
                    value: vehicleLookup[row.vehicle_id] ?? row.vehicle_id,
                  },
                ]}
              />
            )}
          />
        )}
        {columnState.isVisible("weight_kg") && showCol("weight_kg") && (
          <Column
            field="weight_kg"
            header={t("admin.household_pickup_event.weight_kg")}
            style={{ width: "7rem" }}
          />
        )}
        <Column
          header={t("common.actions")}
          body={actionTemplate}
          style={{ width: "6.5rem", textAlign: "center" }}
        />
      </ExpandableDataTable>

      {formDrawer.key > 0 && (
        <Suspense fallback={null}>
          <HouseholdPickupEventForm
            key={formDrawer.key}
            variant="drawer"
            open={formDrawer.open}
            recordId={formDrawer.id}
            initialRecord={formDrawer.record}
            onCancel={closeFormDrawer}
            onSaved={() => {
              closeFormDrawer();
              void fetchRecords();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
