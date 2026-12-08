import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import "./animated-login.css";
import "./login-welcome-splash.css";
import { animationOn } from "@/utils/accessibilityPrefs";

/**
 * Post-login splash, about 4 s in total. Timeline (see login-welcome-splash.css):
 *   0.1s  – 0.95s "Reduce", "Reuse", "Recycle" type in, letter by letter
 *   0.5s          the landing page is navigated to, hidden behind the splash
 *                 so it can load while the animation plays
 *   0.9s  – 1.45s each word folds into one arrow of the recycling symbol
 *   1.35s →       the symbol tilts and spins in 3D
 *   1.4s  – 2.35s "Welcome to IWMS" flips in, letter by letter
 *   2.4s  – 2.9s  letters hide one by one; the symbol glides to the centre
 *   2.7s  – 3.3s  the symbol spins exactly one more turn (waits here, still
 *                 spinning, if the page hasn't finished loading)
 *   3.3s  – 3.6s  the symbol shrinks away
 *   3.4s  – 4.0s  circle reveal: a window opens from the centre dot and
 *                 grows until the whole page shows through
 */
const MS = { navigate: 500, outro: 2400, minSpinAt: 2700, spin: 600, hide: 300, openAfterHide: 120, open: 600 };
const MS_REDUCED = { navigate: 300, outro: 600, minSpinAt: 600, spin: 0, hide: 0, openAfterHide: 0, open: 300 };
/** Never hold the splash longer than this waiting for a slow page. */
const MAX_WAIT_MS = 6000;
const PHASES = ["intro", "outro", "spin", "hide", "open"] as const;
type Phase = (typeof PHASES)[number];

