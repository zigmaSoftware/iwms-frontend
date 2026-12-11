import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getStoredAuthUser, getStoredProfile } from "@/utils/authStorage";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  email: string;
  role: string;
  initial: string;
};

const formatRole = (role: string) =>
  role ? role.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "";

export default function ProfileDialog({ open, onOpenChange, name, email, role, initial }: Props) {
  const authUser = getStoredAuthUser();
  const profile = getStoredProfile();

  const rows: [string, string | undefined][] = [
    ["Name", name],
    ["Username", authUser?.username],
    ["Email", email],
    ["Role", formatRole(role)],
    ["Company", profile?.company_name],
    ["Branch", profile?.branch_name],
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>My profile</DialogTitle>
          <DialogDescription className="sr-only">Your account details</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-teal-500 to-indigo-500 text-xl font-bold text-white">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{name || "—"}</p>
            <p className="truncate text-sm text-muted-foreground">{email || "—"}</p>
          </div>
        </div>

        <dl className="divide-y rounded-xl border">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 px-3 py-2.5 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="truncate text-right font-medium">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
