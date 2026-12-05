import { decryptSegment } from "@/utils/routeCrypto";
import {
  resolveRouteConfig,
  ROUTES,
  type ModuleComponent,
} from "@/layouts/admin/encryptedRouting/adminRoutes";
import { ADMIN_PAGE_PATHS } from "./adminPageRoutes";

/* Pages with a fixed path get a tab of their own. */
const STATIC_PAGES = new Set<string>(
  ADMIN_PAGE_PATHS.filter((path) => !path.includes(":")),
);

// One name per page: the first ROUTES entry that renders it. Built on first
// use.
let pageNames: Map<ModuleComponent, string> | undefined;

const pageName = (component: ModuleComponent) => {
  if (!pageNames) {
    pageNames = new Map();
    for (const [master, modules] of Object.entries(ROUTES)) {
      for (const [moduleName, config] of Object.entries(modules)) {
        const page = config.component ?? config.list;
        if (page && !pageNames.has(page)) pageNames.set(page, `${master}/${moduleName}`);
      }
    }
  }
  return pageNames.get(component);
};

const trimPath = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/**
 * Which workspace tab a pathname belongs to.
 *
 * The URL segments are encrypted with a random salt, so two links to the same
 * module rarely share a URL. The key is the page the URL opens, after
 * decrypting it and following legacy aliases, so a module never gets two tabs.
 * A module's list, add and edit screens share one tab, so "New" or "Edit"
 * replaces the list inside that tab, and opening another module opens another
 * tab.
 */
export function workspaceTabKey(pathname: string): string {
  const path = trimPath(pathname);
  if (STATIC_PAGES.has(path)) return path;
  const [encMaster = "", encModule = "", , last] = path.split("/").filter(Boolean);
  const master = decryptSegment(encMaster) ?? encMaster;
  const moduleName = decryptSegment(encModule) ?? encModule;
  const config = resolveRouteConfig(master, moduleName);
  const name =
    (config && pageName(config.component ?? config.list)) ?? `${master}/${moduleName}`;
  // The trip-log report is its own page, not a screen of the trip-log module.
  return last === "report" ? `${name}#report` : name;
}

/** True for a module's own page (its list), not its add/edit screens. */
export function isModuleHome(pathname: string): boolean {
  const path = trimPath(pathname);
  return STATIC_PAGES.has(path) || path.split("/").filter(Boolean).length === 2;
}
