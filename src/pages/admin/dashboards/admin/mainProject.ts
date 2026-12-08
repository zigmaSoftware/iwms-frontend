// The dashboard opens on one "main" project. The viewer can pin another
// with the ★ button (remembered in this browser); until then the main project
// is the one named below, then the viewer's own project, then the busiest.

import { getStoredProfile } from "@/utils/authStorage";

/** Opened by default when present in the viewer's projects. */
export const DEFAULT_MAIN_PROJECT_NAME = "Palakkad BP";

const KEY = "iwms.adminDashboard.mainProject";

export const readPinned = (): string | null => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const writePinned = (id: string) => {
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked: the pin just isn't remembered */
  }
};

type ProjectOption = { id: string; name: string };

/** The main project among `projects`, by pin → default name → profile → busiest → first. */
export function pickMainProject(projects: ProjectOption[], kgByProject: Record<string, number>): string | null {
  if (!projects.length) return null;
  const ids = new Set(projects.map((p) => p.id));
  const pinned = readPinned();
  if (pinned && ids.has(pinned)) return pinned;
  const named = projects.find((p) => p.name.trim().toLowerCase() === DEFAULT_MAIN_PROJECT_NAME.toLowerCase());
  if (named) return named.id;
  const profile = getStoredProfile();
  const own = String(profile?.project_unique_id ?? profile?.project_id ?? profile?.project?.unique_id ?? "");
  if (own && ids.has(own)) return own;
  return projects.slice().sort((a, b) => (kgByProject[b.id] ?? 0) - (kgByProject[a.id] ?? 0))[0].id;
}
