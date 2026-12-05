/* Adapts the existing permission-filtered sidebar menu (useSidebarNav) to the
   module / submodule model every navigation layout draws. */
import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { startRouteProgress } from "@/components/common/routeProgressStore";
import { holdScreen } from "@/lib/screenSwitch";
import { useSidebarNav } from "@/layouts/admin/useSidebarNav";
import { subGroupFor } from "./subGroups";
import type { NavGroup, NavModel, NavModule, NavSettings, NavSub } from "./types";

const lastSubKey = (moduleId: string) => `iwms.lastSub.${moduleId}`;

export function useNavModel(settings: NavSettings): NavModel {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { railGroups, isEntryActive, isItemCurrent, selectedItem, select } = useSidebarNav();

  const groups = useMemo<NavGroup[]>(
    () =>
      railGroups.map((group) => ({
        key: group.key,
        title: t(group.titleKey),
        modules: group.sections.flatMap((section) =>
          section.items.map(
            (item, index): NavModule => ({
              id: `${section.key}-${index}`,
              sectionKey: section.key,
              index,
              nameKey: item.nameKey,
              label: t(item.nameKey),
              icon: item.icon,
              groupKey: group.key,
              groupTitle: t(group.titleKey),
              path: item.subItems?.length ? undefined : item.path,
              item,
              subs: (item.subItems ?? []).map(
                (sub): NavSub => ({
                  id: sub.path,
                  nameKey: sub.nameKey,
                  label: t(sub.nameKey),
                  path: sub.path,
                  group: subGroupFor(sub.nameKey),
                }),
              ),
            }),
          ),
        ),
      })),
    [railGroups, t],
  );

  const modules = useMemo(() => groups.flatMap((g) => g.modules), [groups]);

  const current = useMemo(
    () =>
      modules.find((m) => isItemCurrent(m.item)) ??
      modules.find((m) => m.item === selectedItem) ??
      modules[0],
    [modules, isItemCurrent, selectedItem],
  );

  const currentSub = useMemo(
    () =>
      current?.subs.find((s) =>
        isEntryActive(current.item.subItems?.find((x) => x.path === s.path) ?? { path: s.path }),
      ),
    [current, isEntryActive],
  );

  const go = useCallback(
    (module: NavModule, sub?: NavSub) => {
      let target = sub;
      if (!target && module.subs.length) {
        const remembered = settings.navRememberLastSub
          ? module.subs.find((s) => s.id === localStorage.getItem(lastSubKey(module.id)))
          : undefined;
        target = remembered ?? module.subs[0];
      }
      const path = target?.path ?? module.path;
      if (!path) return;
      if (target) {
        try {
          localStorage.setItem(lastSubKey(module.id), target.id);
        } catch {
          /* ignore */
        }
      }
      // Another module: freeze the old screen on top now, before anything
      // changes, so the new one only appears through the diamond open.
      if (module.id !== current?.id) holdScreen();
      select(module.sectionKey, module.index);
      startRouteProgress(path);
      navigate(path);
    },
    [navigate, select, settings.navRememberLastSub, current?.id],
  );

  return { modules, groups, current, currentSub, go };
}
