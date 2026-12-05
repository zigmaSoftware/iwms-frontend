import { useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, KeyRound, LogOut, Palette, UserRound } from "lucide-react";
import { useUser } from "@/contexts/UserContext";
import { clearAuthSession } from "@/utils/authStorage";
import { endLoginSession } from "@/utils/loginSession";
import { startSignOutSplash } from "@/components/auth/welcomeSplashStore";
import { sessionStore } from "@/utils/sessionStore";
import { USER_ROLE_STORAGE_KEY } from "@/types/roles";
import { useTheme } from "@/contexts/ThemeContext";
import { cn } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import AppearancePanel from "./AppearancePanel";
import ProfileDialog from "./ProfileDialog";
import ChangePasswordDialog from "./ChangePasswordDialog";

type DialogKey = "appearance" | "profile" | "password" | null;

const formatRole = (role: string) => role.replace(/[_-]+/g, " ").trim();

export type UserMenuViewSwitch = {
  label: string;
  icon: ComponentType<{ className?: string }>;
  onSelect: () => void;
};

type UserDropdownProps = {
  /** "Switch to Dashboard / Admin view" entry, when the user may switch. */
  viewSwitch?: UserMenuViewSwitch | null;
  /** Show language + theme inside the menu (phones, where the bar hides them). */
  compactPreferences?: boolean;
};

export default function UserDropdown({ viewSwitch = null, compactPreferences = false }: UserDropdownProps = {}) {
  const { t } = useTranslation();
  const { user, setUser } = useUser();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogKey>(null);

  const displayName = user?.name || "User";
  const email = user?.email || "";
  const role = sessionStore.getItem(USER_ROLE_STORAGE_KEY) ?? "";
  const initial = displayName.trim().charAt(0).toUpperCase() || "?";

  function handleSignOut() {
    setMenuOpen(false);
    // A circle closes over the page while the session ends, then the
    // sign-in page is shown.
    startSignOutSplash({
      to: "/auth",
      endSession: () => endLoginSession("admin", "manual"),
      clearSession: () => {
        clearAuthSession();
        setUser(null);
      },
    });
  }

  const openDialog = (key: DialogKey) => {
    setMenuOpen(false);
    setDialog(key);
  };

  const items: { key: Exclude<DialogKey, null>; label: string; icon: ComponentType<{ className?: string }> }[] = [
    { key: "appearance", label: "Appearance", icon: Palette },
    { key: "profile", label: "My profile", icon: UserRound },
    { key: "password", label: "Change password", icon: KeyRound },
  ];

  const itemClass = cn(
    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-colors",
    isDark
      ? "text-slate-200 hover:bg-white/[0.06] focus-visible:bg-white/[0.06]"
      : "text-gray-700 hover:bg-gray-100 focus-visible:bg-gray-100",
  );

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Open user menu"
            className={cn(
              "flex h-10 shrink-0 items-center gap-2 rounded-lg py-1 pl-1 pr-1.5 transition-colors sm:pr-2",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isDark ? "hover:bg-white/[0.07]" : "hover:bg-gray-100",
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-indigo-500 text-sm font-bold text-white">
              {initial}
            </span>
            <span className="hidden min-w-0 flex-col items-start leading-tight sm:flex">
              <span
                className={cn(
                  "max-w-[120px] truncate text-sm font-semibold",
                  isDark ? "text-slate-200" : "text-gray-800",
                )}
              >
                {displayName}
              </span>
              {role && (
                <span
                  className={cn(
                    "max-w-[120px] truncate text-[11px] capitalize",
                    isDark ? "text-slate-400" : "text-gray-500",
                  )}
                >
                  {formatRole(role)}
                </span>
              )}
            </span>
            <ChevronDown
              className={cn(
                "hidden h-4 w-4 transition-transform duration-200 sm:block",
                menuOpen && "rotate-180",
                isDark ? "text-slate-400" : "text-gray-500",
              )}
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={8}
          className={cn(
            "w-[min(18rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border p-0 shadow-xl",
            isDark ? "border-white/10 bg-slate-900" : "border-gray-200 bg-white",
          )}
        >
          {/* Header card */}
          <div className="flex items-center gap-3 bg-linear-to-br from-teal-600 to-indigo-600 px-4 py-4 text-white">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-white/40 bg-white/15 text-base font-bold">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" title={displayName}>
                {displayName}
              </p>
              {email && <p className="truncate text-xs text-white/80">{email}</p>}
              {role && (
                <span
                  className="mt-1 inline-block max-w-full truncate rounded-full bg-white/20 px-2 py-0.5 align-top text-[10px] font-bold uppercase tracking-wide"
                  title={formatRole(role)}
                >
                  {formatRole(role)}
                </span>
              )}
            </div>
          </div>

          {compactPreferences ? (
            <div className={cn("flex items-center gap-2 border-b p-2 md:hidden", isDark ? "border-white/10" : "border-gray-100")}>
              <LanguageSwitcher
                variant="select"
                plain
                className="min-w-0 flex-1"
                triggerClassName="h-9 rounded-lg text-[13px] font-semibold"
              />
              <ThemeToggleButton
                variant="icon"
                className={cn(
                  "h-9 w-9 shrink-0 rounded-lg border",
                  isDark ? "border-white/10 text-gray-300 hover:bg-white/[0.07]" : "border-gray-200 text-gray-600 hover:bg-gray-100",
                )}
              />
            </div>
          ) : null}

          <div role="menu" className="p-1.5">
            {viewSwitch ? (
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  viewSwitch.onSelect();
                }}
                className={itemClass}
              >
                <viewSwitch.icon className={cn("h-4 w-4", isDark ? "text-teal-300" : "text-teal-600")} />
                {viewSwitch.label}
              </button>
            ) : null}
            {items.map(({ key, label, icon: Icon }) => (
              <button key={key} role="menuitem" type="button" onClick={() => openDialog(key)} className={itemClass}>
                <Icon className={cn("h-4 w-4", isDark ? "text-teal-300" : "text-teal-600")} />
                {label}
              </button>
            ))}
          </div>

          <div className={cn("border-t p-1.5", isDark ? "border-white/10" : "border-gray-100")}>
            <button
              role="menuitem"
              type="button"
              onClick={handleSignOut}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-colors",
                isDark
                  ? "text-red-400 hover:bg-red-500/15 focus-visible:bg-red-500/15"
                  : "text-red-600 hover:bg-red-50 focus-visible:bg-red-50",
              )}
            >
              <LogOut className="h-4 w-4" />
              {t("common.sign_out", "Sign out")}
            </button>
          </div>
        </PopoverContent>
      </Popover>

      <AppearancePanel open={dialog === "appearance"} onOpenChange={(o) => !o && setDialog(null)} />
      <ProfileDialog
        open={dialog === "profile"}
        onOpenChange={(o) => !o && setDialog(null)}
        name={displayName}
        email={email}
        role={role}
        initial={initial}
      />
      <ChangePasswordDialog open={dialog === "password"} onOpenChange={(o) => !o && setDialog(null)} />
    </>
  );
}