/** The landing page is ready once it has rendered and no loader is showing. */
function pageLooksReady(root: HTMLElement | null) {
  if (!root) return true;
  const hasLoader = root.querySelector('[aria-busy="true"]');
  return !hasLoader && root.getBoundingClientRect().height > 100;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * Resolve when the named CSS animation finishes inside `el`. Steps are chained
 * on real animation ends rather than timers, because the browser can start an
 * animation late while it is busy rendering the new page underneath. Falls
 * back after `fallbackMs` so the splash can never get stuck.
 */
function waitForAnimation(el: HTMLElement | null, name: string, fallbackMs: number) {
  return new Promise<void>((resolve) => {
    if (!el) return resolve();
    let timer = 0;
    const finish = () => {
      el.removeEventListener("animationend", onEnd);
      window.clearTimeout(timer);
      resolve();
    };
    const onEnd = (e: AnimationEvent) => {
      if (e.animationName === name) finish();
    };
    el.addEventListener("animationend", onEnd);
    timer = window.setTimeout(finish, fallbackMs);
  });
}

type Props = {
  /** Navigate to the landing page — called while the splash still covers it. */
  onNavigate: () => void;
  /** Called once the page has fully opened — unmount the splash. */
  onDone: () => void;
};

/* Classic three-chasing-arrows symbol. One arrow runs from the middle of
   the left edge of a triangle (centre 50,52; radius 36), round the top
   corner, and down the right edge to an arrowhead; the other two arrows are
   the same shape rotated 120° and 240° about the centre. */
const SHAFT = "M36.9 38.7 L44.39 25.72 Q50 16 55.61 25.72 L60.29 33.82";
const HEAD = "M68.08 29.32 L65.79 43.35 L52.5 38.32 Z";

const DEPTH_LAYERS = 10; // stacked copies give the symbol a solid 3D thickness

function RecycleLayer({ layer }: { layer: number }) {
  const front = layer === DEPTH_LAYERS - 1;
  return (
    <svg
      className={`zw-layer${front ? " zw-layer--front" : ""}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
      style={{ ["--z" as string]: layer - (DEPTH_LAYERS - 1) / 2 }}
    >
      {[0, 120, 240].map((deg, i) => (
        <g key={deg} transform={`rotate(${deg} 50 52)`} style={{ ["--i" as string]: i }}>
          <path className="zw-arc" d={SHAFT} pathLength={1} />
          <path className="zw-head" d={HEAD} />
        </g>
      ))}
    </svg>
  );
}

function RecycleMark() {
  return (
    <div className="zw-3d-scene">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <linearGradient id="zw-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="zw-stop-a" />
            <stop offset="1" className="zw-stop-b" />
          </linearGradient>
        </defs>
      </svg>
      <div className="zw-3d-tilt">
        <div className="zw-3d-boost">
          <div className="zw-3d">
            {Array.from({ length: DEPTH_LAYERS }, (_, l) => (
              <RecycleLayer key={l} layer={l} />
            ))}
          </div>
        </div>
      </div>
      <span className="zw-shadow" />
    </div>
  );
}

export default function LoginWelcomeSplash({ onNavigate, onDone }: Props) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("intro");
  // How far the emblem must move to sit at the centre of the screen.
  const [glideY, setGlideY] = useState(0);
  const emblemRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const cbRef = useRef({ onNavigate, onDone });
  useEffect(() => {
    cbRef.current = { onNavigate, onDone };
  });

  useEffect(() => {
    const reduce = !animationOn("welcomeSplash");
    const ms = reduce ? MS_REDUCED : MS;
    const root = document.getElementById("root");
    const start = Date.now();
    let cancelled = false;

    (async () => {
      // Navigate early (once the splash fully covers the screen) so the page
      // loads while the animation plays.
      await wait(ms.navigate);
      if (cancelled) return;
      cbRef.current.onNavigate();

      await wait(ms.outro - ms.navigate);
      if (cancelled) return;
      const rect = emblemRef.current?.getBoundingClientRect();
      if (rect) setGlideY(window.innerHeight / 2 - (rect.top + rect.height / 2));
      setPhase("outro");

      // Keep spinning until the letters are gone AND the new page has loaded
      // (two ready checks in a row, so a loader flashing in doesn't count).
      const deadline = Date.now() + MAX_WAIT_MS;
      let readyStreak = 0;
      while (!cancelled && Date.now() < deadline) {
        const elapsed = Date.now() - start;
        readyStreak = pageLooksReady(root) ? readyStreak + 1 : 0;
        if (elapsed >= ms.minSpinAt && readyStreak >= 2) break;
        await wait(120);
      }
      if (cancelled) return;

      const box = overlayRef.current;
      setPhase("spin");
      await waitForAnimation(box, "zw-oneTurn", ms.spin + 1500);
      if (cancelled) return;
      setPhase("hide");
      // The circle starts opening while the symbol is still shrinking into it.
      await Promise.race([
        waitForAnimation(box, "zw-symbolOut", ms.hide + 1500),
        wait(ms.openAfterHide),
      ]);
      if (cancelled) return;
      setPhase("open");
      await waitForAnimation(box, "zw-irisOpen", ms.open + 1500);
      if (cancelled) return;
      cbRef.current.onDone();
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const headline = t("login.welcome_splash", "Welcome to IWMS");
  const chars = Array.from(headline);

  // Order matches the arrows: top, bottom-right, bottom-left.
  const words = [
    t("login.splash_reduce", "Reduce"),
    t("login.splash_reuse", "Reuse"),
    t("login.splash_recycle", "Recycle"),
  ];

  return (
    <div
      ref={overlayRef}
      className={[
        "zigma-welcome",
        // every phase reached so far stays on, so later steps build on earlier ones
        ...PHASES.slice(0, PHASES.indexOf(phase) + 1).map((p) => `is-${p}`),
      ].join(" ")}
      role="status"
      aria-live="polite"
      aria-label={headline}
      style={{ ["--glide-y" as string]: `${glideY}px` } as CSSProperties}
    >
      {/* stays behind the page while it grows in */}
      <div className="zw-backdrop" />
      <div className="zw-stage">
        <div className="zw-emblem" ref={emblemRef}>
          <RecycleMark />

          {words.map((word, w) => (
            <span key={w} className={`zw-word zw-word--${w}`} style={{ ["--w" as string]: w }} aria-hidden="true">
              {Array.from(word).map((ch, i) => (
                <span key={i} className="zw-wchar" style={{ ["--i" as string]: i }}>
                  {ch}
                </span>
              ))}
            </span>
          ))}
        </div>

        <h2 className="zw-title" aria-hidden="true">
          {chars.map((ch, i) => (
            <span
              key={i}
              className={`zw-char${ch === " " ? " zw-char--space" : ""}`}
              style={{ ["--i" as string]: i }}
            >
              {ch === " " ? " " : ch}
            </span>
          ))}
        </h2>

        <div className="zw-progress" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  );
}
