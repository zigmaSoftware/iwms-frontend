import type {
  ApiUserScreen,
  MainScreen,
  Option,
  PermissionType,
  UserScreenAction,
  UserScreenColumnRecord,
} from "./types";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Swal from "@/lib/notify";
import { confirmDeleteWithReason, withDeleteReason } from "@/utils/deleteReason";

import ComponentCard from "@/components/common/ComponentCard";
import { FormDrawer, useDrawerForm, type DrawerFormProps } from "@/components/common/kit";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useTranslation } from "react-i18next";

import { getEncryptedRoute } from "@/utils/routeCache";
import { createCrudRoutePaths } from "@/utils/routePaths";
import {
  createColumnPermission,
  updateColumnPermission,
} from "@/helpers/admin/columnPermissionService";
import { useCompanyProjectSelection } from "@/hooks/useCompanyProjectSelection";
import { adminApi } from "@/helpers/admin/registry";
import { api } from "@/api";
import PermissionSection, { type PermissionSectionData } from "./PermissionSection";
import { userScreenPermissionSchema } from "@/schemas/superadmin/screenManagement/userScreenPermission.schema";
import { parseWithSchema, type FieldErrors } from "@/schemas/shared/parseFormErrors";
import { FormSection, ValidatedField } from "@/components/common/kit";
import { Check } from "lucide-react";
import { PageLoader } from "@/components/ui/PageLoader";

const { encAdmins, encUserScreenPermission } = getEncryptedRoute();
const { listPath: ENC_LIST_PATH } = createCrudRoutePaths(
  encAdmins,
  encUserScreenPermission,
);

/** Green lock: primary key, foreign key, or any field whose name ends with _id */
const isLockedColumn = (col: UserScreenColumnRecord): boolean =>
  col.is_primary_key ||
  col.is_foreign_key ||
  col.field_name === "unique_id" ||
  col.field_name.endsWith("_id");

const toId = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  return String(value).trim();
};

const capitalize = (value: string): string =>
  value
    .split(" ")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part))
    .join(" ");

const uniqueIds = (values: unknown[]): string[] => {
  const seen = new Set<string>();
  const normalized: string[] = [];

  values.forEach((value) => {
    const id = toId(value);
    if (!id || seen.has(id)) return;
    seen.add(id);
    normalized.push(id);
  });

  return normalized;
};

const firstErrorMessage = (value: unknown): string | undefined => {
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  if (typeof value === "string") {
    return value;
  }
  return undefined;
};

const getErrorStatus = (err: unknown): number | null =>
  (err as { response?: { status?: number } })?.response?.status ?? null;

const PERMISSION_TYPE_OPTIONS: Array<{ value: PermissionType; label: string }> = [
  { value: "screen", label: "Screen Permission" },
  { value: "field", label: "Field Permission" },
];

/** Radix Select can't hold an empty-string value, so the "no project" choice
 * (company-wide permission) uses this sentinel and is translated back to ""
 * wherever projectId state is set. */
const COMPANY_WIDE_VALUE = "__company_wide__";

