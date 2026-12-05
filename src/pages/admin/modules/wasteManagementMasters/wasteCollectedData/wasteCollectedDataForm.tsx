import type { Customer } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import ComponentCard from "@/components/common/ComponentCard";
import Select from "@/components/form/Select";
import { Input } from "@/components/ui/input";

import { customerCreationApi, wasteCollectionApi, dailyTripAssignmentApi, dailyTripHouseholdCollectionApi } from "@/helpers/admin";
import { getEncryptedRoute } from "@/utils/routeCache";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import type { WasteCollectionStatus } from "./types";
import { normalizeList } from "@/utils/forms";
import { wasteCollectedDataSchema } from "@/schemas/wasteManagementMasters/wasteCollectedData/wasteCollectedData.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSelect } from "@/components/common/FormSelect";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import type { DetectedCoordinates } from "@/utils/geolocation";


type WasteTypeOption = { unique_id: string; waste_type_name: string };

// A5: WasteCollection.STATUS_CHOICES (mirrors DailyTripHouseholdCollection).
const STATUS_OPTIONS: { value: WasteCollectionStatus; label: string }[] = [
  { value: "Pending", label: "Pending" },
  { value: "Collected", label: "Collected" },
  { value: "Not Available", label: "Not Available" },
  { value: "Collect Later", label: "Collect Later" },
];

const extractError = (error: any): string | null => {
  const data = error?.response?.data;
  if (!data) return null;
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data === "object") {
    const first = Object.values(data)[0];
    if (Array.isArray(first)) return String(first[0]);
    if (typeof first === "string") return first;
  }
  return null;
};

const entityIdOf = (value: any): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    return String(value.unique_id ?? value.id ?? value.value ?? "");
  }
  return String(value);
};

const customerIdOf = (source: any): string =>
  entityIdOf(source?.customer_id ?? source?.customer?.unique_id ?? source?.customer?.id ?? source?.customer ?? "");

const customerNameOf = (source: any, fallback = ""): string =>
  String(
    source?.customer?.customer_name ??
    source?.customer_name ??
    source?.customer?.name ??
    fallback,
  );

const isCollectedStatus = (source: any): boolean =>
  String(source?.status ?? "").toLowerCase() === "collected";

const isHouseholdCollectionTrip = (assignment: any): boolean => {
  const collectionType = String(assignment?.collection_type ?? assignment?.trip_plan?.collection_type ?? "").toLowerCase();
  if (collectionType === "household_collection" || collectionType === "bulk_collection") return true;
  const types = assignment?.collection_types;
  if (types?.has_household) return true;
  if (assignment?.trip_plan?.has_household) return true;
  if (Array.isArray(assignment?.household_collection_points) && assignment.household_collection_points.length > 0) {
    return true;
  }
  return false;
};

// Map a waste type name to the fixed model field key
const wasteTypeToField = (name: string): "wet_waste" | "dry_waste" | "mixed_waste" | "sanitary_waste" | null => {
  const n = name.toLowerCase();
  if (n.includes("wet")) return "wet_waste";
  if (n.includes("dry")) return "dry_waste";
  if (n.includes("sanitary")) return "sanitary_waste";
  if (n.includes("mix")) return "mixed_waste";
  return null;
};

