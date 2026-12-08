import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/api";
import { useToast } from "@/hooks/use-toast";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

// Mirrors the backend rules in change_password_viewset.py.
const validate = (pw: string): string | null => {
  if (pw.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Z]/.test(pw)) return "Password must contain an uppercase letter.";
  if (!/[a-z]/.test(pw)) return "Password must contain a lowercase letter.";
  if (!/[0-9]/.test(pw)) return "Password must contain a number.";
  return null;
};

const EMPTY = { old: "", next: "", confirm: "" };

export default function ChangePasswordDialog({ open, onOpenChange }: Props) {
  const { toast } = useToast();
  const [values, setValues] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const close = (o: boolean) => {
    if (!o) {
      setValues(EMPTY);
      setError(null);
      setShow(false);
    }
    onOpenChange(o);
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!values.old || !values.next || !values.confirm) return setError("All fields are required.");
    const rule = validate(values.next);
    if (rule) return setError(rule);
    if (values.next !== values.confirm) return setError("New passwords do not match.");
    if (values.next === values.old) return setError("New password must differ from the current one.");

    setSaving(true);
    try {
      await api.post("/auth/change-password/", {
        old_password: values.old,
        new_password: values.next,
        confirm_new_password: values.confirm,
      });
      toast({ title: "Password changed", description: "Use your new password next time you sign in." });
      close(false);
    } catch (err: unknown) {
      const data = (err as { response?: { data?: Record<string, unknown> } })?.response?.data;
      const msg = (data?.message ?? data?.error ?? data?.detail) as string | undefined;
      setError(msg || "Could not change password. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`cp-${key}`}>{label}</Label>
      <Input
        id={`cp-${key}`}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        value={values[key]}
        onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            At least 8 characters, with upper and lower case letters and a number.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {field("old", "Current password", "current-password")}
          {field("next", "New password", "new-password")}
          {field("confirm", "Confirm new password", "new-password")}

          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {show ? "Hide passwords" : "Show passwords"}
          </button>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-500/10 dark:text-red-400">
              {error}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Update password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
