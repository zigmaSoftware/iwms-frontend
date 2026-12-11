import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./animated-login.css";
import "./login-welcome-splash.css";
import type { SignOutTask } from "./welcomeSplashStore";
import { animationOn } from "@/utils/accessibilityPrefs";

/**
 * Sign-out animation, about 1.8 s:
 *   0    – 0.6s   a circle closes in on the current page, towards the centre
 *                 (the sign-out request runs meanwhile)
 *   0.45 – 1.3s   the recycling symbol pops in and spins once; "Signed out"
 *   then          the session is cleared and the sign-in page is opened
 *                 behind the splash
 *   +0.4s         the splash fades away, revealing the sign-in page
 */
const MS = { closed: 1300, settle: 150, leave: 400 };
const MS_REDUCED = { closed: 200, settle: 50, leave: 150 };

// Same three-arrow symbol as the welcome splash (front face only).
const SHAFT = "M36.9 38.7 L44.39 25.72 Q50 16 55.61 25.72 L60.29 33.82";
const HEAD = "M68.08 29.32 L65.79 43.35 L52.5 38.32 Z";

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

type Props = SignOutTask & {
  onNavigate: () => void;
  onDone: () => void;
};

export default function SignOutSplash({ endSession, clearSession, onNavigate, onDone }: Props) {
  const { t } = useTranslation();
  const [leaving, setLeaving] = useState(false);
  const cbRef = useRef({ endSession, clearSession, onNavigate, onDone });
  useEffect(() => {
    cbRef.current = { endSession, clearSession, onNavigate, onDone };
  });

  useEffect(() => {
    const reduce = !animationOn("signOutSplash");
    const ms = reduce ? MS_REDUCED : MS;
    let cancelled = false;

    (async () => {
      // The request never throws (endLoginSession swallows errors); guard anyway.
      const request = cbRef.current.endSession().catch(() => undefined);
      await Promise.all([wait(ms.closed), request]);
      if (cancelled) return;
      cbRef.current.clearSession();
      cbRef.current.onNavigate();
      await wait(ms.settle);
      if (cancelled) return;
      setLeaving(true);
      await wait(ms.leave);
      if (cancelled) return;
      cbRef.current.onDone();
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const label = t("common.signed_out", "Signed out");

  return (
    <div
      className={`zigma-welcome zw-signout${leaving ? " is-leaving" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="zw-backdrop" />
      <div className="zw-stage">
        <svg className="zw-bye-mark" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient id="zw-bye-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="zw-stop-a" />
              <stop offset="1" className="zw-stop-b" />
            </linearGradient>
          </defs>
          <g className="zw-bye-spin">
            {[0, 120, 240].map((deg) => (
              <g key={deg} transform={`rotate(${deg} 50 52)`}>
                <path className="zw-bye-arc" d={SHAFT} />
                <path className="zw-bye-head" d={HEAD} />
              </g>
            ))}
          </g>
        </svg>
        <p className="zw-bye-text">{label}</p>
      </div>
    </div>
  );
}
