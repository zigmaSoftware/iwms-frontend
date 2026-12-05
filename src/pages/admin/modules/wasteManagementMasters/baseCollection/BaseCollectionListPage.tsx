import type {
  BaseCollectionScope,
  CollectionApiResponse,
  CollectionRecord,
  Props,
  SummaryRow,
  ViewLevel,
} from "./types";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { adminApi } from "@/helpers/admin/registry";

import { Column } from "primereact/column";
import { useTranslation } from "react-i18next";
import { FilterBar } from "@/components/common/FilterBar";
import { locationColumn } from "@/components/common/LocationColumn";
import { StackCell } from "@/components/common/TableCells";
import { useCompanyProjectFilter } from "@/components/filters/useCompanyProjectFilter";
import { combineFilters } from "@/components/filters/useOptionFilter";
import { useFilterBarFilters } from "@/hooks/useFilterBarFilters";
import {
  ExpandableDataTable,
  ExportSlot,
  PageHeader,
  StatCard,
  StatGrid,
  type DetailField,
} from "@/components/common/kit";
import { ArrowLeft, CalendarCheck, Eye, ListChecks, MapPin, Scale } from "lucide-react";

import "primereact/resources/themes/lara-light-indigo/theme.css";
import "primereact/resources/primereact.min.css";
import "primeicons/primeicons.css";

/* ================= HELPERS ================= */

const cap = (value?: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : "-";

const today = new Date().toISOString().split("T")[0];

const normalizeText = (value: unknown): string =>
  value === null || value === undefined || value === "" ? "-" : String(value);

const normalizeId = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value).trim();

const getRecordWeight = (
  record: CollectionRecord,
  scope: BaseCollectionScope,
) =>
  Number(
    scope === "panchayat"
      ? record.panchayat_total_weight || 0
      : record.ward_total_weight || 0,
  );

const extractRows = (
  response: CollectionApiResponse | CollectionRecord[],
  scope: BaseCollectionScope,
) => {
  if (Array.isArray(response)) return response;
  return scope === "panchayat"
    ? (response.panchayat_collections ?? [])
    : (response.ward_collections ?? []);
};

/* ================= COMPONENT ================= */