export default function UserScreenPermissionForm(
  props: DrawerFormProps & {
    /** Drawer only: "screen" | "field" (the routed page reads ?permission_type=). */
    initialPermissionType?: string | null;
  } = {},
) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const params = useParams();
  // Page (routed) or right-hand sheet (from the list): same form either way.
  const drawerForm = useDrawerForm(props, ENC_LIST_PATH);
  const { isDrawer } = drawerForm;
  const { onCancel } = props;
  /** Leave without saving (Cancel, access denied). */
  const exitToList = useCallback(() => {
    if (isDrawer && onCancel) onCancel();
    else navigate(ENC_LIST_PATH);
  }, [isDrawer, navigate, onCancel]);

  // In the sheet the record (project id, "none" = company-wide), company and
  // permission type come from props instead of the URL.
  const routeProjectId = isDrawer ? (props.recordId ?? undefined) : params.id;
  // "none" is the sentinel used for company-wide (no-project) permissions,
  // since a URL path segment can't be empty.
  const isCompanyWideRoute = routeProjectId === "none";
  const companyIdFromQuery = isDrawer
    ? (props.initialCompanyId ?? "")
    : (searchParams.get("company_unique_id") ?? "");
  const permissionTypeFromQuery = isDrawer
    ? (props.initialPermissionType ?? "")
    : (searchParams.get("permission_type") ?? "");
  const isEdit = Boolean(routeProjectId);
  const routeState = drawerForm.routeState;

  const {
    companyUniqueId,
    projectId,
    projects,
    companies,
    isSuperAdmin,
    loggedInCompanyUniqueId,
    onCompanyChange,
    setProjectId,
  } = useCompanyProjectSelection({
    isEdit,
    initialCompanyId: routeState?.companyUniqueId ?? companyIdFromQuery,
    initialProjectId: isCompanyWideRoute
      ? ""
      : routeState?.projectId ?? (isEdit ? String(routeProjectId) : undefined),
    // Blank projectId is a valid, meaningful choice here (company-wide
    // permission) — don't let the hook auto-select the first project.
    defaultToAll: true,
  });

  const [permissionType, setPermissionType] = useState<PermissionType>(() =>
    permissionTypeFromQuery === "field" ? "field" : "screen"
  );
  const [mainScreenIds, setMainScreenIds] = useState<string[]>([]);
  const [addSectionValue, setAddSectionValue] = useState("");
  const [loadingExistingSections, setLoadingExistingSections] = useState(isEdit);

  const [mainScreens, setMainScreens] = useState<Option[]>([]);
  const [allUserScreens, setAllUserScreens] = useState<ApiUserScreen[]>([]);
  const [actions, setActions] = useState<Option[]>([]);

  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitAttempts, setSubmitAttempts] = useState(0);

  const sectionDataRef = useRef<Record<string, PermissionSectionData>>({});
  // Snapshot of mainScreenIds as loaded from the backend (edit mode), so we can
  // diff against the current mainScreenIds on submit and delete any sections
  // the user removed — otherwise a removed section is simply never re-sent and
  // its old DB rows stay untouched, reappearing on the next load.
  const loadedMainScreenIdsRef = useRef<string[]>([]);

  const effectiveCompanyId = companyIdFromQuery || companyUniqueId;
  const effectiveProjectId = isEdit
    ? (isCompanyWideRoute ? "" : String(routeProjectId))
    : projectId;
  // A blank project means "company-wide" — the permission applies to the
  // company as a whole rather than to a specific project. The "none" sentinel
  // is only used at the API-path level (see effectiveProjectIdParam below).
  const hasProjectScope = Boolean(effectiveCompanyId);
  const effectiveProjectIdParam = effectiveProjectId || "none";

  const isEditContextLocked = isEdit && Boolean(companyIdFromQuery);
  const isCompanyLocked =
    Boolean(loggedInCompanyUniqueId) ||
    Boolean(companyIdFromQuery) ||
    isEditContextLocked;
  const selectedCompanyLabel =
    companies.find((company) => company.value === companyUniqueId)?.label ||
    companyUniqueId;
  const companyOptions =
    isCompanyLocked && companyUniqueId
      ? [{ value: companyUniqueId, label: selectedCompanyLabel }]
      : companies;

  useEffect(() => {
    let cancelled = false;

    const fetchAll = async () => {
      try {
        const [mainScreensRes, userScreensRes, userScreenActionsRes] = await Promise.allSettled([
          adminApi.mainScreens.readAll(),
          adminApi.userScreens.readAll(),
          adminApi.userScreenActions.readAll(),
        ]);

        if (cancelled) return;

        const mainScreensData = mainScreensRes.status === "fulfilled" ? (mainScreensRes.value as any[]) : [];
        const userScreensData = userScreensRes.status === "fulfilled" ? (userScreensRes.value as any[]) : [];
        const userScreenActionsData = userScreenActionsRes.status === "fulfilled" ? (userScreenActionsRes.value as any[]) : [];

        const firstError =
          (mainScreensRes.status === "rejected" ? mainScreensRes.reason : null) ??
          (userScreensRes.status === "rejected" ? userScreensRes.reason : null) ??
          (userScreenActionsRes.status === "rejected" ? userScreenActionsRes.reason : null);

        if (firstError) {
          if (getErrorStatus(firstError) === 403) {
            Swal.fire({
              icon: "error",
              title: t("common.access_denied"),
              text: t("common.no_permission"),
              confirmButtonText: t("common.ok"),
            }).then(() => exitToList());
            return;
          }
          Swal.fire(t("common.error"), t("common.load_failed"), "error");
        }

        setMainScreens(
          mainScreensData.map((x: MainScreen) => ({
            value: toId(x.unique_id),
            label: String(x.mainscreen_label || x.mainscreen_name || ""),
          }))
        );

        setAllUserScreens(Array.isArray(userScreensData) ? (userScreensData as ApiUserScreen[]) : []);

        setActions(
          userScreenActionsData.map((x: UserScreenAction) => ({
            value: toId(x.unique_id),
            label: String(x.action_name ?? ""),
          }))
        );
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };

    fetchAll();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!companyIdFromQuery || companyUniqueId === companyIdFromQuery) return;
    onCompanyChange(companyIdFromQuery);
  }, [companyIdFromQuery, companyUniqueId, onCompanyChange]);

  useEffect(() => {
    if (!isEdit || !routeProjectId || isCompanyWideRoute) return;
    if (projectId !== String(routeProjectId)) {
      setProjectId(String(routeProjectId));
      sectionDataRef.current = {};
      setMainScreenIds([]);
      loadedMainScreenIdsRef.current = [];
    }
  }, [isEdit, routeProjectId, isCompanyWideRoute, projectId, setProjectId]);

  useEffect(() => {
    if (!isEdit || !hasProjectScope) return;
    let cancelled = false;
    setLoadingExistingSections(true);

    adminApi.companyWiseScreenPermissions
      .readAll({
        params: {
          company_id: effectiveCompanyId,
          project_id: effectiveProjectIdParam,
          permission_type: permissionType,
          limit: 6000,
          offset: 0,
        },
      })
      .then((rows: any) => {
        if (cancelled) return;
        const ids = uniqueIds(
          (Array.isArray(rows) ? rows : []).map((r: any) => r.mainscreen_id)
        );
        sectionDataRef.current = {};
        loadedMainScreenIdsRef.current = ids;
        setMainScreenIds(ids);
      })
      .catch(() => {
        // Non-fatal: user can still add main screens manually.
      })
      .finally(() => {
        if (!cancelled) setLoadingExistingSections(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEdit, hasProjectScope, effectiveCompanyId, effectiveProjectIdParam, permissionType]);

  const availableMainScreens = useMemo(
    () => mainScreens.filter((opt) => !mainScreenIds.includes(opt.value)),
    [mainScreens, mainScreenIds]
  );

  const resetSections = () => {
    sectionDataRef.current = {};
    setMainScreenIds([]);
    setAddSectionValue("");
  };

  const handleAddSection = (nextMainScreenId: string) => {
    if (!nextMainScreenId || mainScreenIds.includes(nextMainScreenId)) return;
    setMainScreenIds((prev) => [...prev, nextMainScreenId]);
    setAddSectionValue("");
    setFieldErrors((prev) => ({ ...prev, mainScreenIds: "" }));
  };

  const handleRemoveSection = (targetMainScreenId: string) => {
    setMainScreenIds((prev) => prev.filter((id) => id !== targetMainScreenId));
    delete sectionDataRef.current[targetMainScreenId];
  };

  const handleSectionDataChange = useCallback(
    (id: string, data: PermissionSectionData) => {
      sectionDataRef.current[id] = data;
    },
    []
  );

  const handleAccessDenied = useCallback(() => {
    Swal.fire({
      icon: "error",
      title: t("common.access_denied"),
      text: t("common.no_permission"),
      confirmButtonText: t("common.ok"),
    }).then(() => exitToList());
  }, [exitToList, t]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const validation = parseWithSchema(userScreenPermissionSchema, {
      permissionType,
      mainScreenIds,
    });
    if (!validation.success) {
      setFieldErrors(validation.errors);
      setSubmitAttempts((count) => count + 1);
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }
    setFieldErrors({});

    if (!effectiveCompanyId) {
      Swal.fire(t("common.warning"), t("common.missing_fields"), "warning");
      return;
    }

    const missingScreens = mainScreenIds.some(
      (id) => (sectionDataRef.current[id]?.screenMatrix.length ?? 0) === 0
    );
    if (missingScreens) {
      Swal.fire(
        t("common.warning"),
        t("admin.user_screen_permission.no_screens"),
        "warning"
      );
      return;
    }

    const validActionIds = new Set(
      actions.map((item) => toId(item.value)).filter(Boolean)
    );

    setLoading(true);

    try {
      const actionPath = `bulk-sync-multi-project/${effectiveProjectIdParam}`;

      // Sections present when the form loaded but removed by the user before
      // save must be explicitly deleted server-side — they're simply skipped
      // by the sync loop below, which would otherwise leave their old rows
      // untouched in the DB and have them reappear on the next load.
      const currentIds = new Set(mainScreenIds);
      const removedMainScreenIds = loadedMainScreenIdsRef.current.filter(
        (id) => !currentIds.has(id)
      );
      // Ask for the backend-required delete reason only when something will
      // be deleted. Returning here still runs the finally block (resets loading).
      const deleteReason =
        removedMainScreenIds.length > 0
          ? await confirmDeleteWithReason({
              title: "Remove main screen permissions?",
              text: "Saving will permanently delete the permissions of the main screens you removed from this form.",
            })
          : "";
      if (deleteReason === null) return;
      for (const removedMainScreenId of removedMainScreenIds) {
        await api.delete(
          `/screen-managements/companywisescreenpermissions/delete-by-project/${effectiveProjectIdParam}/`,
          withDeleteReason(deleteReason, {
            params: {
              company_id: effectiveCompanyId,
              mainscreen_id: removedMainScreenId,
              permission_type: permissionType,
            },
          })
        );
      }

      for (const mainScreenId of mainScreenIds) {
        const sectionData = sectionDataRef.current[mainScreenId];
        if (!sectionData) continue;

        const normalizedScreens = sectionData.screenMatrix
          .map((screen) => {
            const base: Record<string, unknown> = {
              userScreenId: toId(screen.userscreen_id),
              actionIds: uniqueIds(screen.actions).filter(
                (actionId) =>
                  validActionIds.size === 0 || validActionIds.has(actionId)
              ),
            };
            if (
              permissionType === "field" &&
              sectionData.screenColumns[screen.userscreen_id] !== undefined
            ) {
              const lockedIds = sectionData.screenColumns[screen.userscreen_id]
                .filter(isLockedColumn)
                .map((c) => c.unique_id);
              base.columnIds = uniqueIds([...lockedIds, ...screen.columnIds]);
            }
            return base;
          })
          .filter((screen) => Boolean(screen.userScreenId));

        const payload = {
          companyId: effectiveCompanyId,
          projectId: effectiveProjectId,
          permissionType,
          mainScreenId,
          description: sectionData.description.trim(),
          userScreens: normalizedScreens,
        };

        await adminApi.companyWiseScreenPermissions.action(actionPath, payload);
      }

      if (permissionType === "field") {
        const colSyncTasks: Promise<unknown>[] = [];
        mainScreenIds.forEach((mainScreenId) => {
          const sectionData = sectionDataRef.current[mainScreenId];
          if (!sectionData) return;

          sectionData.screenMatrix.forEach((screen) => {
            const availableCols = sectionData.screenColumns[screen.userscreen_id];
            if (!availableCols) return;

            const permIds = sectionData.columnPermissionIds[screen.userscreen_id] ?? {};

            availableCols.forEach((col) => {
              const permId = permIds[col.unique_id] ?? null;
              const isChecked = screen.columnIds.includes(col.unique_id);

              if (permId) {
                colSyncTasks.push(updateColumnPermission(permId, { is_active: isChecked }));
              } else if (isChecked) {
                colSyncTasks.push(
                  createColumnPermission({
                    userscreen_id: screen.userscreen_id,
                    column_id: col.unique_id,
                    project_id: effectiveProjectId,
                    company_id: effectiveCompanyId,
                    is_active: true,
                  })
                );
              }
            });
          });
        });

        await Promise.all(colSyncTasks);
      }

      Swal.fire(
        t("common.success"),
        isEdit ? t("common.updated_success") : t("common.added_success"),
        "success"
      );

      drawerForm.finish({ companyUniqueId: effectiveCompanyId, projectId: effectiveProjectId });
    } catch (err: unknown) {
      if (getErrorStatus(err) === 403) {
        Swal.fire({
          icon: "error",
          title: t("common.access_denied"),
          text: t("common.no_permission"),
          confirmButtonText: t("common.ok"),
        });
        return;
      }

      const errorData =
        (err as { response?: { data?: Record<string, unknown> } })?.response
          ?.data ?? {};

      Swal.fire(
        t("common.save_failed"),
        firstErrorMessage(errorData.detail) ||
          firstErrorMessage(errorData.company_id) ||
          firstErrorMessage(errorData.companyId) ||
          firstErrorMessage(errorData.project_id) ||
          firstErrorMessage(errorData.projectId) ||
          firstErrorMessage(errorData.mainscreen_id) ||
          firstErrorMessage(errorData.mainScreenId) ||
          firstErrorMessage(errorData.screens) ||
          firstErrorMessage(errorData.userScreens) ||
          firstErrorMessage((errorData as any).columnIds) ||
          t("common.save_failed_desc"),
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  const title = isEdit
    ? t("common.edit_item", { item: t("admin.user_screen_permission.permission_label") })
    : t("common.add_item", { item: t("admin.user_screen_permission.permission_label") });

  if (loadingData) {
    // The sheet opens straight away with placeholders; the page keeps its loader.
    return isDrawer ? (
      <FormDrawer
        open={drawerForm.open}
        onOpenChange={(next) => {
          if (!next) exitToList();
        }}
        title={title}
        width="xl"
      >
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
          ))}
        </div>
      </FormDrawer>
    ) : (
      <PageLoader />
    );
  }

  const formBody = (
      <form onSubmit={handleSubmit} noValidate>
        <div className="space-y-3 sm:space-y-4">
        <FormSection
          index={1}
          title={t("admin.user_screen_permission.section_scope", "Scope")}
          description={t(
            "admin.user_screen_permission.section_scope_desc",
            "The company, project (or company-wide) and kind of permission being granted.",
          )}
          columns={3}
          hasError={Boolean(fieldErrors.permissionType)}
        >
          <ValidatedField label={t("admin.nav.company")} required>
            <Select
              value={companyUniqueId}
              onValueChange={(value) => {
                onCompanyChange(value);
                resetSections();
              }}
              disabled={
                isCompanyLocked ||
                (!isSuperAdmin && !loggedInCompanyUniqueId) ||
                companyOptions.length === 0
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder={t("common.select_item_placeholder", {
                    item: t("admin.nav.company"),
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                {companyOptions.map((company) => (
                  <SelectItem key={company.value} value={company.value}>
                    {company.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>

          <ValidatedField label={t("admin.nav.project")}>
            <Select
              value={projectId || COMPANY_WIDE_VALUE}
              onValueChange={(value) => {
                setProjectId(value === COMPANY_WIDE_VALUE ? "" : value);
                if (!isEdit) resetSections();
              }}
              disabled={isEdit || !companyUniqueId}
            >
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder={t("common.select_item_placeholder", {
                    item: t("admin.nav.project"),
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={COMPANY_WIDE_VALUE}>
                  {t("admin.user_screen_permission.company_wide")}
                </SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.value} value={project.value}>
                    {project.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>

          <ValidatedField
            label={t("admin.user_screen_permission.permission_type", "Permission Type")}
            required
            error={fieldErrors.permissionType || undefined}
            shakeSignal={submitAttempts}
          >
            <Select
              value={permissionType}
              onValueChange={(value) => {
                setPermissionType(value as PermissionType);
                setFieldErrors((prev) => ({ ...prev, permissionType: "" }));
                if (!isEdit) resetSections();
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select Permission Type" />
              </SelectTrigger>
              <SelectContent>
                {PERMISSION_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {capitalize(opt.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </ValidatedField>
        </FormSection>

        <FormSection
          index={2}
          title={t("admin.user_screen_permission.section_screens", "Screens & actions")}
          description={t(
            "admin.user_screen_permission.section_screens_desc",
            "Add a main screen, then tick the screens and actions it grants.",
          )}
          columns={1}
          hasError={Boolean(fieldErrors.mainScreenIds)}
          aside={
            mainScreenIds.length > 0 ? (
              <span className="text-xs font-semibold text-gray-500">
                {t("admin.user_screen_permission.main_screens_count", { count: mainScreenIds.length })}
              </span>
            ) : undefined
          }
        >
        {isEdit && loadingExistingSections && (
          <div className="rounded-lg border border-dashed border-border bg-gray-50 p-8 text-center text-gray-500 dark:bg-white/[0.03]">
            {t("admin.user_screen_permission.loading_message")}
          </div>
        )}

        {!(isEdit && loadingExistingSections) && mainScreenIds.length === 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ValidatedField
              label={t("admin.nav.main_screen")}
              required
              error={fieldErrors.mainScreenIds || undefined}
              shakeSignal={submitAttempts}
            >
              <Select
                value={addSectionValue}
                onValueChange={handleAddSection}
                disabled={!hasProjectScope}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={t("common.select_item_placeholder", {
                      item: t("admin.nav.main_screen"),
                    })}
                  />
                </SelectTrigger>
                <SelectContent>
                  {mainScreens.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {capitalize(opt.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ValidatedField>
          </div>
        )}

        {!(isEdit && loadingExistingSections) && mainScreenIds.map((id) => (
          <PermissionSection
            key={id}
            mainScreenId={id}
            mainScreenLabel={
              mainScreens.find((opt) => opt.value === id)?.label
                ? capitalize(mainScreens.find((opt) => opt.value === id)!.label)
                : id
            }
            permissionType={permissionType}
            companyId={effectiveCompanyId}
            projectId={effectiveProjectIdParam}
            hasScope={hasProjectScope}
            allUserScreens={allUserScreens}
            actions={actions}
            canRemove
            onRemove={() => handleRemoveSection(id)}
            onDataChange={handleSectionDataChange}
            onAccessDenied={handleAccessDenied}
          />
        ))}

        {!(isEdit && loadingExistingSections) && mainScreenIds.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ValidatedField label={t("admin.user_screen_permission.add_another_main_screen")}>
              <Select
                value={addSectionValue}
                onValueChange={handleAddSection}
                disabled={!hasProjectScope || availableMainScreens.length === 0}
              >
                <SelectTrigger className="w-full">
                  <SelectValue
                    placeholder={
                      availableMainScreens.length === 0
                        ? t("admin.user_screen_permission.all_main_screens_added")
                        : t("common.select_item_placeholder", {
                            item: t("admin.nav.main_screen"),
                          })
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {availableMainScreens.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {capitalize(opt.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ValidatedField>
          </div>
        )}
        </FormSection>
        </div>

        {/* Sticky on phones so Save is always reachable */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 dark:border-white/10 dark:bg-transparent [&>*]:w-full sm:[&>*]:w-auto">
          <Button
            type="button"
            variant="outline"
            className="rounded-lg"
            onClick={exitToList}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            className="rounded-lg"
            disabled={
              loading ||
              !hasProjectScope ||
              mainScreenIds.length === 0 ||
              (isEdit && loadingExistingSections)
            }
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
            ) : (
              <Check className="h-4 w-4" aria-hidden />
            )}
            {loading
              ? t("common.saving")
              : isEdit
              ? t("common.update")
              : t("common.save")}
          </Button>
        </div>
      </form>
  );

  if (isDrawer) {
    return (
      <FormDrawer
        open={drawerForm.open}
        onOpenChange={(next) => {
          if (!next) exitToList();
        }}
        title={title}
        description={t("admin.user_screen_permission.drawer_desc", "Pick the scope, then tick the screens and actions to grant.")}
        width="xl"
      >
        {formBody}
      </FormDrawer>
    );
  }

  return <ComponentCard title={title}>{formBody}</ComponentCard>;
}
