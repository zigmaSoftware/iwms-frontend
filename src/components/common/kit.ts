/**
 * UI redesign kit (see UI_REDESIGN_PLAN.md). Import list-page building
 * blocks from here:
 *
 *   import { ExpandableDataTable, StatCard, StatGrid, ... } from "@/components/common/kit";
 *
 * Toasts keep going through `Notify.fire(...)` (lib/notify.ts) and delete
 * confirmations through `confirmDeleteWithReason` (utils/deleteReason.ts);
 * both are restyled in place, so they're not re-exported here.
 */
export { ExpandableDataTable, type DetailField, type ExpandableDataTableProps } from "./ExpandableDataTable";
export { ColumnVisibilityMenu } from "./ColumnVisibilityMenu";
export { StatCard, StatGrid, type StatCardProps, type StatTone } from "./StatCard";
export { StatusBadge, type StatusBadgeTone } from "./StatusBadge";
export { FormDrawer, type FormDrawerProps } from "./FormDrawer";
export { FormSection, type FormSectionProps } from "./FormSection";
export { ValidatedField, type ValidatedFieldProps } from "./ValidatedField";
export { NotificationBell } from "./NotificationBell";
export { ListPageHeader } from "./ListPageHeader";
export { useColumnVisibility, type ColumnOption } from "@/hooks/useColumnVisibility";
export { useShake } from "@/hooks/useShake";
export { PageHeader, ExportSlot, AddButton } from "./PageHeader";
export { useDrawerForm, type DrawerFormProps } from "@/hooks/useDrawerForm";
export { useFormDrawerState } from "@/hooks/useFormDrawerState";
