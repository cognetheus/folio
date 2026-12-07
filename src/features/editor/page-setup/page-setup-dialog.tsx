"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FileCog, RectangleHorizontal, RectangleVertical } from "lucide-react";
import clsx from "clsx";
import { buttonClass } from "@/components/button-styles";
import { Select } from "@/components/select";
import {
  BORDER_COLORS,
  BORDER_STYLES,
  DEFAULT_PAGE_SETTINGS,
  MARGIN_PRESETS,
  PAGE_BACKGROUNDS,
  PAGE_SIZES,
  PAGE_SIZE_KEYS,
  pageDimensions,
  pageSettingsSchema,
  type PageSettings,
} from "@/features/documents/page-settings";

type Side = "top" | "right" | "bottom" | "left";
const SIDES: Side[] = ["top", "right", "bottom", "left"];

/** Validates a draft; returns null when valid, else a map of field path to message. */
export function validatePageSettings(draft: PageSettings): Record<string, string> | null {
  const result = pageSettingsSchema.safeParse(draft);
  if (result.success) return null;
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "form";
    errors[key] ??= issue.message;
  }
  return errors;
}

function presetFor(margins: PageSettings["margins"]): string {
  for (const [key, p] of Object.entries(MARGIN_PRESETS)) {
    if (SIDES.every((s) => p[s] === margins[s])) return key;
  }
  return "custom";
}

const fieldClass =
  "h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent";

export type PageSetupDialogProps = {
  open: boolean;
  settings: PageSettings;
  onApply: (settings: PageSettings) => void;
  onCancel: () => void;
};

/**
 * Page setup on the native modal <dialog> (focus trap, inert background, Escape = cancel).
 * The dropdowns render their lists inside the dialog: a list portalled to <body> would sit behind its top layer.
 */
