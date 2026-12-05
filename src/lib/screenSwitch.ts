/**
 * Module-switch animation in the admin panel (used by
 * components/common/ModuleOpenAnimation.tsx and the menu click handlers):
 * "diamond open" — the new screen opens from the centre in a widening
 * diamond. The whole <main> area opens, so the module bar (name + submodule
 * pills) switches together with the page. Submodule changes don't animate.
 *
 * The old screen is copied and laid on top AT THE CLICK (`holdScreen`), before
 * the app changes anything, so new content can never show before the
 * animation. When the switch didn't come from a menu click (back button,
 * links), the component copies it just before React swaps the page instead.
 * Clip-path + transform + opacity only.
 *
 * Controlled by Appearance > Motion > "Module open" (and the master
 * "Animations" switch / OS reduced-motion setting).
 */
import { animationOn } from "@/utils/accessibilityPrefs";

/** Module change: diamond opens over 0.9s. */
const DIAMOND_MS = 900;
/** A copy taken at a click that never led to a page change fades out after this. */
const HOLD_TIMEOUT_MS = 2500;
/** Even ease-in-out: the diamond visibly grows the whole way, no sudden jump. */
const EASE = "cubic-bezier(0.45, 0, 0.2, 1)";
/** The new screen's gentle settle uses the app's usual curve (--iwms-ease). */
const SETTLE_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Old screen laid over its area, waiting to be opened. */
export type Cover = {
  ghost: HTMLElement;
  w: number;
  h: number;
  top: number;
};

// ── page registration (the admin layout's page area) ────────────────────
let getPage: () => HTMLElement | null = () => null;
export function registerPage(get: () => HTMLElement | null) {
  getPage = get;
  return () => {
    if (getPage === get) getPage = () => null;
  };
}

/** The whole <main> of the navigation layout (module bar + page). */
const areaOf = (page: HTMLElement): HTMLElement => page.closest("main") ?? page;

/** Deep copy that leaves out hidden workspace tabs (they can be large). */
function cloneVisible(node: Element): Element | null {
  if (node.getAttribute("role") === "tabpanel" && node.getAttribute("aria-hidden") === "true") return null;
  const copy = node.cloneNode(false) as Element;
  copy.removeAttribute("id");
  for (const child of Array.from(node.childNodes)) {
    if (child instanceof Element) {
      const c = cloneVisible(child);
      if (c) copy.appendChild(c);
    } else {
      copy.appendChild(child.cloneNode(false));
    }
  }
  return copy;
}

/** Copy the area as it looks right now and lay the copy over it. */
export function coverNow(page: HTMLElement): Cover | null {
  if (typeof page.animate !== "function" || !animationOn("moduleOpen")) return null;
  const area = areaOf(page);
  const rect = area.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const node = cloneVisible(area) as HTMLElement | null;
  if (!node) return null;

  const top = Math.max(rect.top, 0);
  const w = rect.width;
  // Down to the bottom of the screen, not just the old page's height: a
  // longer new page (e.g. a table with more rows) must not show below it.
  const h = Math.max(window.innerHeight - top, 1);
  const ghost = document.createElement("div");
  ghost.className = "module-open-ghost";
  Object.assign(ghost.style, { left: `${rect.left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
  Object.assign(node.style, { position: "absolute", left: "0", top: `${rect.top - top}px`, width: `${w}px`, margin: "0" });
  ghost.appendChild(node);
  document.body.appendChild(ghost);
  return { ghost, w, h, top };
}

// ── copy taken at the click ──────────────────────────────────────────────
let held: { cover: Cover; timer: number } | null = null;

function dropHeld(fade: boolean) {
  if (!held) return;
  const { cover, timer } = held;
  held = null;
  window.clearTimeout(timer);
  if (!fade) return cover.ghost.remove();
  const a = cover.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
  a.onfinish = () => cover.ghost.remove();
}

/** Call in a menu click handler, BEFORE navigating: freezes the current screen
 *  on top so nothing new shows until the animation reveals it. */
export function holdScreen() {
  const page = getPage();
  if (!page) return;
  dropHeld(false);
  const cover = coverNow(page);
  if (!cover) return;
  // Safety: the click didn't change the page after all.
  held = { cover, timer: window.setTimeout(() => dropHeld(true), HOLD_TIMEOUT_MS) };
}

/** The copy taken at the click, if one is waiting. */
export function takeHeld(): Cover | null {
  if (!held) return null;
  const { cover, timer } = held;
  window.clearTimeout(timer);
  held = null;
  return cover;
}

export const isHolding = () => held !== null;

// ── the animations ───────────────────────────────────────────────────────
/** Rectangle with a centred diamond hole of "radius" d (even-odd fill). */
const diamondHole = (w: number, h: number, cx: number, cy: number, d: number) =>
  `path(evenodd, "M0 0H${w}V${h}H0Z M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z")`;

/** Open the cover over the new page `el`. Returns a cleanup that stops it. */
export function playCover(el: HTMLElement, { ghost, w, h, top }: Cover): () => void {
  const cx = w / 2;
  const cy = h / 2;
  const full = w / 2 + h / 2 + 2; // diamond that covers every corner
  const reveal = ghost.animate(
    [
      { clipPath: diamondHole(w, h, cx, cy, 0.5), opacity: 1 },
      { clipPath: diamondHole(w, h, cx, cy, full * 0.8), opacity: 1, offset: 0.75 },
      { clipPath: diamondHole(w, h, cx, cy, full), opacity: 0 },
    ],
    { duration: DIAMOND_MS, easing: EASE, fill: "forwards" },
  );
  el.style.transformOrigin = `50% ${top - el.getBoundingClientRect().top + h / 2}px`;
  const settle = el.animate(
    [
      { transform: "scale(0.99)", opacity: 0.9 },
      { transform: "none", opacity: 1 },
    ],
    { duration: DIAMOND_MS, easing: SETTLE_EASE },
  );
  reveal.onfinish = () => ghost.remove();
  settle.onfinish = () => {
    el.style.transformOrigin = "";
  };

  return () => {
    reveal.cancel();
    settle.cancel();
    ghost.remove();
    el.style.transformOrigin = "";
  };
}
