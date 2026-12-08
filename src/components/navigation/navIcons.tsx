/* Icons for modules and submodules. Every menu entry has its own icon and
   emoji (navIconTable.ts), so a module never shares a picture with any other
   module or page. `navIconStyle` picks the lucide or the emoji column. */
import { FolderOpen } from "lucide-react";
import { ICON_TABLE, SPARE, type IconDef } from "./navIconTable";
import type { NavModule, NavSettings, NavSub } from "./types";

type IconStyle = NavSettings["navIconStyle"];

// Entries added to the menu later get the next unused spare pair, once, so
// they stay unique and stable for the session.
const assigned: Record<string, IconDef> = {};
let nextSpare = 0;

const iconDefFor = (nameKey: string): IconDef => {
  const known = ICON_TABLE[nameKey];
  if (known) return known;
  if (!assigned[nameKey]) {
    assigned[nameKey] = SPARE[nextSpare] ?? [FolderOpen, "🗂️"];
    nextSpare += 1;
    if (import.meta.env.DEV) {
      console.warn(`[nav] No icon for "${nameKey}" — add it to navIconTable.ts`);
    }
  }
  return assigned[nameKey];
};

const Emoji = ({ char, size }: { char: string; size: number }) => (
  <span aria-hidden style={{ fontSize: size * 0.95, lineHeight: 1 }}>
    {char}
  </span>
);

function NavGlyph({ nameKey, size, style }: { nameKey: string; size: number; style: IconStyle }) {
  const [Icon, emoji] = iconDefFor(nameKey);
  if (style === "emoji") return <Emoji char={emoji} size={size} />;
  return <Icon size={size} strokeWidth={1.75} aria-hidden />;
}

export function ModuleIcon({ module, size, style }: { module: NavModule; size: number; style: IconStyle }) {
  return <NavGlyph nameKey={module.nameKey} size={size} style={style} />;
}

export function SubIcon({ sub, size, style }: { sub: NavSub; size: number; style: IconStyle }) {
  return <NavGlyph nameKey={sub.nameKey} size={size} style={style} />;
}
