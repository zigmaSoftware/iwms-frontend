import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { useNavLayout } from "@/contexts/NavLayoutContext";
import { DEFAULT_LAYOUT, NAV_LAYOUTS } from "./navLayouts";
import LayoutPreview from "./LayoutPreview";
import type { NavFamily, NavLayoutId, NavSettings } from "./types";
import { segmentButton, segmentGroup } from "./appearanceStyles";

const FAMILIES: { id: NavFamily; title: string }[] = [
  { id: "sidebar", title: "Sidebar and top menus" },
  { id: "module-switcher", title: "Bubble launcher + page pills" },
];

// Which options matter for which layouts (doc section 7).
const PILL_LAYOUTS: NavLayoutId[] = ["classic-bar", "launcher-pills"];

export function SettingRow({
  title,
  hint,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start justify-between gap-4 py-1.5", disabled ? "opacity-50" : "cursor-pointer")}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-(--admin-text)">{title}</span>
        {hint && <span className="block text-xs leading-snug text-(--admin-mutedText)">{hint}</span>}
      </span>
      <Switch className="mt-0.5 shrink-0" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

/** Navigation layout cards (Appearance > Navigation). */
export default function NavLayoutPicker() {
  const { settings, layout, activeLayout, update } = useNavLayout();
  const { toast } = useToast();

  const choose = (id: NavLayoutId) => {
    if (id === settings.navLayout) return;
    const previous = settings.navLayout;
    update({ navLayout: id });
    toast({
      title: "Layout changed",
      description: NAV_LAYOUTS.find((l) => l.id === id)?.label,
      duration: 6000,
      action: (
        <ToastAction altText="Undo layout change" onClick={() => update({ navLayout: previous })}>
          Undo
        </ToastAction>
      ),
    });
  };

  return (
    <div className="space-y-3">
      {FAMILIES.map((f) => (
        <fieldset key={f.id}>
          <legend className="mb-1.5 text-[11px] font-medium text-(--admin-mutedText)">{f.title}</legend>
          <div role="radiogroup" aria-label={f.title} className="grid grid-cols-3 gap-2">
            {NAV_LAYOUTS.filter((l) => l.family === f.id).map((l) => {
              const on = settings.navLayout === l.id;
              return (
                <label
                  key={l.id}
                  title={`${l.description} Best for: ${l.bestFor}.`}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-xl border p-1.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-300",
                    on
                      ? "border-green-500 bg-green-50 dark:border-green-400 dark:bg-green-400/10"
                      : "border-(--admin-border) hover:bg-(--admin-surfaceMuted)",
                  )}
                >
                  <input type="radio" name="navLayout" value={l.id} checked={on} onChange={() => choose(l.id)} className="sr-only" />
                  <LayoutPreview id={l.id} />
                  <span className={cn("text-[11px] font-semibold leading-tight", on ? "text-green-700 dark:text-green-300" : "text-(--admin-text)")}>
                    {l.shortLabel}
                    {l.id === DEFAULT_LAYOUT && <span className="font-normal text-(--admin-mutedText)"> · Default</span>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <p className="text-xs text-(--admin-mutedText)">{layout.description}</p>
      {activeLayout.id !== layout.id && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          This screen is narrow, so “{activeLayout.shortLabel}” is shown for now. Your choice returns on a wider screen.
        </p>
      )}
    </div>
  );
}

/** Workspace + menu options (Appearance > Workspace). */
export function NavOptions() {
  const { settings, update } = useNavLayout();
  const set = <K extends keyof NavSettings>(key: K, value: NavSettings[K]) => update({ [key]: value });
  const pills = PILL_LAYOUTS.includes(settings.navLayout);

  return (
    <div className="space-y-1">
      <SettingRow
        title="Workspace mode"
        hint="Keep the screens you open as tabs below the menu: each tab keeps its place and unsaved entries while you work in another."
        checked={settings.navWorkspaceTabs}
        onChange={(v) => set("navWorkspaceTabs", v)}
      />
      <SettingRow
        title="Remember last page"
        hint="Opening a module goes back to the page you last used in it."
        checked={settings.navRememberLastSub}
        onChange={(v) => set("navRememberLastSub", v)}
      />

      <div className="flex items-center justify-between gap-4 py-1.5">
        <span className="text-sm font-semibold text-(--admin-text)">Menu icons</span>
        <div className={cn(segmentGroup, "grid-cols-2")}>
          {(["lucide", "emoji"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={settings.navIconStyle === v} onClick={() => set("navIconStyle", v)} className={segmentButton(settings.navIconStyle === v)}>
              {v === "lucide" ? "Line" : "Emoji"}
            </button>
          ))}
        </div>
      </div>

      <div className={cn("flex items-center justify-between gap-4 py-1.5", !pills && "opacity-50")}>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-(--admin-text)">Page tabs before “+N more”</span>
          <span className="block text-xs text-(--admin-mutedText)">Only for layouts with page pills.</span>
        </span>
        <select
          disabled={!pills}
          value={settings.navPillsVisible}
          onChange={(e) => set("navPillsVisible", Number(e.target.value))}
          className="h-8 rounded-lg border border-(--admin-border) bg-(--admin-surfaceAlt) px-2 text-sm text-(--admin-text) outline-none focus-visible:ring-2 focus-visible:ring-green-300"
        >
          {[3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