export default function BaseCollectionListPage({ scope }: Props) {
  const { t } = useTranslation();
  const collectionApi =
    scope === "panchayat"
      ? adminApi.panchayatWiseCollections
      : adminApi.wardWiseCollections;
  const location = useLocation();
  const restoredState = location.state as {
    companyUniqueId?: string;
    projectId?: string;
  } | null;
  const companyProject = useCompanyProjectFilter(undefined, {
    initialCompanyId: restoredState?.companyUniqueId,
    initialProjectId: restoredState?.projectId,
  });
  const companyUniqueId = companyProject.companyId;
  const projectId = companyProject.projectId;
  const { companies, isSuperAdmin } = companyProject.selection;

  const [summaryRows, setSummaryRows] = useState<SummaryRow[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<SummaryRow | null>(
    null,
  );
  const [viewLevel, setViewLevel] = useState<ViewLevel>("summary");
  const [loading, setLoading] = useState(true);

  const { filters, globalFilterValue, onGlobalFilterChange } =
    useFilterBarFilters({
      withStatusFilter: false,
    });

  /* ================= FETCH ================= */

  const fetchRows = useCallback(async () => {
    if (isSuperAdmin && companies.length === 0) {
      setSummaryRows([]);
      setLoading(false);
      return;
    }

    if (!companyUniqueId && !isSuperAdmin) {
      setSummaryRows([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const params: Record<string, string> = {};
      if (companyUniqueId) params.company_id = companyUniqueId;
      if (projectId) {
        params.project_id = projectId;
      }

      const res = (await collectionApi.readAll({ params })) as
        | CollectionApiResponse
        | CollectionRecord[];
      const extractedRows = extractRows(res, scope);
      const hasContextFields = extractedRows.some((row) => {
        const rowCompanyId = normalizeId(
          row.company_id || row.company_unique_id,
        );
        const rowProjectId = normalizeId(
          row.project_id || row.project_unique_id,
        );
        return Boolean(rowCompanyId || rowProjectId);
      });
      const rows = hasContextFields
        ? extractedRows.filter((row) => {
            const rowCompanyId = normalizeId(
              row.company_id || row.company_unique_id,
            );
            const rowProjectId = normalizeId(
              row.project_id || row.project_unique_id,
            );
            const companyMatches =
              !companyUniqueId || rowCompanyId === companyUniqueId;
            const projectMatches = !projectId || rowProjectId === projectId;
            return companyMatches && projectMatches;
          })
        : extractedRows;

      const grouped: Record<string, SummaryRow> = {};

      rows.forEach((row) => {
        const id = scope === "panchayat" ? row.panchayat_id : row.ward_id;
        const name = scope === "panchayat" ? row.panchayat_name : row.ward_name;
        const key = id || "unknown";

        if (!grouped[key]) {
          grouped[key] = {
            id: key,
            name: name || "-",
            count: 0,
            total_weight: 0,
            records: [],
            zone_name: scope === "ward" ? (row.zone_name ?? "-") : undefined,
            company_names: [],
            project_names: [],
            collection_dates: [],
          };
        }

        grouped[key].count += 1;
        grouped[key].total_weight += getRecordWeight(row, scope);
        grouped[key].records.push(row);

        if (
          row.company_name &&
          !grouped[key].company_names.includes(row.company_name)
        )
          grouped[key].company_names.push(row.company_name);

        if (
          row.project_name &&
          !grouped[key].project_names.includes(row.project_name)
        )
          grouped[key].project_names.push(row.project_name);

        if (
          row.collection_date &&
          !grouped[key].collection_dates.includes(row.collection_date)
        )
          grouped[key].collection_dates.push(row.collection_date);
      });

      setSummaryRows(
        Object.values(grouped).sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch (error) {
      console.error(error);
      setSummaryRows([]);
    } finally {
      setLoading(false);
    }
  }, [
    collectionApi,
    companies.length,
    companyUniqueId,
    isSuperAdmin,
    projectId,
    scope,
  ]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    setSelectedLocation(null);
    setViewLevel("summary");
    resetFilter();
  }, [companyUniqueId, projectId, scope]);

  /* ================= FILTER ================= */

  function resetFilter() {
    onGlobalFilterChange("");
  }

  const selectedRecords = useMemo(
    () =>
      selectedLocation
        ? [...selectedLocation.records].sort((a, b) =>
            normalizeText(b.collection_date).localeCompare(
              normalizeText(a.collection_date),
            ),
          )
        : [],
    [selectedLocation],
  );

  /* ================= TOTALS ================= */

  const { dailyWeight, overallWeight, totalRecords } = useMemo(() => {
    let daily = 0;
    let overall = 0;
    let records = 0;

    summaryRows.forEach((row) => {
      records += row.count;
      row.records.forEach((r) => {
        const weight = getRecordWeight(r, scope);

        overall += weight;
        if (r.collection_date === today) daily += weight;
      });
    });

    return {
      dailyWeight: daily.toFixed(2),
      overallWeight: overall.toFixed(2),
      totalRecords: records,
    };
  }, [summaryRows, scope]);

  /* ================= EXPORT ================= */

  const getFilteredExportRows = (): Record<string, unknown>[] => {
    const search = globalFilterValue.trim().toLowerCase();
    const matches = (values: Array<unknown>) =>
      !search ||
      values
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));

    if (viewLevel === "records") {
      return selectedRecords
        .filter((row) =>
          matches([
            row[locationField as keyof CollectionRecord],
            row.zone_name,
            row.wastetype_name,
            row.bin_name,
            row.collection_point_name,
            row.collection_date,
            row.trip_id,
            row.company_name,
            row.project_name,
          ]),
        )
        .map((row) => ({
          ...row,
          weight: getRecordWeight(row, scope).toFixed(2),
        }));
    }

    return summaryRows.filter((row) =>
      matches([
        row.name,
        row.zone_name,
        row.company_names.join(", "),
        row.project_names.join(", "),
        row.collection_dates.join(", "),
      ]),
    );
  };

  /* ================= NAVIGATION ================= */

  const drillToRecords = (row: SummaryRow) => {
    setSelectedLocation(row);
    setViewLevel("records");
    resetFilter();
  };

  const goBack = () => {
    setSelectedLocation(null);
    setViewLevel("summary");
    resetFilter();
  };

  /* ================= UI ================= */

  const indexTemplate = (_: unknown, { rowIndex }: { rowIndex: number }) =>
    rowIndex + 1;

  const scopeLabel =
    scope === "panchayat" ? "PLB (Participating Local Bodies)" : "Ward";
  const isWard = scope === "ward";
  const scopeShortLabel = scope === "panchayat" ? "Panchayat" : "Ward";
  const locationField = scope === "panchayat" ? "panchayat_name" : "ward_name";
  const weightField =
    scope === "panchayat" ? "panchayat_total_weight" : "ward_total_weight";

  const filterBar = (
    <FilterBar
      searchValue={globalFilterValue}
      onSearchChange={onGlobalFilterChange}
      searchPlaceholder="Search..."
    />
  );
  const filterPanel = combineFilters(companyProject);

  const viewActionTemplate = (onClick: () => void) => (
    <div className="flex justify-center">
      <button
        type="button"
        title="View records"
        aria-label="View records"
        onClick={onClick}
        className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-card text-gray-600 transition-colors hover:border-green-300 hover:bg-green-50 hover:text-green-700 dark:text-gray-300"
      >
        <Eye className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );

  const [exportSlot, setExportSlot] = useState<HTMLDivElement | null>(null);

  const summaryTitle = `${scopeLabel} Base Collection`;
  const recordsTitle = selectedLocation
    ? `${scopeLabel} Records - ${selectedLocation.name}`
    : `${scopeLabel} Records`;

  const title = viewLevel === "summary" ? summaryTitle : recordsTitle;
  const subtitle =
    viewLevel === "summary"
      ? `Browse ${scopeLabel.toLowerCase()} collection totals and open any row to view all records.`
      : `${selectedLocation?.count ?? 0} records | Total weight ${
          selectedLocation?.total_weight.toFixed(2) ?? "0.00"
        }`;

  const summaryDetailFields: DetailField<SummaryRow>[] = [
    { key: "company", label: "Company", value: (row) => row.company_names.join(", ") },
    { key: "project", label: "Project", value: (row) => row.project_names.join(", ") },
    {
      key: "dates",
      label: "Collection dates",
      full: true,
      value: (row) =>
        row.collection_dates.length ? [...row.collection_dates].sort().reverse().join(", ") : "",
    },
  ];

  const recordDetailFields: DetailField<CollectionRecord>[] = [
    { key: "bin", label: "Bin", value: (row) => normalizeText(row.bin_name) },
    { key: "cp", label: "Collection Point", value: (row) => normalizeText(row.collection_point_name) },
    { key: "company", label: "Company", value: (row) => normalizeText(row.company_name) },
    { key: "project", label: "Project", value: (row) => normalizeText(row.project_name) },
    { key: "lat", label: "Latitude", value: (row) => normalizeText(row.latitude) },
    { key: "long", label: "Longitude", value: (row) => normalizeText(row.longitude) },
  ];

  return (
    <div className="p-3 sm:p-4">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <ExportSlot slotRef={setExportSlot} />
            {viewLevel === "records" && (
              <button
                type="button"
                onClick={goBack}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-[13px] font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/5"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Back
              </button>
            )}
          </>
        }
      />

      {viewLevel === "records" && selectedLocation && (
        <div className="mb-4 flex items-center gap-1 text-[13px] text-gray-500">
          <button type="button" className="hover:text-green-700 hover:underline" onClick={goBack}>
            {scopeLabel} Base Collection
          </button>
          <i className="pi pi-chevron-right text-xs" />
          <span className="font-semibold text-gray-800 dark:text-gray-100">
            {selectedLocation.name}
          </span>
        </div>
      )}

      <StatGrid>
        <StatCard index={0} icon={CalendarCheck} tone="blue" label="Today's weight" value={Number(dailyWeight)} decimals={2} loading={loading && summaryRows.length === 0} trend="Collected today" />
        <StatCard index={1} icon={Scale} tone="primary" label="Overall weight" value={Number(overallWeight)} decimals={2} loading={loading && summaryRows.length === 0} trend="All loaded records" />
        <StatCard index={2} icon={ListChecks} tone="secondary" label="Records" value={totalRecords} loading={loading && summaryRows.length === 0} trend="Collection entries" />
        <StatCard index={3} icon={MapPin} tone="amber" label={scope === "panchayat" ? "PLBs" : "Wards"} value={summaryRows.length} loading={loading && summaryRows.length === 0} trend="With collections" />
      </StatGrid>

      {viewLevel === "summary" && (
        <ExpandableDataTable<SummaryRow>
          header={filterBar}
          filterPanel={filterPanel}
          loadExportRows={async () => getFilteredExportRows()}
          documentsSlot={exportSlot}
          onRefresh={fetchRows}
          detailFields={summaryDetailFields}
          value={summaryRows}
          dataKey="id"
          paginator
          rows={10}
          rowsPerPageOptions={[5, 10, 25, 50]}
          loading={loading}
          filters={filters}
          globalFilterFields={
            isWard
              ? [
                  "name",
                  "zone_name",
                  "company_names",
                  "project_names",
                  "collection_dates",
                ]
              : ["name", "company_names", "project_names", "collection_dates"]
          }
          emptyMessage={`No ${scopeLabel.toLowerCase()} collection records found.`}
          stripedRows
          showGridlines
          className="p-datatable-sm"
        >
          <Column header="S.No" body={indexTemplate} style={{ width: "4.5rem" }} />
          {locationColumn<SummaryRow>({
            header: "Location",
            levels: [
              isWard && { label: "Zone", value: (row) => cap(row.zone_name) },
              { label: scopeShortLabel, value: (row) => row.name },
            ],
          })}
          <Column field="count" header="Records" sortable style={{ width: "14%" }} />
          <Column
            field="total_weight"
            header="Total Weight"
            sortable
            body={(row: SummaryRow) => <span className="font-semibold">{row.total_weight.toFixed(2)}</span>}
            style={{ width: "16%" }}
          />
          <Column
            header="Actions"
            style={{ textAlign: "center", width: "6.5rem" }}
            body={(row: SummaryRow) => viewActionTemplate(() => drillToRecords(row))}
          />
        </ExpandableDataTable>
      )}

      {viewLevel === "records" && (
        <ExpandableDataTable<CollectionRecord>
          header={filterBar}
          filterPanel={filterPanel}
          documentsSlot={exportSlot}
          onRefresh={fetchRows}
          detailFields={recordDetailFields}
          value={selectedRecords}
          dataKey="unique_id"
          paginator
          rows={10}
          rowsPerPageOptions={[5, 10, 25, 50]}
          loading={loading}
          filters={filters}
          globalFilterFields={[
            locationField,
            "zone_name",
            "wastetype_name",
            "bin_name",
            "collection_point_name",
            "collection_date",
            "trip_id",
            "company_name",
            "project_name",
          ]}
          emptyMessage={`No records found for this ${scopeLabel.toLowerCase()}.`}
          stripedRows
          showGridlines
          className="p-datatable-sm"
        >
          <Column header="S.No" body={indexTemplate} style={{ width: "4.5rem" }} />
          {locationColumn<CollectionRecord>({
            header: "Location",
            levels: [
              isWard && { label: "Zone", value: (row) => cap(row.zone_name) },
              {
                label: scopeShortLabel,
                value: (row) => normalizeText(row[locationField]),
              },
            ],
          })}
          <Column
            field="collection_date"
            header="Date"
            sortable
            style={{ width: "18%" }}
            body={(row: CollectionRecord) => (
              <StackCell
                primary={normalizeText(row.collection_date)}
                lines={[{ label: "Trip", value: normalizeText(row.trip_id) }]}
              />
            )}
          />
          <Column
            field="wastetype_name"
            header="Waste Type"
            sortable
            style={{ width: "16%" }}
            body={(row: CollectionRecord) => normalizeText(row.wastetype_name)}
          />
          <Column
            field={weightField}
            header="Weight"
            sortable
            style={{ width: "12%" }}
            body={(row: CollectionRecord) => (
              <span className="font-semibold">{getRecordWeight(row, scope).toFixed(2)}</span>
            )}
          />
        </ExpandableDataTable>
      )}
    </div>
  );
}
