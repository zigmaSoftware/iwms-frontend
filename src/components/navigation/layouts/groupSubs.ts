import type { NavSub } from "../types";

/** Submodules grouped by their `group` field, in first-seen order. */
export function groupSubs(subs: NavSub[]): { name: string; subs: NavSub[] }[] {
  const map = new Map<string, NavSub[]>();
  subs.forEach((s) => {
    if (!map.has(s.group)) map.set(s.group, []);
    map.get(s.group)!.push(s);
  });
  return Array.from(map, ([name, list]) => ({ name, subs: list }));
}
