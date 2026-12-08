import { useTheme } from "next-themes";
import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * App-wide toast host. The accent border per type and the auto-dismiss
 * progress bar live in index.css ([data-sonner-toast] rules) so every
 * `toast.*` / `Notify.fire(...)` call picks them up without changes.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="bottom-right"
      closeButton
      gap={10}
      toastOptions={{
        classNames: {
          toast:
            "group toast relative !rounded-xl group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-[0_24px_48px_-12px_rgba(15,23,42,0.22)]",
          title: "!text-[13px] !font-semibold",
          description: "!text-xs group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          closeButton:
            "group-[.toast]:!border-border group-[.toast]:!bg-background group-[.toast]:!text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

// `toast` is intentionally re-exported for the app-wide Notify adapter.
// eslint-disable-next-line react-refresh/only-export-components
export { Toaster, toast };
