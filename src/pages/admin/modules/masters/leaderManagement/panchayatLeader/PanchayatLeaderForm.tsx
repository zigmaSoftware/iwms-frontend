import type { PanchayatOption } from "./types";
import { createCrudRoutePaths } from "@/utils/routePaths";
import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import Swal from "@/lib/notify";

import ComponentCard from "@/components/common/ComponentCard";
import { Input } from "@/components/ui/input";
import Select from "@/components/form/Select";
import PasswordInput from "@/components/form/input/PasswordInput";
import { getEncryptedRoute } from "@/utils/routeCache";
import { panchayatLeaderApi, panchayatApi } from "@/helpers/admin";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { buildPanchayatLeaderSchema } from "@/schemas/masters/leaderManagement/panchayatLeader.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { Button } from "@/components/ui/button";
import { FormDrawer, FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";


const initialForm = {
  username: "",
  password: "",
  email: "",
  leader_name: "",
  panchayat_id: "",
  is_active: "1",
};

const activeOptions = [
  { value: "1", label: "Active" },
  { value: "0", label: "Inactive" },
];

export type PanchayatLeaderFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the
   *  slide-over opened from the Panchayat Leader list. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the panel is open (kept mounted for the close animation). */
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

export default function PanchayatLeaderForm({
  variant = "page",
  open = true,
  recordId,
  initialCompanyId,
  initialProjectId,
  onCancel,
  onSaved,
}: PanchayatLeaderFormProps = {}) {
  const isDrawer = variant === "drawer";
  const { t } = useTranslation();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const pageRouteState = location.state as { companyUniqueId?: string; projectId?: string } | null;
  // Memoised so the selection hook sees stable initial values.
  const routeState = useMemo(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageRouteState,
    [isDrawer, initialCompanyId, initialProjectId, pageRouteState],
  );

  const { encMasters, encPanchayatLeaders } = getEncryptedRoute();
  const { listPath: LIST_PATH } = createCrudRoutePaths(encMasters, encPanchayatLeaders);

  /* ── company / project (same hook used by all forms) ── */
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

  const [formData, setFormData] = useState(initialForm);
  const [panchayatOptions, setPanchayatOptions] = useState<PanchayatOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [fetching, setFetching] = useState(false);

  // Pending panchayat_id — applied once panchayatOptions contains the matching entry
  const [pendingPanchayatId, setPendingPanchayatId] = useState<string | null>(null);

  // Tracks whether the selected panchayat already has a leader
  const [panchayatTakenBy, setPanchayatTakenBy] = useState<string | null>(null);
  const [checkingPanchayat, setCheckingPanchayat] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  /* ── panchayat list: filter by company + project when available ── */
  useEffect(() => {
    const params: Record<string, string> = {};
    if (companyUniqueId) params.company_id = companyUniqueId;
    if (projectId) params.project_id = projectId;

    panchayatApi
      .readAll(Object.keys(params).length ? { params } : undefined)
      .then((res: any) => {
        const list = Array.isArray(res) ? res : (res?.results ?? []);
        setPanchayatOptions(
          list
            .filter((p: any) => p?.is_active !== false && p?.is_deleted !== true)
            .map((p: any) => ({
              value: String(p.unique_id ?? ""),
              label: p.panchayat_name ?? p.unique_id,
            }))
        );
      })
      .catch(() => setPanchayatOptions([]));
  }, [companyUniqueId, projectId]);

  /* ── apply pending panchayat_id once options are loaded (pending prefill pattern) ── */
  useEffect(() => {
    if (!pendingPanchayatId || panchayatOptions.length === 0) return;
    const match = panchayatOptions.find((o) => o.value === pendingPanchayatId);
    if (match) {
      setFormData((prev) => ({ ...prev, panchayat_id: pendingPanchayatId }));
      setPendingPanchayatId(null);
    }
  }, [pendingPanchayatId, panchayatOptions]);

  /* ── check if selected panchayat already has a leader ── */
  useEffect(() => {
    const pid = formData.panchayat_id;
    if (!pid) {
      setPanchayatTakenBy(null);
      return;
    }

    let cancelled = false;
    setCheckingPanchayat(true);

    panchayatLeaderApi
      .readAll({ params: { panchayat_id: pid } })
      .then((res: any) => {
        if (cancelled) return;
        const rows: any[] = Array.isArray(res) ? res : (res?.results ?? []);
        const existing = rows.find(
          (r) =>
            !r.is_deleted &&
            // on edit: ignore the record we're currently editing
            (!isEdit || r.unique_id !== id)
        );
        setPanchayatTakenBy(
          existing
            ? (existing.leader_name || existing.username || "another leader")
            : null
        );
      })
      .catch(() => { if (!cancelled) setPanchayatTakenBy(null); })
      .finally(() => { if (!cancelled) setCheckingPanchayat(false); });

    return () => { cancelled = true; };
  }, [formData.panchayat_id, isEdit, id]);

  /* ── edit: load existing record ── */
  useEffect(() => {
    if (!isEdit || !id) return;
    setFetching(true);
    panchayatLeaderApi.read(id)
      .then((record: any) => {
        const panchayatId =
          typeof record.panchayat_id === "object"
            ? String(record.panchayat_id?.unique_id ?? "")
            : String(record.panchayat_id ?? "");

        setFormData({
          username: record.username ?? "",
          password: record.password ?? "",
          email: record.email ?? "",
          leader_name: record.leader_name ?? "",
          panchayat_id: "",          // cleared — applied via pending after options load
          is_active: record.is_active ? "1" : "0",
        });

        // Store panchayat_id as pending so it's applied only after options are ready
        if (panchayatId) setPendingPanchayatId(panchayatId);

        /* sync company + project via the hook */
        applyCompanyProjectFromRecord(record as unknown as Record<string, unknown>);
      })
      .catch(() =>
        Swal.fire("Error", "Failed to load panchayat leader details.", "error")
      )
      .finally(() => setFetching(false));
  }, [id, isEdit, applyCompanyProjectFromRecord]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { id: fieldId, value } = e.target;
    setFormData((prev) => ({ ...prev, [fieldId]: value }));
    setFieldErrors((prev) => (prev[fieldId] ? { ...prev, [fieldId]: "" } : prev));
  };

  const handleSelectChange = (field: keyof typeof initialForm, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!companyUniqueId) {
      Swal.fire(
        "Error",
        !loggedInCompanyUniqueId && !isSuperAdmin
          ? "Company is not mapped to this login. Only super admin can choose a company."
          : "Company is required.",
        "error"
      );
      return;
    }

    if (!projectId) {
      Swal.fire("Error", "Project is required.", "error");
      return;
    }

    const schema = buildPanchayatLeaderSchema(isEdit);
    const validation = parseWithSchema(schema, formData);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      const firstError = Object.values(validation.errors)[0];
      Swal.fire("Validation", firstError ?? "Please fill in all required fields.", "warning");
      return;
    }
    setFieldErrors({});

    if (panchayatTakenBy) {
      Swal.fire(
        "Panchayat Already Assigned",
        `This panchayat already has a leader (${panchayatTakenBy}). Each panchayat can have only one leader.`,
        "warning"
      );
      return;
    }

    setSubmitting(true);

    const payload: Record<string, unknown> = {
      username: formData.username.trim(),
      email: formData.email.trim() || null,
      leader_name: formData.leader_name.trim() || null,
      panchayat_id: formData.panchayat_id,
      company_id: companyUniqueId,
      project_id: projectId,
      is_active: formData.is_active === "1",
    };

    if (formData.password.trim()) {
      payload.password = formData.password.trim();
    }

    try {
      if (isEdit && id) {
        await panchayatLeaderApi.update(id, payload);
        Swal.fire("Success", "Panchayat leader updated successfully.", "success");
      } else {
        await panchayatLeaderApi.create(payload);
        Swal.fire("Success", "Panchayat leader created successfully.", "success");
      }
      if (onSaved) onSaved();
      else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
    } catch (error: any) {
      const errData = error?.response?.data;
      const message =
        typeof errData === "string"
          ? errData
          : errData?.errors
            ? Object.entries(errData.errors as Record<string, string[]>)
                .map(([k, v]) => `${k}: ${(v as string[]).join(", ")}`)
                .join("\n")
            : errData?.detail ?? "Failed to save. Please try again.";

      Swal.fire("Save Failed", message, "error");
    } finally {
      setSubmitting(false);
    }
  };

  /* ── company options for display ── */
  const companyOptions = companies.map((c) => ({ value: c.value, label: c.label }));
  const projectOptions = projects.map((p) => ({ value: p.value, label: p.label }));

  const closeForm = () => {
    if (onCancel) onCancel();
    else navigate(LIST_PATH, { state: { companyUniqueId, projectId } });
  };

  const sections = (
    <div className="space-y-3 sm:space-y-4">
      <FormSection
        index={1}
        title={t("admin.panchayat_leader_form.section_organisation", "Organisation")}
        description={t("admin.panchayat_leader_form.section_organisation_desc", "Company, project and the PLB this leader covers")}
        columns={2}
        hasError={Boolean(fieldErrors.panchayat_id || panchayatTakenBy)}
      >
        {/* ── Company ── */}
        <ValidatedField label="Company" htmlFor="company_id" required>
          <Select
            id="company_id"
            value={companyUniqueId}
            onChange={(value) => {
              onCompanyChange(value);
              setFormData((prev) => ({ ...prev, panchayat_id: "" }));
            }}
            options={companyOptions}
            placeholder={
              loggedInCompanyUniqueId
                ? "Company from logged-in profile"
                : isSuperAdmin
                  ? "Select Company"
                  : "Only super admin can select company"
            }
            disabled={
              Boolean(loggedInCompanyUniqueId) ||
              (!isSuperAdmin && !loggedInCompanyUniqueId) ||
              companies.length === 0 ||
              fetching
            }
          />
          {!loggedInCompanyUniqueId && !isSuperAdmin && (
            <p className="mt-1 text-xs text-red-500">
              Company is not mapped to this login.
            </p>
          )}
        </ValidatedField>

        {/* ── Project ── */}
        <ValidatedField label="Project" htmlFor="project_id" required>
          <Select
            id="project_id"
            value={projectId}
            onChange={(value) => {
              setProjectId(value);
              setFormData((prev) => ({ ...prev, panchayat_id: "" }));
            }}
            options={projectOptions}
            placeholder="Select Project"
            disabled={!companyUniqueId || projects.length === 0 || fetching}
          />
          {companyUniqueId && projects.length === 0 && (
            <p className="mt-1 text-xs text-red-500">
              No projects found for this company.
            </p>
          )}
        </ValidatedField>

        {/* ── Panchayat ── */}
        <ValidatedField
          label="PLB (Participating Local Bodies)"
          htmlFor="panchayat_id"
          required
          error={fieldErrors.panchayat_id || undefined}
          shakeSignal={submitAttempts}
          full
        >
          <Select
            id="panchayat_id"
            value={formData.panchayat_id}
            onChange={(v) => {
              handleSelectChange("panchayat_id", v);
              setPanchayatTakenBy(null);
            }}
            options={panchayatOptions}
            placeholder={
              !companyUniqueId || !projectId
                ? "Select company & project first"
                : panchayatOptions.length === 0
                  ? "No PLBs found"
                  : "Select PLB"
            }
            disabled={fetching || !companyUniqueId || !projectId}
          />
          {checkingPanchayat && (
            <p className="mt-1 text-xs text-gray-400">Checking availability…</p>
          )}
          {!checkingPanchayat && panchayatTakenBy && (
            <p className="mt-1 text-xs font-medium text-red-600 flex items-center gap-1">
              <span>⚠</span>
              This PLB already has a leader —{" "}
              <span className="font-semibold">{panchayatTakenBy}</span>.
              Each PLB can have only one leader.
            </p>
          )}
          {!checkingPanchayat && formData.panchayat_id && !panchayatTakenBy && (
            <p className="mt-1 text-xs text-success-600 flex items-center gap-1">
              <span>✓</span> PLB is available
            </p>
          )}
        </ValidatedField>
      </FormSection>

      <FormSection
        index={2}
        title={t("admin.panchayat_leader_form.section_login", "Leader & login")}
        description={t("admin.panchayat_leader_form.section_login_desc", "Name, contact, login credentials and status")}
        columns={2}
        hasError={Boolean(fieldErrors.username || fieldErrors.email || fieldErrors.password)}
      >
        {/* ── Leader Name ── */}
        <ValidatedField label="Leader Name" htmlFor="leader_name">
          <Input
            id="leader_name"
            value={formData.leader_name}
            onChange={handleInputChange}
            placeholder="Full name of the leader"
            disabled={fetching}
          />
        </ValidatedField>

        {/* ── Username ── */}
        <ValidatedField
          label="Username"
          htmlFor="username"
          required
          error={fieldErrors.username || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            id="username"
            value={formData.username}
            onChange={handleInputChange}
            placeholder="Login username"
            disabled={fetching}
            required
          />
        </ValidatedField>

        {/* ── Email ── */}
        <ValidatedField
          label="Email"
          htmlFor="email"
          error={fieldErrors.email || undefined}
          shakeSignal={submitAttempts}
        >
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={handleInputChange}
            placeholder="Contact email (optional)"
            disabled={fetching}
          />
        </ValidatedField>

        {/* ── Password ── */}
        <ValidatedField
          label="Password"
          htmlFor="password"
          required={!isEdit}
          error={fieldErrors.password || undefined}
          shakeSignal={submitAttempts}
        >
          <PasswordInput
            id="password"
            label=""
            value={formData.password}
            onChange={handleInputChange}
            placeholder={isEdit ? "Enter new password to change" : "Set login password"}
          />
        </ValidatedField>

        {/* ── Status ── */}
        <ValidatedField label="Status" htmlFor="is_active">
          <Select
            id="is_active"
            value={formData.is_active}
            onChange={(v) => handleSelectChange("is_active", v)}
            options={activeOptions}
            placeholder="Select status"
          />
        </ValidatedField>
      </FormSection>
    </div>
  );

  const actions = (
    <>
      <Button type="button" variant="outline" onClick={closeForm} className="rounded-lg">
        Cancel
      </Button>
      <Button
        type="submit"
        disabled={submitting || fetching || checkingPanchayat || Boolean(panchayatTakenBy)}
        className="rounded-lg"
      >
        {submitting ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <Check className="h-4 w-4" aria-hidden />
        )}
        {submitting
          ? isEdit ? "Updating…" : "Saving…"
          : isEdit ? "Update" : "Save"}
      </Button>
    </>
  );

  const title = isEdit ? "Edit PLB Leader" : "Add PLB Leader";
  const description = "Manage login credentials for a PLB (Participating Local Bodies) leader.";

  if (isDrawer) {
    return (
      <FormDrawer
        open={open}
        onOpenChange={(next) => {
          if (!next) closeForm();
        }}
        title={title}
        description={description}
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
      <ComponentCard title={title} desc={description}>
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
