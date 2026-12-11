import { useSyncExternalStore } from "react";

/**
 * App-level trigger for the sign-in / sign-out splashes. They are hosted
 * above the router (WelcomeSplashHost), so they keep playing while one page
 * unmounts and the next loads behind them.
 */

/** Download the splash code ahead of time (called by the sign-in pages) so it
 *  starts instantly after a successful login. Safe to call repeatedly. */
export const loadWelcomeSplash = () => import("./LoginWelcomeSplash");
/** Same for the sign-out animation. */
export const loadSignOutSplash = () => import("./SignOutSplash");

export type SignOutTask = {
  /** Where to land afterwards (the portal's sign-in page). */
  to: string;
  /** Tell the backend the session ended; runs while the circle closes. */
  endSession: () => Promise<void>;
  /** Clear the in-memory session; runs once the screen is fully covered. */
  clearSession: () => void;
};

export type SplashRequest =
  | { id: number; kind: "login"; to: string }
  | ({ id: number; kind: "logout" } & SignOutTask);

let current: SplashRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Play the welcome splash, then land on `to`. */
export function startWelcomeSplash(to: string) {
  current = { id: nextId++, kind: "login", to };
  emit();
}

/** Close the current page with a circle, sign out, then land on `task.to`. */
export function startSignOutSplash(task: SignOutTask) {
  current = { id: nextId++, kind: "logout", ...task };
  emit();
}

export function clearSplash() {
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSplashRequest() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
