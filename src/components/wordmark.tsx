import Image from "next/image";
import clsx from "clsx";

/**
 * The Folio logo from the brand kit (outlined SVG, no font dependency).
 * `tone="light"` is for light surfaces (ink text); `tone="dark"` for dark surfaces (white text).
 * Size it with a height class, e.g. `h-9 w-auto`.
 */
export function Wordmark({
  className,
  tone = "light",
  priority = false,
}: {
  className?: string;
  tone?: "light" | "dark";
  priority?: boolean;
}) {
  return (
    <Image
      src={`/brand/logo-horizontal-${tone}.svg`}
      alt="Folio"
      width={340}
      height={132}
      unoptimized
      priority={priority}
      loading={priority ? "eager" : undefined}
      style={{ width: "auto" }}
      className={clsx("w-auto select-none", className)}
    />
  );
}
