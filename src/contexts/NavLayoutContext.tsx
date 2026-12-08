import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LAYOUT,
  getLayout,
  isLayoutId,
  resolveLayoutForWidth,
  type NavLayoutDef,
} from "@/components/navigation/navLayouts";
import type { NavSettings } from "@/components/navigation/types";
import { DEFAULT_NAV_SETTINGS } from "@/components/navigation/navDefaults";

const CACHE_KEY = "iwms.navSettings";

const readCache = (): NavSettings => {
  try {
    const merged = {
      ...DEFAULT_NAV_SETTINGS,
      ...JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}"),
    } as NavSettings;
    if (!isLayoutId(merged.navLayout)) merged.navLayout = DEFAULT_LAYOUT;
    // Old per-navigation animation setting: now Appearance > Motion.
    delete (merged as Partial<NavSettings> & { navAnimation?: unknown }).navAnimation;
    return merged;
  } catch {
    return DEFAULT_NAV_SETTINGS;
  }
};

type Ctx = {
  settings: NavSettings;
  /** The saved choice. */
  layout: NavLayoutDef;
  /** What is drawn now (falls back on narrow screens). */
  activeLayout: NavLayoutDef;
  update: (patch: Partial<NavSettings>) => void;
  reset: () => void;
};

const NavLayoutContext = createContext<Ctx | null>(null);

function useWindowWidth() {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}

/** Per-browser navigation preferences, read synchronously on the first frame
 *  so the chosen layout draws without a flash of the default. */
export function NavLayoutProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<NavSettings>(readCache);
  const width = useWindowWidth();

  useEffect(() => {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable: keep in memory */
    }
  }, [settings]);

  const update = useCallback(
    (patch: Partial<NavSettings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );
  const reset = useCallback(() => setSettings(DEFAULT_NAV_SETTINGS), []);

  const value = useMemo<Ctx>(
    () => ({
      settings,
      layout: getLayout(settings.navLayout),
      activeLayout: resolveLayoutForWidth(settings.navLayout, width),
      update,
      reset,
    }),
    [settings, width, update, reset],
  );

  return <NavLayoutContext.Provider value={value}>{children}</NavLayoutContext.Provider>;
}

export const useNavLayout = () => {
  const c = useContext(NavLayoutContext);
  if (!c) throw new Error("useNavLayout must be used inside NavLayoutProvider");
  return c;
};

/** Same as useNavLayout, but null outside the admin shell. */
export const useOptionalNavLayout = () => useContext(NavLayoutContext);