export type WasteCollectedFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (stays mounted for the close animation). */
  open?: boolean;
  /** Drawer only: the record to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function WasteCollectedForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: WasteCollectedFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  // Memoised: a fresh object each render would re-run the selection effects.
  const routeState = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );
  const isEdit = Boolean(id);
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const {
    companyUniqueId, projectId, projects, companies,
    isSuperAdmin, loggedInCompanyUniqueId,
    setProjectId, onCompanyChange, applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const { encScheduleOperations, encWasteCollectedData } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encScheduleOperations, encWasteCollectedData);

  /* ── form fields ── */
  const [customerId, setCustomerId] = useState("");
  const [tripAssignmentId, setTripAssignmentId] = useState("");
  // Per-waste-type amounts keyed by field name — stored as strings so the input can be cleared mid-edit
  const [wasteAmounts, setWasteAmounts] = useState<Record<string, string>>({
    wet_waste: "", dry_waste: "", mixed_waste: "", sanitary_waste: "",
  });
  // A5: status vocabulary + user-editable collection_date + writable ward_id.
  const [status, setStatus] = useState<WasteCollectionStatus>("Pending");
  const [collectionDate, setCollectionDate] = useState("");
  const [wardId, setWardId] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  // One photo per waste type (keyed by wet_waste / dry_waste / ...), like the mobile app.
  const [wasteImageFiles, setWasteImageFiles] = useState<Record<string, File | null>>({});
  const [existingWasteImageUrls, setExistingWasteImageUrls] = useState<Record<string, string>>({});
  const wasteImagePreviewUrls = useMemo(() => {
    const urls: Record<string, string> = {};
    Object.entries(wasteImageFiles).forEach(([field, file]) => {
      if (file) urls[field] = URL.createObjectURL(file);
    });
    return urls;
  }, [wasteImageFiles]);
  useEffect(
    () => () => { Object.values(wasteImagePreviewUrls).forEach((url) => URL.revokeObjectURL(url)); },
    [wasteImagePreviewUrls],
  );

  /* ── dropdown / derived data ── */
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [filteredCustomers, setFilteredCustomers] = useState<Customer[]>([]);
  const [tripAssignments, setTripAssignments] = useState<{ value: string; label: string; raw: any }[]>([]);
  const [householdStops, setHouseholdStops] = useState<any[]>([]);
  const [existingWasteCollections, setExistingWasteCollections] = useState<any[]>([]);
  // Waste types from the selected trip assignment
  const [assignmentWasteTypes, setAssignmentWasteTypes] = useState<WasteTypeOption[]>([]);
  const [fetchingCustomers, setFetchingCustomers] = useState(false);
  const [loadingAssignmentData, setLoadingAssignmentData] = useState(false);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Pending values for async hydration in edit mode
  const [pendingProjectCandidates, setPendingProjectCandidates] = useState<{
    projectUniqueId: string; projectId: string; projectName: string;
  } | null>(null);
  const [pendingCustomerCandidates, setPendingCustomerCandidates] = useState<{
    customerUniqueId: string; customerId: string; customerName: string;
  } | null>(null);
  const [pendingTripAssignmentId, setPendingTripAssignmentId] = useState("");

  const userChangedTripRef = useRef(false);

  const resolveCustomerId = (c: Customer) => String(c.unique_id ?? c.id);

  /* ── load trip assignments ── */
  useEffect(() => {
    if (!companyUniqueId) { setTripAssignments([]); return; }
    const params: Record<string, string> = { company_id: companyUniqueId };
    if (projectId) params.project_id = projectId;
    dailyTripAssignmentApi.readAll({ params })
      .then((res: any) => {
        const list = normalizeList<any>(res).filter(isHouseholdCollectionTrip);
        setTripAssignments(
          list.map((a) => ({
            value: String(a.unique_id ?? a.id ?? ""),
            label: `${a.unique_id ?? ""}${a.trip_plan?.display_code ? " — " + a.trip_plan.display_code : ""}`,
            raw: a,
          })).filter((option) => option.value),
        );
      })
      .catch(() => {});
  }, [companyUniqueId, projectId]);

  /* ── load all customers ── */
  useEffect(() => {
    if (!companyUniqueId) { setAllCustomers([]); setFilteredCustomers([]); return; }
    let cancelled = false;
    setFetchingCustomers(true);
    const params: Record<string, string> = { company_id: companyUniqueId };
    if (projectId) params.project_id = projectId;
    customerCreationApi.readAll({ params })
      .then((res: any) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res?.results ?? [];
        setAllCustomers(list);
        setFilteredCustomers(list); // default: all customers visible
      })
      .catch(() => { if (!cancelled) Swal.fire(t("common.error"), t("common.load_failed"), "error"); })
      .finally(() => { if (!cancelled) setFetchingCustomers(false); });
    return () => { cancelled = true; };
  }, [companyUniqueId, projectId, t]);

  /* ── when trip assignment changes: filter customers + derive waste types ── */
  useEffect(() => {
    if (!tripAssignmentId || tripAssignmentId === "__none__") {
      // No assignment — show all customers, show all three waste fields
      setHouseholdStops([]);
      setExistingWasteCollections([]);
      setFilteredCustomers(allCustomers);
      setAssignmentWasteTypes([]);
      if (userChangedTripRef.current) {
        setCustomerId("");
        setWasteAmounts({ wet_waste: "", dry_waste: "", mixed_waste: "", sanitary_waste: "" });
      }
      return;
    }

    const raw = tripAssignments.find((a) => a.value === tripAssignmentId)?.raw;

    // Derive waste types from trip assignment's waste_types array
    const wts: WasteTypeOption[] = Array.isArray(raw?.waste_types)
      ? raw.waste_types.filter((w: any) => w?.unique_id && w?.waste_type_name)
      : [];
    setAssignmentWasteTypes(wts);

    if (userChangedTripRef.current) {
      setWasteAmounts({ wet_waste: "", dry_waste: "", mixed_waste: "", sanitary_waste: "" });
    }

    // Filter customers to those who are household stops in this assignment
    setLoadingAssignmentData(true);
    const params = { trip_assignment_id: tripAssignmentId };
    Promise.all([
      (dailyTripHouseholdCollectionApi.readAll({ params }) as Promise<any[]>).catch(() => []),
      (wasteCollectionApi.readAll({ params }) as Promise<any[]>).catch(() => []),
    ])
      .then(([stops, collections]) => {
        const stopList = normalizeList<any>(stops);
        const collectionList = normalizeList<any>(collections);
        const collectedIds = new Set<string>();
        collectionList.forEach((collection: any) => {
          if (isEdit && id && String(collection?.unique_id ?? collection?.id ?? "") === id) return;
          if (!isCollectedStatus(collection)) return;
          const collectionCustomerId = customerIdOf(collection);
          if (collectionCustomerId) collectedIds.add(collectionCustomerId);
        });
        setHouseholdStops(stopList);
        setExistingWasteCollections(collectionList);

        if (stopList.length === 0) {
          // No household stops — show all customers
          setFilteredCustomers(allCustomers);
        } else {
          const allowedIds = new Set(
            stopList.map(customerIdOf).filter(Boolean)
          );
          const filtered = allCustomers.filter((c) => allowedIds.has(resolveCustomerId(c)));
          setFilteredCustomers(filtered.length > 0 ? filtered : allCustomers);

          // Auto-select the first uncollected customer when the user changes trip.
          if (userChangedTripRef.current) {
            const firstAvailableStop = stopList.find((stop: any) => {
              const stopCustomerId = customerIdOf(stop);
              return stopCustomerId && !collectedIds.has(stopCustomerId);
            });
            setCustomerId(firstAvailableStop ? customerIdOf(firstAvailableStop) : "");
          }
        }
      })
      .catch(() => { setFilteredCustomers(allCustomers); })
      .finally(() => {
        setLoadingAssignmentData(false);
        userChangedTripRef.current = false;
      });
  }, [tripAssignmentId, tripAssignments, allCustomers]);

  /* ── edit mode: load record ── */
  useEffect(() => {
    if (!isEdit || !id) return;
    let cancelled = false;
    setLoadingRecord(true);
    wasteCollectionApi.read(id)
      .then((res: any) => {
        if (cancelled) return;
        setWasteAmounts({
          wet_waste: res.wet_waste != null ? String(res.wet_waste) : "",
          dry_waste: res.dry_waste != null ? String(res.dry_waste) : "",
          mixed_waste: res.mixed_waste != null ? String(res.mixed_waste) : "",
          sanitary_waste: res.sanitary_waste != null ? String(res.sanitary_waste) : "",
        });
        setStatus((res.status as WasteCollectionStatus) ?? "Pending");
        setCollectionDate(res.collection_date ? String(res.collection_date) : "");
        setLatitude(res.latitude != null ? String(res.latitude) : "");
        setLongitude(res.longitude != null ? String(res.longitude) : "");
        const savedWasteImages: Record<string, string> = {};
        (Array.isArray(res.waste_images) ? res.waste_images : []).forEach((img: any) => {
          if (img?.field && img?.url) savedWasteImages[String(img.field)] = String(img.url);
        });
        setExistingWasteImageUrls(savedWasteImages);
        const recWardId = String(res.ward_id ?? res.ward?.unique_id ?? "");
        if (recWardId) setWardId(recWardId);
        applyCompanyProjectFromRecord(res as unknown as Record<string, unknown>);
        const recordCustomerId = String(
          res.customer_unique_id ||
          entityIdOf(res.customer_id) ||
          entityIdOf(res.customer) ||
          "",
        );
        if (recordCustomerId) setCustomerId(recordCustomerId);
        setPendingProjectCandidates({
          projectUniqueId: String(res.project_unique_id ?? res.project?.unique_id ?? ""),
          projectId: String(res.project_id ?? ""),
          projectName: String(res.project_name ?? res.project?.name ?? ""),
        });
        setPendingCustomerCandidates({
          customerUniqueId: recordCustomerId,
          customerId: recordCustomerId,
          customerName: String(res.customer_name ?? res.customer?.customer_name ?? ""),
        });
        const tripId = String(res.trip_assignment_id ?? res.trip_assignment?.unique_id ?? "");
        if (tripId && tripId !== "null") setPendingTripAssignmentId(tripId);
        setLoadingRecord(false);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingRecord(false);
        Swal.fire({ icon: "error", title: t("common.error"), text: extractError(err) ?? t("common.load_failed") });
      });
    return () => { cancelled = true; };
  }, [id, isEdit, applyCompanyProjectFromRecord, t]);

  /* ── flush pending project ── */
  useEffect(() => {
    if (!pendingProjectCandidates || projects.length === 0) return;
    const { projectUniqueId, projectId: rawId, projectName } = pendingProjectCandidates;
    let match = projects.find((p) => projectUniqueId && p.value === projectUniqueId);
    if (!match) match = projects.find((p) => rawId && p.value === rawId);
    if (!match && projectName)
      match = projects.find((p) => p.label.toLowerCase() === projectName.toLowerCase());
    if (match) setProjectId(match.value);
    setPendingProjectCandidates(null);
  }, [projects, pendingProjectCandidates, setProjectId]);

  /* ── flush pending trip assignment ── */
  useEffect(() => {
    if (!pendingTripAssignmentId || tripAssignments.length === 0) return;
    if (tripAssignments.some((a) => a.value === pendingTripAssignmentId)) {
      setTripAssignmentId(pendingTripAssignmentId);
      setPendingTripAssignmentId("");
    }
  }, [pendingTripAssignmentId, tripAssignments]);

  /* ── flush pending customer ── */
  useEffect(() => {
    if (!pendingCustomerCandidates) return;
    const { customerUniqueId, customerId: rawId, customerName } = pendingCustomerCandidates;
    let match = filteredCustomers.find((c) => customerUniqueId && resolveCustomerId(c) === customerUniqueId);
    if (!match) match = filteredCustomers.find((c) => rawId && resolveCustomerId(c) === rawId);
    if (!match) match = allCustomers.find((c) => customerUniqueId && resolveCustomerId(c) === customerUniqueId);
    if (!match) match = allCustomers.find((c) => rawId && resolveCustomerId(c) === rawId);
    if (!match && customerName)
      match = filteredCustomers.find((c) => c.customer_name.toLowerCase() === customerName.toLowerCase())
        ?? allCustomers.find((c) => c.customer_name.toLowerCase() === customerName.toLowerCase());
    if (match) setCustomerId(resolveCustomerId(match));
    else if (customerUniqueId || rawId) setCustomerId(customerUniqueId || rawId);
    setPendingCustomerCandidates(null);
  }, [allCustomers, filteredCustomers, pendingCustomerCandidates]);

  const filteredTripAssignmentOptions = useMemo(() => {
    const dateFiltered = collectionDate
      ? tripAssignments.filter((assignment) => String(assignment.raw?.trip_date ?? "") === collectionDate)
      : tripAssignments;
    return dateFiltered;
  }, [collectionDate, tripAssignments]);

  const tripAssignmentOptionsWithCurrent = useMemo(() => {
    if (!tripAssignmentId || filteredTripAssignmentOptions.some((option) => option.value === tripAssignmentId)) {
      return filteredTripAssignmentOptions;
    }

    const current = tripAssignments.find((option) => option.value === tripAssignmentId);
    return current
      ? [current, ...filteredTripAssignmentOptions]
      : [{ value: tripAssignmentId, label: tripAssignmentId, raw: null }, ...filteredTripAssignmentOptions];
  }, [filteredTripAssignmentOptions, tripAssignmentId, tripAssignments]);

  const collectedCustomerIds = useMemo(() => {
    const ids = new Set<string>();
    existingWasteCollections.forEach((collection: any) => {
      if (isEdit && id && String(collection?.unique_id ?? collection?.id ?? "") === id) return;
      if (!isCollectedStatus(collection)) return;
      const collectionCustomerId = customerIdOf(collection);
      if (collectionCustomerId) ids.add(collectionCustomerId);
    });
    return ids;
  }, [existingWasteCollections, id, isEdit]);

  const customerOptions = useMemo(() => {
    if (tripAssignmentId && householdStops.length > 0) {
      return householdStops
        .map((stop: any) => {
          const value = customerIdOf(stop);
          const fallbackCustomer = allCustomers.find((customer) => resolveCustomerId(customer) === value);
          const labelBase = customerNameOf(stop, fallbackCustomer?.customer_name ?? value);
          const isCurrentEditCustomer = isEdit && value === customerId;
          const isCollected = collectedCustomerIds.has(value);

          return {
            value,
            label: isCollected ? `${labelBase} (Collected)` : labelBase,
            disabled: isCollected && !isCurrentEditCustomer,
          };
        })
        .filter((option) => option.value);
    }

    return filteredCustomers.map((customer) => ({
      value: resolveCustomerId(customer),
      label: customer.customer_name,
    }));
  }, [
    allCustomers,
    collectedCustomerIds,
    customerId,
    filteredCustomers,
    householdStops,
    id,
    isEdit,
    tripAssignmentId,
  ]);

  const customerOptionsWithCurrent = useMemo(() => {
    if (!customerId || customerOptions.some((option) => option.value === customerId)) {
      return customerOptions;
    }

    const current = allCustomers.find((customer) => resolveCustomerId(customer) === customerId);
    const label = current?.customer_name ?? pendingCustomerCandidates?.customerName ?? customerId;
    return [{ value: customerId, label }, ...customerOptions];
  }, [allCustomers, customerId, customerOptions, pendingCustomerCandidates]);

  const selectedCustomer = filteredCustomers.find((c) => resolveCustomerId(c) === customerId)
    ?? allCustomers.find((c) => resolveCustomerId(c) === customerId);

  useEffect(() => {
    if (!selectedCustomer) return;
    const selectedWardId = entityIdOf(
      (selectedCustomer as any).ward_id ??
      (selectedCustomer as any).ward?.unique_id ??
      (selectedCustomer as any).ward ??
      "",
    );
    if (selectedWardId) setWardId(selectedWardId);
  }, [selectedCustomer]);

  // Which waste type inputs to show: assignment's types if selected, otherwise all four.
  const visibleWasteTypes: WasteTypeOption[] = assignmentWasteTypes.length > 0
    ? assignmentWasteTypes
    : [
        { unique_id: "wet", waste_type_name: "Wet Waste" },
        { unique_id: "dry", waste_type_name: "Dry Waste" },
        { unique_id: "sanitary", waste_type_name: "Sanitary Waste" },
        { unique_id: "mix", waste_type_name: "Mixed Waste" },
      ];

  // A5: total_quantity now includes sanitary_waste.
  const totalQuantity =
    (parseFloat(wasteAmounts.wet_waste) || 0) +
    (parseFloat(wasteAmounts.dry_waste) || 0) +
    (parseFloat(wasteAmounts.mixed_waste) || 0) +
    (parseFloat(wasteAmounts.sanitary_waste) || 0);

  const customerWardName = selectedCustomer?.ward_name || "";
  // Without QR customers have no location, so collection lat/long is not asked for.
  const isWithoutQrCustomer = Boolean(selectedCustomer?.is_without_qr);

  const handleLocationDetected = (coordinates: DetectedCoordinates) => {
    setLatitude(String(coordinates.latitude));
    setLongitude(String(coordinates.longitude));
    setFieldErrors((previous) => ({
      ...previous,
      latitude: "",
      longitude: "",
    }));
  };

  /* ── submit ── */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const fieldValues = {
      customer_id: customerId,
      wet_waste: wasteAmounts.wet_waste,
      dry_waste: wasteAmounts.dry_waste,
      mixed_waste: wasteAmounts.mixed_waste,
      sanitary_waste: wasteAmounts.sanitary_waste,
    };
    const validation = parseWithSchema(wasteCollectedDataSchema, fieldValues);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.warning"),
        validation.errors.customer_id ?? t("admin.waste_collected_data.customer_required"),
        "warning",
      );
      return;
    }
    setFieldErrors({});

    if (!companyUniqueId || !projectId) {
      Swal.fire(t("common.warning"), "Company and project are required", "warning");
      return;
    }

    if (status === "Collected" && !isWithoutQrCustomer && (!latitude || !longitude)) {
      setFieldErrors((previous) => ({
        ...previous,
        ...(latitude ? {} : { latitude: "Required when marking as Collected" }),
        ...(longitude ? {} : { longitude: "Required when marking as Collected" }),
      }));
      setSubmitAttempts((count) => count + 1);
      Swal.fire(
        t("common.warning"),
        "Capture the collection latitude and longitude before marking this collection as Collected.",
        "warning",
      );
      return;
    }

    const payload: Record<string, unknown> = {
      company_id_input: companyUniqueId,
      project_id_input: projectId,
      customer: customerId,
      wet_waste: parseFloat(wasteAmounts.wet_waste) || 0,
      dry_waste: parseFloat(wasteAmounts.dry_waste) || 0,
      mixed_waste: parseFloat(wasteAmounts.mixed_waste) || 0,
      sanitary_waste: parseFloat(wasteAmounts.sanitary_waste) || 0,
      total_quantity: totalQuantity,
      trip_assignment_id: tripAssignmentId || null,
      status,
      collection_date: collectionDate || undefined,
      ward_id: wardId || undefined,
      latitude: latitude || undefined,
      longitude: longitude || undefined,
    };

    setIsSubmitting(true);
    try {
      // With a photo the request goes as multipart; otherwise plain JSON as before.
      let formPayload: FormData | null = null;
      const imagesToUpload = visibleWasteTypes
        .map((wt) => ({ wt, field: wasteTypeToField(wt.waste_type_name) }))
        .filter(({ field }) => field && wasteImageFiles[field]);
      if (imagesToUpload.length > 0) {
        formPayload = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (value !== undefined && value !== null) formPayload!.append(key, String(value));
        });
        imagesToUpload.forEach(({ wt, field }) => {
          formPayload!.append(`${field}_image`, wasteImageFiles[field!] as File);
          // Real waste type id only when it came from the trip assignment.
          if (assignmentWasteTypes.length > 0) formPayload!.append(`${field}_type_id`, wt.unique_id);
        });
      }
      if (isEdit && id) {
        if (formPayload) await wasteCollectionApi.uploadUpdate(id, formPayload);
        else await wasteCollectionApi.update(id, payload);
        Swal.fire(t("common.success"), t("common.updated_success"), "success");
      } else {
        if (formPayload) await wasteCollectionApi.upload(formPayload);
        else await wasteCollectionApi.create(payload);
        Swal.fire(t("common.success"), t("admin.waste_collected_data.save_success"), "success");
      }
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (err: any) {
      Swal.fire(t("common.save_failed"), extractError(err) ?? t("common.save_failed_desc"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const readOnlyClass = "bg-gray-100 dark:bg-white/5";

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.waste_collected_data.section_trip", "Organisation & trip")}
        description={t("admin.waste_collected_data.section_trip_desc", "Company, project, date and the trip this collection belongs to")}
        columns={2}
      >
        <ValidatedField label={t("admin.nav.company")}>
          <FormSelect
            value={companyUniqueId}
            onChange={(v) => { onCompanyChange(v); setCustomerId(""); setTripAssignmentId(""); }}
            options={companies}
            disabled={Boolean(loggedInCompanyUniqueId) || (!isSuperAdmin && !loggedInCompanyUniqueId) || companies.length === 0}
            placeholder={
              loggedInCompanyUniqueId
                ? t("common.company_from_profile")
                : t("common.select_item_placeholder", { item: t("admin.nav.company") })
            }
          />
        </ValidatedField>

        <ValidatedField label={t("admin.nav.project")}>
          <FormSelect
            value={projectId}
            onChange={(v) => { setProjectId(v); setCustomerId(""); setTripAssignmentId(""); }}
            options={projects}
            disabled={!companyUniqueId || projects.length === 0}
            placeholder={
              companyUniqueId
                ? t("common.select_item_placeholder", { item: t("admin.nav.project") })
                : "Select a company first"
            }
          />
        </ValidatedField>

        <ValidatedField label={t("admin.waste_collected_data.collection_date", "Collection Date")}>
          <Input
            type="date"
            value={collectionDate}
            onChange={(e) => {
              setCollectionDate(e.target.value);
              userChangedTripRef.current = true;
              setTripAssignmentId("");
              setCustomerId("");
            }}
          />
        </ValidatedField>

        <ValidatedField label="Trip Assignment">
          <Select
            value={tripAssignmentId}
            onChange={(v) => {
              userChangedTripRef.current = true;
              setTripAssignmentId(v === "__none__" ? "" : v);
            }}
            options={[{ value: "__none__", label: "None (no assignment)" }, ...tripAssignmentOptionsWithCurrent]}
            placeholder="Select Trip Assignment (optional)"
            disabled={!projectId}
          />
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.waste_collected_data.section_customer", "Customer")}
        description={t("admin.waste_collected_data.section_customer_desc", "Household served; address details fill in from the customer record")}
        columns={2}
        hasError={Boolean(fieldErrors.customer_id || fieldErrors.latitude || fieldErrors.longitude)}
      >
        {/* Customer — filtered to the assignment's household stops */}
        <ValidatedField
          label={t("admin.waste_collected_data.customer")}
          required
          error={fieldErrors.customer_id || undefined}
          valid={!fieldErrors.customer_id && Boolean(customerId)}
          shakeSignal={submitAttempts}
          full
        >
          <Select
            value={customerId}
            onChange={(value) => {
              setCustomerId(value);
              setLatitude("");
              setLongitude("");
              setFieldErrors((prev) => ({ ...prev, customer_id: "" }));
            }}
            options={customerOptionsWithCurrent}
            placeholder={
              fetchingCustomers || loadingAssignmentData
                ? "Loading..."
                : customerOptionsWithCurrent.length === 0 && tripAssignmentId
                  ? "No customers in this trip"
                  : "Select customer"
            }
            disabled={fetchingCustomers || loadingAssignmentData || !projectId}
          />
        </ValidatedField>

        <ValidatedField label={t("admin.waste_collected_data.customer_address")} full>
          <Input
            disabled
            className={readOnlyClass}
            value={
              selectedCustomer
                ? [selectedCustomer.building_no, selectedCustomer.street, selectedCustomer.area]
                    .filter(Boolean).join(", ")
                : ""
            }
          />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_state")}>
          <Input disabled className={readOnlyClass} value={selectedCustomer?.state_name || ""} />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_district")}>
          <Input disabled className={readOnlyClass} value={selectedCustomer?.district_name || ""} />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_city")}>
          <Input disabled className={readOnlyClass} value={selectedCustomer?.city_name || ""} />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_panchayat")}>
          <Input disabled className={readOnlyClass} value={selectedCustomer?.panchayat_name || ""} />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_zone")}>
          <Input disabled className={readOnlyClass} value={selectedCustomer?.zone_name || ""} />
        </ValidatedField>
        <ValidatedField label={t("admin.waste_collected_data.customer_ward")}>
          <Input disabled className={readOnlyClass} value={customerWardName} />
        </ValidatedField>

        {!isWithoutQrCustomer && (
          <>
            <ValidatedField
              label="Collection Latitude"
              required={status === "Collected"}
              error={fieldErrors.latitude || undefined}
              shakeSignal={submitAttempts}
            >
              <Input
                type="number"
                step="0.000001"
                value={latitude}
                onChange={(event) => {
                  setLatitude(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, latitude: "" }));
                }}
                placeholder="e.g., 13.082700"
              />
            </ValidatedField>
            <ValidatedField
              label="Collection Longitude"
              required={status === "Collected"}
              error={fieldErrors.longitude || undefined}
              shakeSignal={submitAttempts}
            >
              <Input
                type="number"
                step="0.000001"
                value={longitude}
                onChange={(event) => {
                  setLongitude(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, longitude: "" }));
                }}
                placeholder="e.g., 80.270700"
              />
            </ValidatedField>
            <div className="flex items-end sm:col-span-full">
              <AutoDetectLocationButton
                onDetected={handleLocationDetected}
                label="Capture collection location"
              />
            </div>
          </>
        )}
      </FormSection>

      <FormSection
        index={3}
        title={t("admin.waste_collected_data.section_waste", "Waste collected")}
        description={
          assignmentWasteTypes.length > 0
            ? t("admin.waste_collected_data.section_waste_desc_trip", "Amounts and photos for the trip assignment's waste types")
            : t("admin.waste_collected_data.section_waste_desc", "Amount and a photo for each waste type")
        }
        columns={2}
        hasError={visibleWasteTypes.some((wt) => {
          const field = wasteTypeToField(wt.waste_type_name);
          return Boolean(field && fieldErrors[field]);
        })}
      >
        {visibleWasteTypes.map((wt) => {
          const field = wasteTypeToField(wt.waste_type_name);
          if (!field) return null;
          return (
            <div key={wt.unique_id} className="space-y-2 rounded-lg border border-dashed border-gray-200 p-3 dark:border-white/10">
              <ValidatedField
                label={`${wt.waste_type_name} (kg)`}
                error={fieldErrors[field] || undefined}
                shakeSignal={submitAttempts}
              >
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={wasteAmounts[field] ?? ""}
                  onChange={(e) => {
                    setWasteAmounts((prev) => ({
                      ...prev,
                      [field]: e.target.value,
                    }));
                    setFieldErrors((prev) => ({ ...prev, [field]: "" }));
                  }}
                />
              </ValidatedField>
              <ValidatedField label={`${wt.waste_type_name} Image`}>
                <Input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setWasteImageFiles((prev) => ({ ...prev, [field]: file }));
                  }}
                  className="cursor-pointer file:mr-3 file:font-semibold file:text-green-700"
                />
              </ValidatedField>
              {wasteImagePreviewUrls[field] ? (
                <img
                  src={wasteImagePreviewUrls[field]}
                  alt={`Selected ${wt.waste_type_name}`}
                  className="h-28 w-auto rounded-md border border-gray-200 object-cover"
                />
              ) : existingWasteImageUrls[field] ? (
                <a href={existingWasteImageUrls[field]} target="_blank" rel="noreferrer">
                  <img
                    src={existingWasteImageUrls[field]}
                    alt={wt.waste_type_name}
                    className="h-28 w-auto rounded-md border border-gray-200 object-cover"
                  />
                </a>
              ) : null}
            </div>
          );
        })}

        {/* Total — A5: includes sanitary_waste */}
        <ValidatedField label={`${t("admin.waste_collected_data.total_quantity")} (kg)`}>
          <Input disabled className={`${readOnlyClass} font-semibold`} value={totalQuantity.toFixed(2)} />
        </ValidatedField>

        {/* Status — A5 */}
        <ValidatedField label={t("common.status")}>
          <Select
            value={status}
            onChange={(v) => setStatus(v as WasteCollectionStatus)}
            options={STATUS_OPTIONS}
            placeholder="Select status"
          />
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <button
        type="button"
        onClick={closeForm}
        className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/5"
      >
        {t("common.cancel")}
      </button>
      <button
        type="submit"
        disabled={isSubmitting || loadingRecord}
        className="bg-green-custom inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold text-white transition-[transform,background-color] active:scale-[0.98] disabled:opacity-50"
      >
        {isSubmitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : null}
        {isSubmitting ? t("common.saving") : isEdit ? t("common.update") : t("common.save")}
      </button>
    </>
  );

  const title = isEdit ? t("admin.waste_collected_data.title_edit") : t("admin.waste_collected_data.title_add");

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.waste_collected_data.drawer_desc", "Record waste collected from a household; required fields are marked *.")}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <div className="p-3">
      <ComponentCard title={title}>
        <form onSubmit={handleSubmit} noValidate>
          {sections}
          {/* Sticky on phones so Save is always reachable */}
          <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
            {actions}
          </div>
        </form>
      </ComponentCard>
    </div>
  );
}