export function PageSetupDialog({ open, settings, onApply, onCancel }: PageSetupDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [dialogEl, setDialogEl] = useState<HTMLDialogElement | null>(null);
  const attachDialog = useCallback((el: HTMLDialogElement | null) => {
    dialogRef.current = el;
    setDialogEl(el);
  }, []);
  const titleId = useId();
  const [draft, setDraft] = useState<PageSettings>(settings);
  const [marginText, setMarginText] = useState<Record<Side, string>>(() => marginStrings(settings));
  const [openedWith, setOpenedWith] = useState<PageSettings | null>(null);

  // Reset the draft each time the dialog opens.
  if (open && openedWith !== settings) {
    setOpenedWith(settings);
    setDraft(settings);
    setMarginText(marginStrings(settings));
  }
  if (!open && openedWith !== null) setOpenedWith(null);

  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onCancelEvent = (event: Event) => {
      event.preventDefault();
      cancelRef.current();
    };
    dialog.addEventListener("cancel", onCancelEvent);
    return () => dialog.removeEventListener("cancel", onCancelEvent);
  }, []);

  const marginErrors: Partial<Record<Side, string>> = {};
  const margins = { ...draft.margins };
  for (const side of SIDES) {
    const n = Number(marginText[side]);
    if (marginText[side].trim() === "" || !Number.isFinite(n)) marginErrors[side] = "Enter a number in mm.";
    else margins[side] = n;
  }
  const candidate: PageSettings = { ...draft, margins };
  const errors = validatePageSettings(candidate) ?? {};
  for (const side of SIDES) {
    if (!marginErrors[side] && errors[`margins.${side}`]) marginErrors[side] = "Use 5 to 80 mm.";
  }
  const formError = errors.form ?? null;
  const hasErrors = Object.keys(marginErrors).length > 0 || Object.keys(errors).length > 0;

  const update = (patch: Partial<PageSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const updateBorder = (patch: Partial<PageSettings["border"]>) =>
    setDraft((d) => ({ ...d, border: { ...d.border, ...patch } }));
  const setMargins = (m: PageSettings["margins"]) => {
    setDraft((d) => ({ ...d, margins: m }));
    setMarginText(marginStrings({ margins: m }));
  };

  const preset = presetFor(margins);
  const { width, height } = pageDimensions(candidate);
  const scale = 150 / Math.max(width, height);

  return (
    <dialog
      ref={attachDialog}
      aria-labelledby={titleId}
      className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      {open ? (
        <form
          method="dialog"
          className="flex flex-col gap-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!hasErrors) onApply(candidate);
          }}
        >
          <h2 id={titleId} className="text-lg font-semibold">
            Page setup
          </h2>
          <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1 text-sm">
                  <span className="font-medium" aria-hidden>Page size</span>
                  <Select
                    container={dialogEl}
                    ariaLabel="Page size"
                    value={draft.size}
                    onValueChange={(value) => update({ size: value as PageSettings["size"] })}
                    options={PAGE_SIZE_KEYS.map((key) => ({
                      value: key,
                      label: PAGE_SIZES[key].label,
                      description: PAGE_SIZES[key].description,
                    }))}
                  />
                </div>
                <div className="flex flex-col gap-1 text-sm">
                  <span className="font-medium" aria-hidden="true">
                    Orientation
                  </span>
                  <div className="flex gap-2" role="radiogroup" aria-label="Orientation">
                    {(["portrait", "landscape"] as const).map((o) => {
                      const Icon = o === "portrait" ? RectangleVertical : RectangleHorizontal;
                      return (
                        <button
                          key={o}
                          type="button"
                          role="radio"
                          aria-checked={draft.orientation === o}
                          onClick={() => update({ orientation: o })}
                          className={buttonClass(
                            draft.orientation === o ? "primary" : "secondary",
                            "md",
                            "flex-1 capitalize",
                          )}
                        >
                          <Icon aria-hidden="true" className="size-4" />
                          {o === "portrait" ? "Portrait" : "Landscape"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="mb-1 font-medium">Margins</legend>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(MARGIN_PRESETS).map(([key, p]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={preset === key}
                      onClick={() => setMargins({ top: p.top, right: p.right, bottom: p.bottom, left: p.left })}
                      className={buttonClass(preset === key ? "primary" : "secondary", "sm")}
                    >
                      {p.label}
                    </button>
                  ))}
                  <span className="self-center text-ink-muted">{preset === "custom" ? "Custom" : null}</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {SIDES.map((side) => (
                    <label key={side} className="flex flex-col gap-1">
                      <span className="capitalize">{side} (mm)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min={5}
                        max={80}
                        className={clsx(fieldClass, marginErrors[side] && "border-danger")}
                        value={marginText[side]}
                        aria-invalid={marginErrors[side] ? true : undefined}
                        aria-describedby={marginErrors[side] ? `${titleId}-m-${side}` : undefined}
                        onChange={(e) => setMarginText((t) => ({ ...t, [side]: e.target.value }))}
                      />
                      {marginErrors[side] ? (
                        <span id={`${titleId}-m-${side}`} className="text-xs text-danger">
                          {marginErrors[side]}
                        </span>
                      ) : null}
                    </label>
                  ))}
                </div>
                {formError ? (
                  <p role="alert" className="text-xs text-danger">
                    {formError}
                  </p>
                ) : null}
              </fieldset>

              <fieldset className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <legend className="mb-1 font-medium">Border</legend>
                <div className="flex flex-col gap-1">
                  <span aria-hidden>Style</span>
                  <Select
                    container={dialogEl}
                    ariaLabel="Border style"
                    value={draft.border.style}
                    onValueChange={(value) => updateBorder({ style: value as PageSettings["border"]["style"] })}
                    options={BORDER_STYLES.map((style) => ({
                      value: style,
                      label: style === "none" ? "None" : style[0].toUpperCase() + style.slice(1),
                    }))}
                  />
                </div>
                <label className="flex flex-col gap-1">
                  <span>Width (px)</span>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={6}
                    className={fieldClass}
                    value={draft.border.width}
                    disabled={draft.border.style === "none"}
                    onChange={(e) => updateBorder({ width: clamp(Number(e.target.value), 0.5, 6) })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span>Inset (mm)</span>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={30}
                    className={fieldClass}
                    value={draft.border.inset}
                    disabled={draft.border.style === "none"}
                    onChange={(e) => updateBorder({ inset: clamp(Number(e.target.value), 0, 30) })}
                  />
                </label>
                <div className="flex flex-col gap-1" role="radiogroup" aria-label="Border colour">
                  <span aria-hidden="true">Colour</span>
                  <div className="flex flex-wrap gap-1">
                    {BORDER_COLORS.map((c) => (
                      <Swatch
                        key={c}
                        color={c}
                        label={`Border colour ${c}`}
                        selected={draft.border.color === c}
                        disabled={draft.border.style === "none"}
                        onSelect={() => updateBorder({ color: c })}
                      />
                    ))}
                  </div>
                </div>
              </fieldset>

              <div className="flex flex-col gap-1 text-sm" role="radiogroup" aria-label="Page background">
                <span className="font-medium" aria-hidden="true">
                  Background
                </span>
                <div className="flex gap-2">
                  {PAGE_BACKGROUNDS.map((c) => (
                    <Swatch
                      key={c}
                      color={c}
                      label={`Page background ${c}`}
                      selected={draft.backgroundColor === c}
                      onSelect={() => update({ backgroundColor: c })}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center gap-2" aria-hidden="true">
              <span className="text-xs text-ink-muted">Preview</span>
              <div className="flex size-40 items-center justify-center rounded-md bg-sunk">
                <div
                  data-testid="page-setup-preview"
                  className="relative shadow ring-1 ring-line"
                  style={{ width: width * scale, height: height * scale, backgroundColor: draft.backgroundColor }}
                >
                  {draft.border.style !== "none" ? (
                    <div
                      className="absolute"
                      style={{
                        inset: draft.border.inset * scale,
                        border: `${Math.max(1, draft.border.width / 2)}px ${draft.border.style} ${draft.border.color}`,
                      }}
                    />
                  ) : null}
                  <div
                    className="absolute bg-[repeating-linear-gradient(#cbd5e1_0_1px,transparent_1px_4px)] opacity-80"
                    style={{
                      top: margins.top * scale,
                      right: margins.right * scale,
                      bottom: margins.bottom * scale,
                      left: margins.left * scale,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
            <button type="button" className={buttonClass("ghost")} onClick={() => {
                setDraft(DEFAULT_PAGE_SETTINGS);
                setMarginText(marginStrings(DEFAULT_PAGE_SETTINGS));
              }}>
              Reset to defaults
            </button>
            <div className="flex gap-2">
              <button type="button" className={buttonClass("secondary")} onClick={onCancel}>
                Cancel
              </button>
              <button type="submit" className={buttonClass("primary")} disabled={hasErrors}>
                Apply
              </button>
            </div>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}

function marginStrings(s: Pick<PageSettings, "margins">): Record<Side, string> {
  return { top: String(s.margins.top), right: String(s.margins.right), bottom: String(s.margins.bottom), left: String(s.margins.left) };
}

function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function Swatch({
  color,
  label,
  selected,
  disabled,
  onSelect,
}: {
  color: string;
  label: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={color}
      disabled={disabled}
      onClick={onSelect}
      className={clsx(
        "size-6 rounded-full border border-line-strong disabled:opacity-40",
        selected && "ring-2 ring-accent ring-offset-1",
      )}
      style={{ backgroundColor: color }}
    />
  );
}

/** Toolbar trigger: opens the page setup dialog and reports applied settings. Hidden for viewers by the caller. */
export function PageSetupButton({
  settings,
  onChange,
  disabled,
}: {
  settings: PageSettings;
  onChange: (settings: PageSettings) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Page setup"
        title="Page setup"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={buttonClass("ghost", "sm")}
      >
        <FileCog aria-hidden="true" className="size-4" />
        <span className="hidden sm:inline">Page</span>
      </button>
      <PageSetupDialog
        open={open}
        settings={settings}
        onCancel={() => setOpen(false)}
        onApply={(next) => {
          setOpen(false);
          onChange(next);
        }}
      />
    </>
  );
}
