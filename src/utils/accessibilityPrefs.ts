/* Per-browser appearance preferences: text size, font, top bar style and
   animations. Stored in localStorage and applied as data attributes on
   <html>, which index.css / navigation.css / the auth CSS read. Components
   that animate from JavaScript ask `animationOn(key)` or `useAnimationOn(key)`.

   Animations: `reduceMotion` is the one master switch ("Animations" off turns
   every animation off at once). Each animation also has its own switch in
   `animations`, used only while the master switch is on. The operating
   system's "reduce motion" setting always wins. */

import { useSyncExternalStore } from "react";

export type TextSize = "sm" | "md" | "lg" | "xl";
export type TopBarStyle = "solid" | "glass";
export type AppFont = "poppins" | "ibm-plex-sans" | "inter" | "roboto" | "nunito" | "work-sans";

export type AnimationKey =
  | "loginScene"
  | "welcomeSplash"
  | "signOutSplash"
  | "menuMotion"
  | "sidebarMagnify"
  | "numberCountUp"
  | "rowExpand"
  | "ticker"
  | "themeSwitch"
  | "moduleOpen";

export type AccessibilityPrefs = {
  textSize: TextSize;
  /** Master switch: true = every animation off. */
  reduceMotion: boolean;
  animations: Record<AnimationKey, boolean>;
  topBar: TopBarStyle;
  font: AppFont;
};

/** Shown in Appearance > Motion, in this order. */
export const ANIMATIONS: { key: AnimationKey; label: string; hint: string }[] = [
  { key: "loginScene", label: "Login page scene", hint: "Moving trucks, bins and falling leaves behind the sign-in form in this browser." },
  { key: "welcomeSplash", label: "Welcome screen", hint: "Circle animation after you sign in. When off, the app opens straight away." },
  { key: "signOutSplash", label: "Sign-out screen", hint: "Circle that closes over the page when you sign out." },
  { key: "menuMotion", label: "Menu animations", hint: "Pop and slide effects when the bubble launcher, menus and page rows open." },
  { key: "sidebarMagnify", label: "Sidebar icon magnify", hint: "Sidebar icons grow under the mouse pointer." },
  { key: "numberCountUp", label: "Number count-up", hint: "Dashboard numbers count up to their value." },
  { key: "rowExpand", label: "Table row expand", hint: "Rows slide open when you expand their details." },
  { key: "ticker", label: "Scrolling ward ticker", hint: "Ward cards scroll across the home dashboard." },
  { key: "moduleOpen", label: "Module open", hint: "When you open another module, its screen opens from the centre in a widening diamond." },
  { key: "themeSwitch", label: "Theme switch", hint: "A sun or moon rises from the button and the new light or dark theme spreads out from it." },
];

export const FONTS: { value: AppFont; label: string; family: string; google?: string }[] = [
  { value: "ibm-plex-sans", label: "IBM Plex Sans", family: "IBM Plex Sans", google: "IBM+Plex+Sans" },
  { value: "poppins", label: "Poppins", family: "Poppins" },
  { value: "inter", label: "Inter", family: "Inter", google: "Inter" },
  { value: "roboto", label: "Roboto", family: "Roboto", google: "Roboto" },
  { value: "nunito", label: "Nunito", family: "Nunito", google: "Nunito" },
  { value: "work-sans", label: "Work Sans", family: "Work Sans", google: "Work+Sans" },
];

const STORAGE_KEY = "iwms_accessibility";

const ALL_ON = Object.fromEntries(ANIMATIONS.map((a) => [a.key, true])) as Record<AnimationKey, boolean>;

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  textSize: "md",
  reduceMotion: false,
  animations: ALL_ON,
  topBar: "solid",
  font: "poppins",
};

const read = (): AccessibilityPrefs => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ACCESSIBILITY_PREFS;
    const saved = JSON.parse(raw) as Partial<AccessibilityPrefs>;
    return {
      ...DEFAULT_ACCESSIBILITY_PREFS,
      ...saved,
      animations: { ...ALL_ON, ...(saved.animations ?? {}) },
    };
  } catch {
    return DEFAULT_ACCESSIBILITY_PREFS;
  }
};

let current: AccessibilityPrefs = read();
const listeners = new Set<() => void>();

export const getAccessibilityPrefs = (): AccessibilityPrefs => current;

const osReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Is this animation allowed right now? (master switch, its own switch and
 *  the operating system setting). */
export const animationOn = (key: AnimationKey, prefs: AccessibilityPrefs = current): boolean =>
  !prefs.reduceMotion && prefs.animations[key] !== false && !osReducedMotion();

const loadFont = (font: AppFont) => {
  const def = FONTS.find((f) => f.value === font);
  if (!def?.google) return;
  const id = `iwms-font-${def.value}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${def.google}:wght@300;400;500;600;700&display=swap`;
  document.head.appendChild(link);
};

/** Load every font choice (for the previews in the Appearance panel). */
export const loadAllFonts = () => FONTS.forEach((f) => loadFont(f.value));

const setFlag = (root: HTMLElement, name: string, off: boolean) => {
  if (off) root.dataset[name] = "off";
  else delete root.dataset[name];
};

export const applyAccessibilityPrefs = (prefs: AccessibilityPrefs): void => {
  const root = document.documentElement;
  root.dataset.textSize = prefs.textSize;
  if (prefs.reduceMotion) root.dataset.reduceMotion = "true";
  else delete root.dataset.reduceMotion;

  // CSS-driven animations get their own flag (the JS ones ask animationOn).
  root.dataset.navMotion = prefs.reduceMotion || !prefs.animations.menuMotion ? "off" : "full";
  setFlag(root, "animLoginScene", prefs.reduceMotion || !prefs.animations.loginScene);
  setFlag(root, "animSplash", prefs.reduceMotion || !prefs.animations.welcomeSplash);
  setFlag(root, "animSignout", prefs.reduceMotion || !prefs.animations.signOutSplash);

  if (prefs.font === "poppins") delete root.dataset.font;
  else {
    loadFont(prefs.font);
    root.dataset.font = prefs.font;
  }
};

export const saveAccessibilityPrefs = (prefs: AccessibilityPrefs): void => {
  current = prefs;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: still apply for this session */
  }
  applyAccessibilityPrefs(prefs);
  listeners.forEach((l) => l());
};

export const updateAccessibilityPrefs = (patch: Partial<AccessibilityPrefs>): void =>
  saveAccessibilityPrefs({ ...current, ...patch });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener?.("change", listener);
  };
};

/** Live preferences for React components. */
export const useAccessibilityPrefs = (): AccessibilityPrefs =>
  useSyncExternalStore(subscribe, getAccessibilityPrefs, getAccessibilityPrefs);

/** Live "is this animation allowed" for React components. */
export const useAnimationOn = (key: AnimationKey): boolean =>
  useSyncExternalStore(
    subscribe,
    () => animationOn(key),
    () => true,
  );
