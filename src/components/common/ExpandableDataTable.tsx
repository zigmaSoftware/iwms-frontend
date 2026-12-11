import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { Column, type ColumnBodyOptions, type ColumnProps } from "primereact/column";
import type { DataTableRowClassNameOptions } from "primereact/datatable";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  DataTable,
  type SafeDataTableProps,
  type SafeTableRow,
} from "@/components/common/SafeDataTable";
import {
  ColumnMenuView,
  ColumnVisibilityMenu,
  type ColumnMenuItem,
} from "@/components/common/ColumnVisibilityMenu";
import type { ColumnVisibilityState } from "@/hooks/useColumnVisibility";
import { cn } from "@/lib/utils";
import { useAnimationOn } from "@/utils/accessibilityPrefs";

/**
 * One field in a row's expand panel. Fields whose `hidden` is true (e.g.
 * permission-hidden via useFieldVisibility, or already shown as a visible
 * column) are skipped.
 */
export type DetailField<T> = {
  key: string;
  label: ReactNode;
  value: (row: T) => ReactNode;
  /** Groups render under their own small heading, in first-seen order. */
  group?: string;
  tone?: "default" | "warn" | "danger" | "muted";
  /** Span the whole panel width (long text, lists, maps). */
  full?: boolean;
  hidden?: boolean;
  /** Record field this detail shows (informational). */
  field?: string;
};

export type ExpandableDataTableProps<T extends SafeTableRow> = SafeDataTableProps<T[]> & {
  detailFields?: DetailField<T>[] | ((row: T) => DetailField<T>[]);
  /** Fully custom panel body; rendered after detailFields when both given. */
  renderDetail?: (row: T) => ReactNode;
  /** Action strip at the bottom of the panel (buttons/links). */
  detailFooter?: (row: T) => ReactNode;
  /** Return false to hide the chevron for a row. */
  canExpand?: (row: T) => boolean;
  /**
   * Every rendered column is listed in the toolbar's Columns menu (S.No and
   * Actions stay locked); an unticked column leaves the row and shows in the
   * expand panel. On by default; the choice is remembered per page under
   * `columnsStorageKey` (defaults to the route path).
   */
  autoColumns?: boolean;
  columnsStorageKey?: string;
};

/* ── Columns menu helpers ─────────────────────────────────────────────── */

/** Plain text of a header node ("Status", t(...) strings, <span>…</span>). */
const nodeText = (node: ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join(" ").trim();
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return "";
};

const norm = (text: string) => text.trim().toLowerCase();

/** S.No / # / Actions / header-less columns are never hideable. */
const isLockedLabel = (label: string) =>
  !label || /^(s\.?\s*no\.?|#|sl\.?\s*no\.?)$/i.test(label.trim()) || /^actions?$/i.test(label.trim());

/** Finds a page's own <ColumnVisibilityMenu state=…/> in toolbarExtras. */
function splitExtras(node: ReactNode): { pageState: ColumnVisibilityState | null; rest: ReactNode } {
  let pageState: ColumnVisibilityState | null = null;
  const walk = (child: ReactNode): ReactNode => {
    if (!isValidElement(child)) return child;
    if (child.type === ColumnVisibilityMenu) {
      pageState = (child.props as { state: ColumnVisibilityState }).state;
      return null;
    }
    if (child.type === Fragment) {
      const kids = Children.toArray((child.props as { children?: ReactNode }).children).map(walk);
      return <Fragment>{kids}</Fragment>;
    }
    return child;
  };
  const rest = walk(node);
  return { pageState, rest };
}

const readHidden = (key: string): string[] => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
};

/** A column's cell content for one row, reused in the expand panel. */
function renderCell<T>(column: ReactElement<ColumnProps>, row: T): ReactNode {
  const { body, field } = column.props;
  if (typeof body === "function") {
    const options = { rowIndex: 0, field: field ?? "", column: { props: column.props }, props: column.props } as unknown as ColumnBodyOptions;
    return (body as (data: T, opts: ColumnBodyOptions) => ReactNode)(row, options);
  }
  if (body !== undefined) return body as ReactNode;
  if (typeof field === "string") {
    const value = field.split(".").reduce<unknown>((obj, part) => (obj as Record<string, unknown> | undefined)?.[part], row);
    return value === null || value === undefined ? "" : String(value);
  }
  return null;
}

