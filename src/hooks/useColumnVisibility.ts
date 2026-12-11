import { useCallback, useMemo, useState } from "react";

export type ColumnOption = {
  key: string;
  label: string;
  /** Always shown; listed in the menu but cannot be unticked. */
  locked?: boolean;
  /** Shown by default (true unless set). */
  defaultVisible?: boolean;
};

const STORAGE_PREFIX = "iwms.columns.";

function readStored(storageKey: string): Record<string, boolean> | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + storageKey);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : null;
  } catch {
    return null;
  }
}

function writeStored(storageKey: string, value: Record<string, boolean>) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + storageKey, JSON.stringify(value));
  } catch {
    // Private mode / blocked storage: the choice just won't persist.
  }
}

/**
 * Per-viewer optional-column choice for a list table, remembered in
 * localStorage. A hidden column should move into the row's expand panel
 * (pass `hidden: isVisible(key)` on that DetailField).
 */
export function useColumnVisibility(storageKey: string, columns: ColumnOption[]) {
  const defaults = useMemo(
    () =>
      Object.fromEntries(columns.map((column) => [column.key, column.locked ? true : column.defaultVisible !== false])),
    [columns],
  );

  const [overrides, setOverrides] = useState<Record<string, boolean>>(() => readStored(storageKey) ?? {});

  const visible = useMemo(() => {
    const merged: Record<string, boolean> = { ...defaults };
    columns.forEach((column) => {
      if (!column.locked && column.key in overrides) merged[column.key] = overrides[column.key];
    });
    return merged;
  }, [columns, defaults, overrides]);

  const isVisible = useCallback((key: string) => visible[key] !== false, [visible]);

  const setVisible = useCallback(
    (key: string, next: boolean) => {
      setOverrides((current) => {
        const updated = { ...current, [key]: next };
        writeStored(storageKey, updated);
        return updated;
      });
    },
    [storageKey],
  );

  const reset = useCallback(() => {
    setOverrides({});
    writeStored(storageKey, {});
  }, [storageKey]);

  return { columns, visible, isVisible, setVisible, reset };
}

export type ColumnVisibilityState = ReturnType<typeof useColumnVisibility>;
