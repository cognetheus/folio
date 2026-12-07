import clsx from "clsx";
import { LoaderCircle } from "lucide-react";

/** Inline pending indicator for buttons. Hidden from assistive tech; pair it with text. */
export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle aria-hidden className={clsx("size-4 animate-spin", className)} />;
}