const TONE_CLASS: Record<NonNullable<DetailField<unknown>["tone"]>, string> = {
  default: "text-gray-900 dark:text-gray-100",
  warn: "text-amber-700 dark:text-amber-300",
  danger: "text-red-600 dark:text-red-400",
  muted: "font-medium text-gray-400 dark:text-gray-500",
};

const isEmpty = (value: ReactNode) =>
  value === null || value === undefined || value === "" || value === false;

/** Narrowest a detail cell may get before the grid drops a column (phones: 130). */
const DETAIL_MIN_COL = 170;
const DETAIL_MIN_COL_NARROW = 130;
const DETAIL_GAP_X = 24;

/**
 * Balanced column count: as many columns as fit, then spread the fields
 * evenly over the rows that needs (9 fields with room for 7 → 5 + 4, not
 * 7 + 2), so every row is (nearly) full and the panel width is used.
 */
function balancedColumns(width: number, count: number) {
  if (count <= 0 || width <= 0) return 1;
  const minCol = width < 640 ? DETAIL_MIN_COL_NARROW : DETAIL_MIN_COL;
  const fit = Math.max(1, Math.floor((width + DETAIL_GAP_X) / (minCol + DETAIL_GAP_X)));
  const rows = Math.ceil(count / fit);
  return Math.max(1, Math.ceil(count / rows));
}

