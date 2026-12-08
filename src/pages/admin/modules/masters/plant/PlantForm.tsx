import { createCrudRoutePaths } from "@/utils/routePaths";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";
import { useTranslation } from "react-i18next";

import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { getEncryptedRoute } from "@/utils/routeCache";
import { AutoDetectLocationButton } from "@/components/common/AutoDetectLocationButton";
import { plantApi } from "@/helpers/admin";
import { plantSchema } from "@/schemas/masters/plant.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";

const toStringOrEmpty = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value).trim();

const toBoolean = (value: unknown, fallback = false): boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  return fallback;
};

const { encMasters, encPlants } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(encMasters, encPlants);

export type PlantFormProps = {
  /** "page" (default) = the routed /plant/new and /plant/:id/edit screens;
   *  "drawer" = the slide-over opened from the Plant list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (keep the component mounted so
   *  the close animation can play). */
  open?: boolean;
  /** Drawer only: the plant to edit; omit to add a new one. */
  recordId?: string | null;
  /** Drawer only: company/project the list is currently filtered to. */
  initialCompanyId?: string | null;
  initialProjectId?: string | null;
  /** Drawer only: close without saving. */
  onCancel?: () => void;
  /** Drawer only: called after a successful create/update. */
  onSaved?: () => void;
};

