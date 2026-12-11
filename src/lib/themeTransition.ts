/**
 * Theme switch animation (~0.6s):
 *   1. A sun (→ light) or moon (→ dark) rises out of the clicked button.
 *   2. The new theme spreads out from that orb as an expanding circle
 *      (View Transitions API), covering the whole screen.
 *   3. The orb fades away.
 * Falls back to an instant switch when turned off in Appearance > Motion
 * (or the OS asks for reduced motion), and to the orb
 * plus a plain swap where View Transitions aren't supported.
 */

import { animationOn } from "@/utils/accessibilityPrefs";

type Theme = "light" | "dark";

const ORB_LEAD_MS = 180; // orb appears before the reveal starts
const REVEAL_MS = 420; // circle expansion (ORB_LEAD_MS + REVEAL_MS ≈ 0.6s)

const stop = (offset: number, color: string, opacity = 1) =>
  `<stop offset="${offset}" style="stop-color:var(${color});stop-opacity:${opacity}" />`;

// 3D look: off-centre radial gradients (light from top-left), a specular
// highlight, rim shading, and craters with inset shadows.
const SUN_SVG = `
<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <radialGradient id="theme-orb-sun-body" cx="38%" cy="34%" r="70%">
      ${stop(0, "--color-amber-50")}${stop(0.25, "--color-amber-200")}${stop(0.6, "--color-amber-400")}${stop(1, "--color-orange-600")}
    </radialGradient>
    <radialGradient id="theme-orb-sun-ray" cx="50%" cy="100%" r="100%">
      ${stop(0, "--color-amber-200")}${stop(1, "--color-orange-500")}
    </radialGradient>
    <radialGradient id="theme-orb-sun-glint" cx="50%" cy="50%" r="50%">
      ${stop(0, "--color-white", 0.95)}${stop(1, "--color-white", 0)}
    </radialGradient>
  </defs>
  <g class="theme-orb__rays">
    ${Array.from({ length: 12 }, (_, i) =>
      `<path d="M32 1.5 L35.2 12 L28.8 12 Z" fill="url(#theme-orb-sun-ray)" transform="rotate(${i * 30} 32 32)" />`,
    ).join("")}
  </g>
  <circle cx="32" cy="32" r="16" fill="url(#theme-orb-sun-body)" />
  <ellipse cx="26.5" cy="25.5" rx="6" ry="4.2" fill="url(#theme-orb-sun-glint)" transform="rotate(-30 26.5 25.5)" />
</svg>`;

const crater = (cx: number, cy: number, r: number) => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#theme-orb-moon-crater)" />
  <path d="M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy}" fill="none" style="stroke:var(--color-white);stroke-opacity:.55" stroke-width="0.8" />`;

const MOON_SVG = `
<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <radialGradient id="theme-orb-moon-body" cx="30%" cy="30%" r="80%">
      ${stop(0, "--color-white")}${stop(0.35, "--color-slate-100")}${stop(0.75, "--color-slate-300")}${stop(1, "--color-slate-500")}
    </radialGradient>
    <radialGradient id="theme-orb-moon-crater" cx="35%" cy="30%" r="75%">
      ${stop(0, "--color-slate-500")}${stop(0.7, "--color-slate-400")}${stop(1, "--color-slate-200")}
    </radialGradient>
    <radialGradient id="theme-orb-moon-glint" cx="50%" cy="50%" r="50%">
      ${stop(0, "--color-white", 0.9)}${stop(1, "--color-white", 0)}
    </radialGradient>
  </defs>
  <path d="M42 7a25 25 0 1 0 15 39A21 21 0 0 1 42 7Z" fill="url(#theme-orb-moon-body)" />
  ${crater(20, 30, 3.6)}${crater(27, 45, 2.6)}${crater(16, 42, 1.8)}${crater(37, 52, 1.6)}
  <ellipse cx="19" cy="19" rx="5" ry="3" fill="url(#theme-orb-moon-glint)" transform="rotate(-40 19 19)" />
</svg>`;

/** Gap kept between the orb and the viewport edge (so it never hides under browser chrome). */
const ORB_SIZE = 72;
const EDGE_GAP = 16;

let running = false;

export interface ThemeTransitionOrigin {
  currentTarget?: EventTarget | null;
  clientX?: number;
  clientY?: number;
}

/** Button centre, plus the orb's resting spot just below it, kept fully on-screen. */
function resolveOrigin(origin?: ThemeTransitionOrigin) {
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let halfHeight = 0;
  const el = origin?.currentTarget;
  if (el instanceof Element && el.getBoundingClientRect().width) {
    const r = el.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
    halfHeight = r.height / 2;
  } else if (origin?.clientX || origin?.clientY) {
    x = origin.clientX ?? x;
    y = origin.clientY ?? y;
  }
  const half = ORB_SIZE / 2;
  const min = half + EDGE_GAP;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, min), max - min);
  // Drop below the button when it sits in the top part of the screen, else rise above it.
  const below = y < window.innerHeight * 0.6;
  const orbY = clamp(below ? y + halfHeight + half + 10 : y - halfHeight - half - 10, window.innerHeight);
  const orbX = clamp(x, window.innerWidth);
  return { x: orbX, y: orbY, fromX: x - orbX, fromY: y - orbY };
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export async function runThemeTransition(
  next: Theme,
  apply: () => void,
  origin?: ThemeTransitionOrigin,
) {
  // Appearance > Motion: master "Animations" switch, "Theme switch", and the OS setting.
  const reduceMotion = !animationOn("themeSwitch");
  if (running || reduceMotion) {
    if (!running) apply();
    return;
  }
  running = true;

  const root = document.documentElement;
  const { x, y, fromX, fromY } = resolveOrigin(origin);
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  const orb = document.createElement("div");
  orb.className = `theme-orb theme-orb--${next === "dark" ? "moon" : "sun"}`;
  orb.style.left = `${x}px`;
  orb.style.top = `${y}px`;
  // The orb emerges from the button and travels to its resting spot.
  orb.style.setProperty("--orb-from-x", `${fromX}px`);
  orb.style.setProperty("--orb-from-y", `${fromY}px`);
  orb.innerHTML = next === "dark" ? MOON_SVG : SUN_SVG;
  document.body.appendChild(orb);

  try {
    await wait(ORB_LEAD_MS);

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };

    if (!doc.startViewTransition) {
      apply();
      await wait(REVEAL_MS);
      return;
    }

    root.classList.add("theme-switching");
    const transition = doc.startViewTransition(apply);
    await transition.ready;
    root.animate(
      {
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
      },
      { duration: REVEAL_MS, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
    );
    await transition.finished;
  } catch {
    apply();
  } finally {
    root.classList.remove("theme-switching");
    orb.classList.add("theme-orb--leaving");
    window.setTimeout(() => orb.remove(), 200);
    running = false;
  }
}
