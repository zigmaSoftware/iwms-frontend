import { useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

/**
 * Props shared by every Add/Edit form that can open either as its routed page
 * or as the right-hand sheet (FormDrawer) from its list.
 */
export type DrawerFormProps = {
  /** "page" (default) = the routed new/edit screens; "drawer" = the sheet. */
  variant?: "page" | "drawer";
  /** Drawer only: whether the sheet is open (stays mounted for the close animation). */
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

type RouteState = { companyUniqueId?: string; projectId?: string } & Record<string, unknown>;

/**
 * Where a form's id and company/project come from, and what Save / Cancel do,
 * in both modes: the URL + route state and navigation on the page; the props
 * and onSaved / onCancel in the sheet.
 */
export function useDrawerForm(props: DrawerFormProps, listPath: string) {
  const { variant = "page", recordId, initialCompanyId, initialProjectId, onCancel, onSaved } = props;
  const isDrawer = variant === "drawer";
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const id = isDrawer ? (recordId ?? undefined) : params.id;
  const pageState = location.state as RouteState | null;
  // Memoised: a fresh object each render would re-run selection effects.
  const routeState = useMemo<RouteState | null>(
    () =>
      isDrawer
        ? { companyUniqueId: initialCompanyId ?? undefined, projectId: initialProjectId ?? undefined }
        : pageState,
    [isDrawer, initialCompanyId, initialProjectId, pageState],
  );

  /** After a successful save. */
  const finish = (state?: unknown) => {
    if (isDrawer && onSaved) onSaved();
    else navigate(listPath, state === undefined ? undefined : { state });
  };
  /** Cancel / ✕ / Back. */
  const cancel = (state?: unknown) => {
    if (isDrawer && onCancel) onCancel();
    else navigate(listPath, state === undefined ? undefined : { state });
  };

  return { isDrawer, open: props.open ?? true, id, isEdit: Boolean(id), routeState, finish, cancel };
}