export default function PlantForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: PlantFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);

  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  const routeState = isDrawer
    ? {
        companyUniqueId: initialCompanyId ?? undefined,
        projectId: initialProjectId ?? undefined,
      }
    : pageRouteState;
  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    loggedInCompanyUniqueId,
    setProjectId,
    onCompanyChange,
    applyCompanyProjectFromRecord,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId,
    initialProjectId: routeState?.projectId,
  });

  const extractErr = useCallback(
    (error: unknown): string => {
      const err = error as { response?: { data?: unknown }; message?: string };
      const data = err.response?.data;

      if (typeof data === "string") return data;
      if (data && typeof data === "object") {
        return Object.entries(data as Record<string, unknown>)
          .map(([key, value]) => (Array.isArray(value) ? `${key}: ${value.join(", ")}` : `${key}: ${String(value)}`))
          .join("\n");
      }

      if (err.message) return err.message;
      return t("common.unexpected_error");
    },
    [t],
  );

  const [name, setName] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);
  const [pendingProjectCandidates, setPendingProjectCandidates] = useState<{
    projectUniqueId: string;
    projectId: string;
    projectName: string;
  } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    plantApi
      .read(id)
      .then((data: unknown) => {
        if (cancelled) return;
        const record = data as Record<string, unknown>;
        setName(toStringOrEmpty(record.name));
        setLatitude(toStringOrEmpty(record.latitude));
        setLongitude(toStringOrEmpty(record.longitude));
        setIsActive(toBoolean(record.is_active, true));

        applyCompanyProjectFromRecord(record);
        const project = record.project as Record<string, unknown> | undefined;
        setPendingProjectCandidates({
          projectUniqueId: toStringOrEmpty(record.project_unique_id ?? project?.unique_id ?? ""),
          projectId: toStringOrEmpty(record.project_id ?? ""),
          projectName: toStringOrEmpty(record.project_name ?? ""),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        Swal.fire(t("common.error"), extractErr(err), "error");
      });
    return () => {
      cancelled = true;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pendingProjectCandidates || projects.length === 0) return;
    const { projectUniqueId, projectId: rawId, projectName } = pendingProjectCandidates;
    let match = projects.find((p) => projectUniqueId && p.value === projectUniqueId);
    if (!match) match = projects.find((p) => rawId && p.value === rawId);
    if (!match && projectName) match = projects.find((p) => p.label.toLowerCase() === projectName.toLowerCase());
    if (match) setProjectId(match.value);
    setPendingProjectCandidates(null);
  }, [projects, pendingProjectCandidates, setProjectId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const missingFields: string[] = [];
    if (!companyUniqueId) missingFields.push(t("admin.nav.company"));
    if (!projectId) missingFields.push(t("admin.nav.project"));

    const validation = parseWithSchema(plantSchema, {
      name: name.trim(),
      latitude: latitude.trim(),
      longitude: longitude.trim(),
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
    } else {
      setFieldErrors({});
    }

    if (missingFields.length > 0 || !validation.success) {
      setSubmitAttempts((count) => count + 1);
      const schemaMessages = !validation.success ? Object.values(validation.errors) : [];
      Swal.fire(
        t("common.warning"),
        [...missingFields, ...schemaMessages].join(", "),
        "warning",
      );
      return;
    }

    const parsedLatitude = Number.parseFloat(latitude);
    const parsedLongitude = Number.parseFloat(longitude);

    const payload = {
      company_id: companyUniqueId,
      project_id: projectId,
      name: name.trim(),
      latitude: parsedLatitude.toFixed(6),
      longitude: parsedLongitude.toFixed(6),
      is_active: isActive,
    };

    try {
      setIsSubmitting(true);
      if (isEdit && id) {
        await plantApi.update(id, payload);
      } else {
        await plantApi.create(payload);
      }

      Swal.fire(t("common.success"), isEdit ? t("common.updated_success") : t("common.added_success"), "success");
      if (onSaved) onSaved();
      else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error) {
      Swal.fire(t("common.save_failed"), extractErr(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(ENC_LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.plant_form.section_organisation", "Organisation")}
        description={t("admin.plant_form.section_organisation_desc", "Company and project this plant serves")}
        columns={2}
      >
        <ValidatedField label={t("admin.nav.company")} required>
          <Select
            value={companyUniqueId}
            onValueChange={onCompanyChange}
            disabled={
              Boolean(loggedInCompanyUniqueId) ||
              (!isSuperAdmin && !loggedInCompanyUniqueId) ||
              companies.length === 0
            }
          >
            <SelectTrigger className="input-validate w-full">
              <SelectValue placeholder={loggedInCompanyUniqueId ? "Company from logged-in profile" : "Select Company"} />
            </SelectTrigger>
            <SelectContent>
              {companies.map((company) => (
                <SelectItem key={company.value} value={company.value}>
                  {company.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>

        <ValidatedField label={t("admin.nav.project")} required hint="Each project can have only one plant.">
          <Select value={projectId} onValueChange={setProjectId} disabled={!companyUniqueId || projects.length === 0}>
            <SelectTrigger className="input-validate w-full">
              <SelectValue placeholder="Select Project" />
            </SelectTrigger>
            <SelectContent>
              {projects.map((project) => (
                <SelectItem key={project.value} value={project.value}>
                  {project.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.plant_form.section_details", "Plant details")}
        description={t("admin.plant_form.section_details_desc", "Name and status")}
        columns={2}
        hasError={Boolean(fieldErrors.name)}
      >
        <ValidatedField
          label="Plant Name"
          required
          error={fieldErrors.name || undefined}
          valid={!fieldErrors.name && name.trim().length > 0}
          shakeSignal={submitAttempts}
        >
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setFieldErrors((prev) => ({ ...prev, name: "" }));
            }}
            placeholder="Municipal Waste Processing Yard"
            required
          />
        </ValidatedField>

        <ValidatedField label={t("common.status")}>
          <Select value={isActive ? "true" : "false"} onValueChange={(value) => setIsActive(value === "true")}>
            <SelectTrigger className="input-validate w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{t("common.active")}</SelectItem>
              <SelectItem value="false">{t("common.inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </ValidatedField>
      </FormSection>

      <FormSection
        index={3}
        title={t("common.location")}
        description={t("admin.plant_form.section_location_desc", "Where the plant is; use auto-detect when on site")}
        columns={2}
        hasError={Boolean(fieldErrors.latitude || fieldErrors.longitude)}
      >
        <ValidatedField label={t("common.latitude")} required error={fieldErrors.latitude || undefined} shakeSignal={submitAttempts}>
          <Input
            type="number"
            step="0.000001"
            value={latitude}
            onChange={(e) => {
              setLatitude(e.target.value);
              setFieldErrors((prev) => ({ ...prev, latitude: "" }));
            }}
            placeholder="13.083000"
            required
          />
        </ValidatedField>

        <ValidatedField label={t("common.longitude")} required error={fieldErrors.longitude || undefined} shakeSignal={submitAttempts}>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              step="0.000001"
              value={longitude}
              onChange={(e) => {
                setLongitude(e.target.value);
                setFieldErrors((prev) => ({ ...prev, longitude: "" }));
              }}
              placeholder="80.271000"
              className="min-w-0 flex-1"
              required
            />
            <AutoDetectLocationButton
              onDetected={({ latitude: lat, longitude: lng }) => {
                setLatitude(String(lat));
                setLongitude(String(lng));
                setFieldErrors((prev) => ({ ...prev, latitude: "", longitude: "" }));
              }}
            />
          </div>
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        {t("common.cancel")}
      </Button>
      <Button type="submit" disabled={isSubmitting} className="rounded-lg">
        {isSubmitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {isSubmitting ? (isEdit ? t("common.updating") : t("common.saving")) : isEdit ? t("common.update") : t("common.save")}
      </Button>
    </>
  );

  const title = isEdit ? "Edit Plant" : "Add Plant";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={t("admin.plant_form.drawer_desc", "Fill in the steps below; required fields are marked *.")}
        width="lg"
        onSubmit={handleSubmit}
        footer={actions}
      >
        {sections}
      </FormDrawer>
    );
  }

  return (
    <ComponentCard title={title}>
      <form onSubmit={handleSubmit} noValidate>
        {sections}
        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          {actions}
        </div>
      </form>
    </ComponentCard>
  );
}
