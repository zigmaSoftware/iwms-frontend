// Labels, tones and links shared by the Vehicle Status page, its vehicle
// drawer, the Admin Dashboard's "Today's vehicles" and Vehicle Creation.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "@/api";
import { adminEndpoints } from "@/helpers/admin/endpoints";

import { getEncryptedRoute } from "@/utils/routeCache";
import { humanize } from "../dashboardUtils";
import type { Tone } from "../admin/tones";
import type { CollectionType, VehicleDetailData, VehicleState } from "./types";

export const STATES: VehicleState[] = ["breakdown", "on_trip", "scheduled", "completed", "idle"];

export const STATE_TONE: Record<VehicleState, Tone> = {
  breakdown: "red",
  on_trip: "primary",
  scheduled: "amber",
  completed: "success",
  idle: "neutral",
};

export const COLLECTION_TYPES: CollectionType[] = ["bin_collection", "household_collection", "bulk_waste_collection"];

export function useVehicleLabels() {
  const { t } = useTranslation();
  const stateLabel = useCallback(
    (state: VehicleState) =>
      t(
        `admin.dashboards.vehicle_status.state.${state}`,
        { on_trip: "On trip", breakdown: "Breakdown", scheduled: "Yet to start", completed: "Trips done", idle: "No trip" }[state],
      ),
    [t],
  );
  const ctypeLabel = useCallback(
    (key: string) => t(`admin.dashboards.vehicle_status.ctype.${key}`, humanize(key.replace(/_collection$/, ""))),
    [t],
  );
  return { stateLabel, ctypeLabel };
}

/** The Vehicle Status page with one vehicle's drawer open. */
export const liveStatusLink = (vehicleId: string, projectId?: string | null) =>
  `/admin/vehicle-status?vehicle=${encodeURIComponent(vehicleId)}${projectId ? `&project=${encodeURIComponent(projectId)}` : ""}`;

/** Vehicle Creation's routed edit form. */
export const vehicleEditLink = (vehicleId: string) => {
  const { encTransportMaster, encVehicleCreation } = getEncryptedRoute();
  return `/${encTransportMaster}/${encVehicleCreation}/${encodeURIComponent(vehicleId)}/edit`;
};

/** One vehicle's detail (GET fleet-status/<id>/). Silent: a vehicle outside
 * the viewer's scope just yields `error` (404/403), no toast. */
export function useVehicleDetail(vehicleId: string | null, params: Record<string, string>, reloadKey?: unknown) {
  const paramsJson = JSON.stringify(params);
  const key = vehicleId ? `${vehicleId}|${paramsJson}|${String(reloadKey ?? "")}` : "";
  const [state, setState] = useState<{ key: string; data: VehicleDetailData | null; error: number | null }>({ key: "", data: null, error: null });

  useEffect(() => {
    if (!vehicleId) return;
    let live = true;
    api
      .get<VehicleDetailData>(`/${adminEndpoints.vehicleStatusDashboard}/${encodeURIComponent(vehicleId)}/`, {
        params: JSON.parse(paramsJson),
        silent: true,
      })
      .then(({ data }) => live && setState({ key, data, error: null }))
      .catch((err) => live && setState({ key, data: null, error: err?.response?.status ?? 0 }));
    return () => {
      live = false;
    };
  }, [key, vehicleId, paramsJson]);

  // Keep showing the previous vehicle data while a refresh of the same vehicle loads.
  const sameVehicle = state.data && state.data.vehicle.id === vehicleId;
  return {
    data: sameVehicle ? state.data : null,
    error: state.key === key ? state.error : null,
    loading: state.key !== key,
  };
}