function DetailGrid<T>({ fields, row }: { fields: DetailField<T>[]; row: T }) {
  // One flat grid. Fields keep their order (`group` only keeps a group
  // together); long full-width fields (remarks, notes…) go last so they
  // never break a row in the middle and leave the rest of it empty.
  const ordered = useMemo(() => {
    const groups = new Map<string, DetailField<T>[]>();
    fields.forEach((field) => {
      const key = field.group ?? "";
      groups.set(key, [...(groups.get(key) ?? []), field]);
    });
    const flat = [...groups.values()].flat();
    return [...flat.filter((field) => !field.full), ...flat.filter((field) => field.full)];
  }, [fields]);

  const gridRef = useRef<HTMLDListElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = gridRef.current;
    if (!node) return;
    const update = () => setWidth(node.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const inlineCount = ordered.filter((field) => !field.full).length;
  const columns = balancedColumns(width, inlineCount);

  return (
    <dl
      ref={gridRef}
      className="grid gap-x-6 gap-y-4"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {ordered.map((field) => {
        const value = field.value(row);
        const empty = isEmpty(value);
        return (
          <div key={field.key} className={cn("min-w-0", field.full && "col-span-full")}>
            <dt className="mb-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-gray-400 dark:text-gray-500">
              {field.label}
            </dt>
            <dd
              className={cn(
                "break-words text-[13px] font-semibold",
                TONE_CLASS[empty ? "muted" : (field.tone ?? "default")],
              )}
            >
              {empty ? "—" : value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * ExpandableDataTable
 * ===================
 * SafeDataTable plus a leading chevron that expands one row at a time into a
 * detail panel. Show 5–6 priority columns as children and move every other
 * field into `detailFields`, so the table never scrolls sideways (it fits
 * the page width by default). All SafeDataTable props pass through.
 */
export function ExpandableDataTable<T extends SafeTableRow>(props: ExpandableDataTableProps<T>) {
  const {
    detailFields,
    renderDetail,
    detailFooter,
    canExpand,
    autoColumns = true,
    columnsStorageKey,
    toolbarExtras,
    children,
    className,
    rowClassName,
    dataKey: dataKeyProp,
    fitWidth = true,
    toolbar = "modern",
    paginatorTemplate = "CurrentPageReport RowsPerPageDropdown FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink",
    ...rest
  } = props;
  // PrimeReact also allows a function dataKey; rows are keyed by a field here.
  const dataKey = typeof dataKeyProp === "string" ? dataKeyProp : "unique_id";
  const { t } = useTranslation();
  const reduceMotion = !useAnimationOn("rowExpand");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const keyOf = useCallback(
    (row: T) => String((row as Record<string, unknown>)[dataKey] ?? ""),
    [dataKey],
  );

  const toggle = useCallback(
    (row: T) => {
      const key = keyOf(row);
      setExpandedKey((current) => (current === key ? null : key));
    },
    [keyOf],
  );

  // ── Columns menu: every rendered column, page menus folded in ─────────────
  const location = useLocation();
  const storageKey = `iwms.columns.auto.${columnsStorageKey ?? location.pathname}`;
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => readHidden(storageKey));
  useEffect(() => {
    setHiddenIds(readHidden(storageKey));
  }, [storageKey]);
  const setHidden = useCallback(
    (next: string[]) => {
      setHiddenIds(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Blocked storage: the choice just won't persist.
      }
    },
    [storageKey],
  );

  const { pageState, rest: extrasRest } = useMemo(() => splitExtras(toolbarExtras), [toolbarExtras]);

  // One flattened child list, used both to build the menu and to drop hidden
  // columns (Children.toArray returns new element objects on every call, so
  // identity only matches within the same array).
  const childArray = useMemo(() => Children.toArray(children), [children]);
  const columns = useMemo(
    () =>
      (childArray.filter(isValidElement) as ReactElement<ColumnProps>[])
        .filter((column) => !column.props.hidden)
        .map((column, index) => {
          const label = nodeText(column.props.header as ReactNode);
          const field = typeof column.props.field === "string" ? column.props.field : "";
          return {
            id: field || norm(label) || `col-${index}`,
            label,
            element: column,
            // S.No / Actions in any language (their translated labels too).
            locked:
              isLockedLabel(label) ||
              norm(label) === norm(t("common.s_no")) ||
              norm(label) === norm(t("common.actions")),
          };
        }),
    [childArray, t],
  );

  const pageLabels = useMemo(() => {
    const all = new Set<string>();
    const locked = new Set<string>();
    (pageState as ColumnVisibilityState | null)?.columns.forEach((column) => {
      all.add(norm(column.label));
      if (column.locked) locked.add(norm(column.label));
    });
    return { all, locked };
  }, [pageState]);

  const hiddenColumns = autoColumns
    ? columns.filter(
        (column) =>
          !column.locked &&
          !pageLabels.locked.has(norm(column.label)) &&
          !(pageLabels.all.has(norm(column.label)) && !pageLabels.locked.has(norm(column.label))) &&
          hiddenIds.includes(column.id),
      )
    : [];
  const hiddenSet = new Set(hiddenColumns.map((column) => column.element));

  const menuItems: ColumnMenuItem[] = [];
  if (autoColumns || pageState) {
    const ps = pageState as ColumnVisibilityState | null;
    const pageControlled = new Set<string>();
    columns.forEach((column) => {
      const pageColumn = ps?.columns.find((c) => norm(c.label) === norm(column.label));
      if (pageColumn) {
        pageControlled.add(pageColumn.key);
        menuItems.push({
          key: `page:${pageColumn.key}`,
          label: pageColumn.label,
          locked: pageColumn.locked,
          visible: ps!.isVisible(pageColumn.key),
          onToggle: (visible) => ps!.setVisible(pageColumn.key, visible),
        });
      } else if (autoColumns && !column.locked) {
        menuItems.push({
          key: `auto:${column.id}`,
          label: column.label,
          visible: !hiddenIds.includes(column.id),
          onToggle: (visible) =>
            setHidden(visible ? hiddenIds.filter((id) => id !== column.id) : [...hiddenIds, column.id]),
        });
      }
    });
    // Page-optional columns that are currently hidden (not rendered) still
    // belong in the menu so they can be turned back on.
    ps?.columns
      .filter((c) => !pageControlled.has(c.key) && !c.locked)
      .forEach((c) =>
        menuItems.push({
          key: `page:${c.key}`,
          label: c.label,
          visible: ps.isVisible(c.key),
          onToggle: (visible) => ps.setVisible(c.key, visible),
        }),
      );
  }

  const columnsMenu =
    menuItems.length > 0 ? (
      <ColumnMenuView
        compact
        items={menuItems}
        onReset={() => {
          (pageState as ColumnVisibilityState | null)?.reset();
          setHidden([]);
        }}
      />
    ) : null;

  const autoDetailFields: DetailField<T>[] = hiddenColumns.map((column) => ({
    key: `auto:${column.id}`,
    label: column.label,
    value: (row: T) => renderCell(column.element, row),
  }));

  const visibleChildren = hiddenSet.size
    ? (childArray.filter((child) => !hiddenSet.has(child as ReactElement<ColumnProps>)) as ReactNode[])
    : (childArray as ReactNode[]);

  const hasDetail =
    Boolean(renderDetail) ||
    Boolean(detailFooter) ||
    typeof detailFields === "function" ||
    (detailFields ?? []).some((field) => !field.hidden) ||
    autoDetailFields.length > 0;

  const expanderBody = (row: T) => {
    if (canExpand && !canExpand(row)) return null;
    const open = expandedKey === keyOf(row);
    return (
      <button
        type="button"
        onClick={() => toggle(row)}
        aria-expanded={open}
        aria-label={open ? t("common.ui_kit.collapse_row") : t("common.ui_kit.expand_row")}
        title={open ? t("common.ui_kit.collapse_row") : t("common.ui_kit.expand_row")}
        className={cn(
          "grid h-7 w-7 place-items-center rounded-lg border border-border bg-card text-gray-500 transition-colors duration-200",
          "hover:border-green-200 hover:bg-green-50 hover:text-green-700 dark:hover:bg-green-500/10 dark:hover:text-green-300",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          open && "border-green-200 bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
        )}
      >
        <ChevronRight
          className={cn("h-4 w-4 transition-transform duration-300", open && "rotate-90")}
          aria-hidden
        />
      </button>
    );
  };

  const rowExpansionTemplate = (row: T) => {
    const fields = [
      ...(typeof detailFields === "function" ? detailFields(row) : (detailFields ?? [])),
      ...autoDetailFields,
    ].filter((field) => !field.hidden);
    const footer = detailFooter?.(row);
    return (
      <motion.div
        initial={reduceMotion ? false : { height: 0, opacity: 0 }}
        animate={{ height: "auto", opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="overflow-hidden"
      >
        <div role="region" aria-label={t("common.ui_kit.details")} className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
          {fields.length > 0 ? <DetailGrid fields={fields} row={row} /> : null}
          {renderDetail?.(row)}
          {footer ? (
            <div className="flex flex-wrap gap-2 border-t border-dashed border-border pt-3">{footer}</div>
          ) : null}
        </div>
      </motion.div>
    );
  };

  const expandedRows = expandedKey ? { [expandedKey]: true } : undefined;

  // Fixed-layout tables: when *every* column has a width and they add up to
  // less than the table, the browser hands the leftover to the narrow
  // fixed-px columns (the expand chevron ended up ~400px wide). Leave the
  // widest %-column without a width so it is the one that takes the slack.
  const layoutChildren = useMemo(() => {
    if (!fitWidth) return visibleChildren;
    const columns = visibleChildren.filter(isValidElement) as ReactElement<ColumnProps>[];
    if (columns.length === 0) return visibleChildren;
    const widthOf = (column: ReactElement<ColumnProps>) => column.props.style?.width;
    if (columns.some((column) => widthOf(column) === undefined || widthOf(column) === "")) {
      return visibleChildren; // an auto column already absorbs the slack
    }
    let widest: ReactElement<ColumnProps> | null = null;
    let widestPercent = 0;
    for (const column of columns) {
      const width = widthOf(column);
      const percent = typeof width === "string" && width.trim().endsWith("%") ? parseFloat(width) : NaN;
      if (Number.isFinite(percent) && percent > widestPercent) {
        widest = column;
        widestPercent = percent;
      }
    }
    if (!widest) return visibleChildren;
    const target = widest;
    return visibleChildren.map((child) => {
      if (child !== target) return child;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { width: _width, ...style } = target.props.style ?? {};
      return cloneElement(target, { style });
    });
  }, [fitWidth, visibleChildren]);

  return (
    <DataTable<T[]>
      {...rest}
      toolbarExtras={
        columnsMenu || extrasRest ? (
          <>
            {columnsMenu}
            {extrasRest}
          </>
        ) : undefined
      }
      dataKey={dataKey}
      fitWidth={fitWidth}
      toolbar={toolbar}
      paginatorTemplate={paginatorTemplate}
      className={cn("iwms-xtable", className)}
      expandedRows={hasDetail ? expandedRows : undefined}
      onRowToggle={() => undefined}
      rowExpansionTemplate={hasDetail ? rowExpansionTemplate : undefined}
      rowClassName={(row: T, options: DataTableRowClassNameOptions<T[]>) => {
        const base = rowClassName?.(row, options);
        const expanded = expandedKey !== null && keyOf(row) === expandedKey;
        if (base && typeof base === "object") {
          return { ...(base as Record<string, boolean>), "iwms-row-expanded": expanded };
        }
        return cn(base as string | undefined, expanded && "iwms-row-expanded");
      }}
    >
      {/* The chevron only appears when rows have something to expand. */}
      {hasDetail ? (
        <Column
          key="__expander"
          header={<span className="sr-only">{t("common.ui_kit.details")}</span>}
          body={expanderBody}
          exportable={false}
          style={{ width: "3.25rem" }}
          bodyClassName="text-center"
        />
      ) : null}
      {layoutChildren}
    </DataTable>
  );
}

export default ExpandableDataTable;
