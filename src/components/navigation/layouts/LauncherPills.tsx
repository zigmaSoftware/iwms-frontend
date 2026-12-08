import { useState } from "react";
import Launcher from "../primitives/Launcher";
import SwitcherShell from "../primitives/SwitcherShell";
import { ModuleBar } from "./switcherParts";
import type { NavShellProps } from "../types";

/** 7. launcher-pills: searchable bubble launcher, submodules as pills. */
export default function LauncherPills({ model, settings, children }: NavShellProps) {
  const [open, setOpen] = useState(false);
  return (
    <SwitcherShell bar={<ModuleBar model={model} settings={settings} onOpen={() => setOpen(true)} expanded={open} />}>
      {children}
      <Launcher
        open={open}
        onClose={() => setOpen(false)}
        groups={model.groups}
        current={model.current}
        settings={settings}
        onSelect={(m) => model.go(m)}
      />
    </SwitcherShell>
  );
}
