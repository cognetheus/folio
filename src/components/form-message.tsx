import clsx from "clsx";
import { CircleAlert, CircleCheck } from "lucide-react";

/** Inline error or success message. Errors use role="alert", success uses role="status". */
export function FormMessage({
  tone,
  children,
  className,
  id,
}: {
  tone: "error" | "success";
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  const Icon = tone === "error" ? CircleAlert : CircleCheck;
  return (
    <p
      id={id}
      role={tone === "error" ? "alert" : "status"}
      className={clsx(
        "flex items-start gap-1.5 text-sm",
        tone === "error" ? "text-danger" : "text-success",
        className,
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
