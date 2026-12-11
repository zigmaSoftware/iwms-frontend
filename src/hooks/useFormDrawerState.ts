import { useCallback, useState } from "react";

/**
 * State for a list page's Add/Edit sheet: `key` bumps on every open so the
 * form starts fresh; the form stays mounted after closing so its slide-out can
 * play (render it once `key > 0`).
 */
export function useFormDrawerState() {
  const [drawer, setDrawer] = useState<{ open: boolean; id: string | null; key: number }>({
    open: false,
    id: null,
    key: 0,
  });
  const openDrawer = useCallback(
    (id: string | null) => setDrawer((current) => ({ open: true, id, key: current.key + 1 })),
    [],
  );
  const closeDrawer = useCallback(() => setDrawer((current) => ({ ...current, open: false })), []);
  return { drawer, openDrawer, closeDrawer };
}
