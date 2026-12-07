import type { CSSProperties, ReactNode } from "react";
import clsx from "clsx";
import { pageDimensions, type PageSettings } from "@/features/documents/page-settings";

/** CSS for the page box: real-size page in mm, margins as padding, background colour. */
export function pageStyle(settings: PageSettings): CSSProperties {
  const { width, height } = pageDimensions(settings);
  const m = settings.margins;
  return {
    width: `${width}mm`,
    minHeight: `${height}mm`,
    padding: `${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm`,
    backgroundColor: settings.backgroundColor,
  };
}

/** CSS for the decorative document border, inset from the page edge; null when there is no border. */
export function borderStyle(settings: PageSettings): CSSProperties | null {
  const b = settings.border;
  if (b.style === "none") return null;
  return {
    position: "absolute",
    inset: `${b.inset}mm`,
    border: `${b.width}px ${b.style} ${b.color}`,
    pointerEvents: "none",
  };
}

/**
 * Renders the document page at its real size. Wide pages (A3, landscape) scroll horizontally inside
 * the container instead of overflowing the layout. The paper shadow outline stays separate from the
 * document border, which is an absolutely positioned inner box.
 */
export function PageCanvas({
  settings,
  children,
  className,
}: {
  settings: PageSettings;
  children: ReactNode;
  className?: string;
}) {
  const border = borderStyle(settings);
  return (
    <div className="w-full overflow-x-auto" data-testid="page-canvas-scroll">
      <div
        data-testid="page-canvas"
        data-page-size={settings.size}
        data-orientation={settings.orientation}
        className={clsx("relative mx-auto shadow-sm ring-1 ring-line", className)}
        style={pageStyle(settings)}
      >
        {border ? <div aria-hidden="true" data-testid="page-border" style={border} /> : null}
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}
