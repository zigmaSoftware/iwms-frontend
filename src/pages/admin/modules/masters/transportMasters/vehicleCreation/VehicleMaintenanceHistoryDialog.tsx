import { useEffect, useState } from "react";
import { Dialog } from "primereact/dialog";
import { FileText } from "lucide-react";
import { vehicleCreationApi } from "@/helpers/admin";
import { apiErrorMessage } from "@/utils/apiErrorMessage";
import type { VehicleCreationRecord } from "./types";

type HistoryItem = { item_id: string | null; item_name: string; item_code: string; unit: string };

type VehicleMaintenanceHistory = {
  vehicle_id: string;
  vehicle_no: string;
  spare_summary: {
    issue_count: number;
    issued_quantity: number;
    return_count: number;
    returned_quantity: number;
    last_issue_date: string | null;
  };
  service_summary: {
    service_count: number;
    total_cost: string;
    last_service_date: string | null;
    by_type: { item_type: string; label: string; count: number }[];
  };
  items: (HistoryItem & { issued: number; returned: number; issue_count: number; return_count: number; in_vehicle: number })[];
  spare_transactions: (HistoryItem & { unique_id: string; date: string; transaction_type: "ISSUE" | "RETURN"; quantity: number; remarks: string })[];
  services: (HistoryItem & { unique_id: string; date: string; item_type: string; item_type_label: string; service_cost: string; remarks: string; document: string | null })[];
};

type Tab = "items" | "transactions" | "services";

const formatDate = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
};

const formatMoney = (value: string | number) =>
  Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const withUnit = (value: number, unit: string) => `${value}${unit ? ` ${unit}` : ""}`;

/** Spare parts issued/returned and services done for one vehicle. */
export default function VehicleMaintenanceHistoryDialog({
  vehicle,
  onClose,
}: {
  vehicle: VehicleCreationRecord;
  onClose: () => void;
}) {
  const [data, setData] = useState<VehicleMaintenanceHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("items");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    vehicleCreationApi
      .read(`${vehicle.unique_id}/maintenance-history/`)
      .then((response: any) => { if (!cancelled) setData(response as VehicleMaintenanceHistory); })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, "Unable to load the vehicle's history.")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [vehicle.unique_id]);

  const tabs: [Tab, string, number][] = data
    ? [
        ["items", "Parts by item", data.items.length],
        ["transactions", "Issues & returns", data.spare_transactions.length],
        ["services", "Services", data.services.length],
      ]
    : [];

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <div>
          <p className="text-lg font-semibold text-gray-800">Spare &amp; Service History</p>
          <p className="mt-0.5 text-xs font-normal text-gray-500">{vehicle.vehicle_no}</p>
        </div>
      }
      style={{ width: "min(1040px, 94vw)" }}
      modal
      draggable={false}
      resizable={false}
    >
      <div className="space-y-4 pt-2">
        {loading && (
          <div className="space-y-3" aria-busy="true" aria-label="Loading history">
            {[0, 1, 2].map((key) => <div key={key} className="h-12 animate-pulse rounded-md bg-gray-100" />)}
          </div>
        )}

        {!loading && error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {!loading && !error && data && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile
                label="Spare parts issued"
                value={`${data.spare_summary.issue_count} times`}
                hint={`${data.spare_summary.issued_quantity} qty · last ${formatDate(data.spare_summary.last_issue_date)}`}
              />
              <Tile
                label="Spare parts returned"
                value={`${data.spare_summary.return_count} times`}
                hint={`${data.spare_summary.returned_quantity} qty`}
              />
              <Tile
                label="Services done"
                value={String(data.service_summary.service_count)}
                hint={`last ${formatDate(data.service_summary.last_service_date)}`}
              />
              <Tile label="Total service cost" value={formatMoney(data.service_summary.total_cost)} />
            </div>

            {data.service_summary.service_count > 0 && (
              <div className="flex flex-wrap gap-2">
                {data.service_summary.by_type.filter((t) => t.count > 0).map((t) => (
                  <span key={t.item_type} className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700">
                    {t.label}: <span className="font-semibold">{t.count}</span>
                  </span>
                ))}
              </div>
            )}

            <div role="tablist" className="flex gap-1 border-b border-gray-200">
              {tabs.map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
                    tab === key ? "border-green-600 text-green-700" : "border-transparent text-gray-500 hover:text-gray-700"
                  }`}
                >
                  {label} <span className="text-xs text-gray-400">({count})</span>
                </button>
              ))}
            </div>

            <div className="max-h-[50vh] overflow-auto rounded-md border border-gray-200">
              {tab === "items" && (
                <HistoryTable
                  empty="No spare parts have been issued to this vehicle."
                  headers={["Item", "Times issued", "Issued", "Returned", "Still in vehicle"]}
                  rows={data.items.map((r) => [
                    <ItemCell key="i" {...r} />,
                    r.issue_count,
                    withUnit(r.issued, r.unit),
                    withUnit(r.returned, r.unit),
                    <span key="n" className="font-semibold">{withUnit(r.in_vehicle, r.unit)}</span>,
                  ])}
                />
              )}
              {tab === "transactions" && (
                <HistoryTable
                  empty="No issue or return records."
                  headers={["Date", "Type", "Item", "Quantity", "Remarks"]}
                  rows={data.spare_transactions.map((r) => [
                    formatDate(r.date),
                    <span
                      key="t"
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        r.transaction_type === "RETURN" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {r.transaction_type === "RETURN" ? "Return" : "Issue"}
                    </span>,
                    <ItemCell key="i" {...r} />,
                    withUnit(r.quantity, r.unit),
                    r.remarks || "-",
                  ])}
                />
              )}
              {tab === "services" && (
                <HistoryTable
                  empty="No service records."
                  headers={["Date", "Service type", "Item", "Cost", "Remarks", "Document"]}
                  rows={data.services.map((r) => [
                    formatDate(r.date),
                    r.item_type_label,
                    r.item_id ? <ItemCell key="i" {...r} /> : "-",
                    formatMoney(r.service_cost),
                    r.remarks || "-",
                    r.document ? (
                      <a key="d" href={r.document} target="_blank" rel="noopener noreferrer" title="View document" className="inline-flex text-blue-600 hover:text-blue-800">
                        <FileText className="h-4 w-4" />
                      </a>
                    ) : "-",
                  ])}
                />
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-xl font-semibold text-gray-800">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function ItemCell({ item_name, item_code }: { item_name: string; item_code: string }) {
  return (
    <div>
      <p className="font-medium text-gray-800">{item_name || "-"}</p>
      {item_code && <p className="text-xs text-gray-500">{item_code}</p>}
    </div>
  );
}

function HistoryTable({ headers, rows, empty }: { headers: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-gray-500">{empty}</p>;
  }
  return (
    <table className="min-w-full divide-y divide-gray-200 text-sm">
      <thead className="sticky top-0 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
        <tr>{headers.map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-gray-100 bg-white">
        {rows.map((cells, index) => (
          <tr key={index} className="align-top">
            {cells.map((cell, i) => <td key={i} className="px-3 py-2.5 text-gray-700">{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
