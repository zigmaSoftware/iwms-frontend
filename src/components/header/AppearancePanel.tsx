import { useEffect, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Moon, RotateCcw, Sun, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/contexts/ThemeContext";
import { useOptionalNavLayout } from "@/contexts/NavLayoutContext";
import { SheetOverlay, SheetPortal } from "@/components/ui/sheet";
import NavLayoutPicker, { NavOptions, SettingRow } from "@/components/navigation/NavLayoutPicker";
import { segmentButton, segmentGroup } from "@/components/navigation/appearanceStyles";
import {
  ANIMATIONS,
  DEFAULT_ACCESSIBILITY_PREFS,
  FONTS,
  loadAllFonts,
  saveAccessibilityPrefs,
  updateAccessibilityPrefs,
  useAccessibilityPrefs,
  type TextSize,
  type TopBarStyle,
} from "@/utils/accessibilityPrefs";

const TEXT_SIZES: { value: TextSize; label: string; sample: string }[] = [
  { value: "sm", label: "Small", sample: "text-xs" },
  { value: "md", label: "Default", sample: "text-sm" },
  { value: "lg", label: "Large", sample: "text-base" },
  { value: "xl", label: "Extra large", sample: "text-lg" },
];

const TOP_BARS: { value: TopBarStyle; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "glass", label: "Glass" },
];

const headerButton =
  "grid h-9 w-9 place-items-center rounded-lg text-(--admin-mutedText) outline-none transition-colors hover:bg-(--admin-surfaceMuted) hover:text-(--admin-text) focus-visible:ring-2 focus-visible:ring-green-300";

function Section({ title, hint, aside, children }: { title: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-(--admin-border) px-5 py-4 last:border-b-0">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-(--admin-mutedText)">{title}</h3>
        {aside}
      </div>
      {hint && <p className="-mt-1.5 mb-2.5 text-xs text-(--admin-mutedText)">{hint}</p>}
      {children}
    </section>
  );
}

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

/** Profile menu > Appearance: a side panel whose changes apply instantly and
 *  are saved in this browser. */
export default function AppearancePanel({ open, onOpenChange }: Props) {
  const prefs = useAccessibilityPrefs();
  const { theme, toggleTheme } = useTheme();
  // Navigation layouts exist only inside the admin shell.
  const navLayout = useOptionalNavLayout();
  const osReduce = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const allOn = !prefs.reduceMotion;

  // Font previews need every font loaded.
  useEffect(() => {
    if (open) loadAllFonts();
  }, [open]);

  const resetAll = () => {
    saveAccessibilityPrefs(DEFAULT_ACCESSIBILITY_PREFS);
    navLayout?.reset();
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <SheetPortal>
        <SheetOverlay className="bg-black/20" />
        <DialogPrimitive.Content
          className={cn(
            "fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-sm flex-col border-l border-(--admin-border) bg-(--admin-surfaceAlt) text-(--admin-text) shadow-xl outline-none",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right data-[state=closed]:duration-300 data-[state=open]:duration-300",
          )}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-(--admin-border) px-5 py-3.5">
            <div>
              <DialogPrimitive.Title className="text-lg font-bold leading-tight">Appearance</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-(--admin-mutedText)">
                Changes apply instantly.
              </DialogPrimitive.Description>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleTheme}
                className={headerButton}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                title={theme === "dark" ? "Light mode" : "Dark mode"}
              >
                {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>
              <button type="button" onClick={resetAll} className={headerButton} aria-label="Reset all appearance settings" title="Reset to default">
                <RotateCcw className="h-[18px] w-[18px]" />
              </button>
              <DialogPrimitive.Close
                className={cn(headerButton, "border border-(--admin-border)")}
                aria-label="Close"
              >
                <X className="h-[18px] w-[18px]" />
              </DialogPrimitive.Close>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {navLayout && (
              <>
                <Section title="Navigation">
                  <NavLayoutPicker />
                </Section>
                <Section title="Workspace" hint="How the screens you open are kept.">
                  <NavOptions />
                </Section>
              </>
            )}

            <Section title="Top bar">
              <div className={cn(segmentGroup, "grid-cols-2")}>
                {TOP_BARS.map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    aria-pressed={prefs.topBar === b.value}
                    onClick={() => updateAccessibilityPrefs({ topBar: b.value })}
                    className={segmentButton(prefs.topBar === b.value)}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Motion">
              <SettingRow
                title="Animations"
                hint="One switch for everything: turn it off to stop every animation below at once."
                checked={allOn}
                onChange={(v) => updateAccessibilityPrefs({ reduceMotion: !v })}
              />
              {osReduce && (
                <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-700 dark:bg-amber-400/10 dark:text-amber-300">
                  Your device is set to reduce motion, so animations stay off here.
                </p>
              )}
              <div className={cn("mt-2 space-y-0.5 border-l-2 border-(--admin-border) pl-3", !allOn && "pointer-events-none")}>
                {ANIMATIONS.map((a) => (
                  <SettingRow
                    key={a.key}
                    title={a.label}
                    hint={a.hint}
                    disabled={!allOn}
                    checked={allOn && prefs.animations[a.key]}
                    onChange={(v) => updateAccessibilityPrefs({ animations: { ...prefs.animations, [a.key]: v } })}
                  />
                ))}
              </div>
            </Section>

            <Section title="Font">
              <div className="grid grid-cols-2 gap-2">
                {FONTS.map((f) => {
                  const on = prefs.font === f.value;
                  return (
                    <button
                      key={f.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateAccessibilityPrefs({ font: f.value })}
                      style={{ fontFamily: `"${f.family}", sans-serif` }}
                      className={cn(
                        "flex h-10 items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-green-300",
                        on
                          ? "border-green-500 bg-green-50 font-semibold text-green-700 dark:border-green-400 dark:bg-green-400/10 dark:text-green-300"
                          : "border-(--admin-border) text-(--admin-text) hover:bg-(--admin-surfaceMuted)",
                      )}
                    >
                      <span className="truncate">{f.label}</span>
                      {on && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </Section>

            <Section title="Text size">
              <div className={cn(segmentGroup, "grid-cols-4")}>
                {TEXT_SIZES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={prefs.textSize === s.value}
                    onClick={() => updateAccessibilityPrefs({ textSize: s.value })}
                    className={cn(segmentButton(prefs.textSize === s.value), "flex flex-col items-center gap-0 px-1 leading-tight")}
                  >
                    <span className={cn("font-bold", s.sample)}>Aa</span>
                    <span className="text-[10px]">{s.label}</span>
                  </button>
                ))}
              </div>
            </Section>
          </div>
        </DialogPrimitive.Content>
      </SheetPortal>
    </DialogPrimitive.Root>
  );
}
