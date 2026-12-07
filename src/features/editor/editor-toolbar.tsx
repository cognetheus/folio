"use client";

import type { ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import clsx from "clsx";
import { useIsApplePlatform } from "./use-client-env";
import { Select } from "@/components/select";
import { ColorPicker } from "./formatting/color-picker";
import { LinkControl } from "./formatting/link-control";
import {
  FONT_FAMILIES,
  FONT_FAMILY_VALUES,
  FONT_SIZES,
  FONT_SIZE_VALUES,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_VALUES,
  TEXT_ALIGNS,
  TEXT_COLORS,
  TEXT_COLOR_VALUES,
  type TextAlign,
} from "./formatting/constants";

type BlockType = "paragraph" | "h1" | "h2" | "h3" | "other";

interface ToolbarState {
  editable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isBold: boolean;
  canBold: boolean;
  isItalic: boolean;
  canItalic: boolean;
  isUnderline: boolean;
  canUnderline: boolean;
  isStrike: boolean;
  canStrike: boolean;
  isBulletList: boolean;
  canBulletList: boolean;
  isOrderedList: boolean;
  canOrderedList: boolean;
  isLink: boolean;
  canLink: boolean;
  blockType: BlockType;
  canSetBlock: boolean;
  /** Allowlisted value under the selection, "" for default or mixed. */
  fontFamily: string;
  fontSize: string;
  color: string | null;
  highlight: string | null;
  textAlign: TextAlign;
  canAlign: boolean;
}

const DISABLED_STATE: ToolbarState = {
  editable: false,
  canUndo: false,
  canRedo: false,
  isBold: false,
  canBold: false,
  isItalic: false,
  canItalic: false,
  isUnderline: false,
  canUnderline: false,
  isStrike: false,
  canStrike: false,
  isBulletList: false,
  canBulletList: false,
  isOrderedList: false,
  canOrderedList: false,
  isLink: false,
  canLink: false,
  blockType: "paragraph",
  canSetBlock: false,
  fontFamily: "",
  fontSize: "",
  color: null,
  highlight: null,
  textAlign: "left",
  canAlign: false,
};

function pick(value: unknown, allowed: readonly string[]): string | null {
  return typeof value === "string" && allowed.includes(value) ? value : null;
}

function readState(editor: Editor | null): ToolbarState {
  if (!editor || editor.isDestroyed) return DISABLED_STATE;
  const editable = editor.isEditable;
  const can = editor.can();
  let blockType: BlockType = "other";
  if (editor.isActive("paragraph")) blockType = "paragraph";
  for (const level of [1, 2, 3] as const) {
    if (editor.isActive("heading", { level })) blockType = `h${level}`;
  }
  const textStyle = editor.getAttributes("textStyle");
  const textAlign = TEXT_ALIGNS.find((a) => a.value !== "left" && editor.isActive({ textAlign: a.value }))?.value ?? "left";
  return {
    editable,
    canUndo: editable && can.undo(),
    canRedo: editable && can.redo(),
    isBold: editor.isActive("bold"),
    canBold: editable && can.toggleBold(),
    isItalic: editor.isActive("italic"),
    canItalic: editable && can.toggleItalic(),
    isUnderline: editor.isActive("underline"),
    canUnderline: editable && can.toggleUnderline(),
    isStrike: editor.isActive("strike"),
    canStrike: editable && can.toggleStrike(),
    isBulletList: editor.isActive("bulletList"),
    canBulletList: editable && can.toggleBulletList(),
    isOrderedList: editor.isActive("orderedList"),
    canOrderedList: editable && can.toggleOrderedList(),
    isLink: editor.isActive("link"),
    canLink: editable && can.setLink({ href: "https://example.com" }),
    blockType,
    canSetBlock: editable && (can.setParagraph() || can.toggleHeading({ level: 1 })),
    fontFamily: pick(textStyle.fontFamily, FONT_FAMILY_VALUES) ?? "",
    fontSize: pick(textStyle.fontSize, FONT_SIZE_VALUES) ?? "",
    color: pick(textStyle.color, TEXT_COLOR_VALUES),
    highlight: editor.isActive("highlight") ? pick(editor.getAttributes("highlight").color, HIGHLIGHT_COLOR_VALUES) : null,
    textAlign,
    canAlign: editable && can.setTextAlign("left"),
  };
}

function shortcut(apple: boolean, keys: string[]): string {
  if (apple) {
    const symbols: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥" };
    return keys.map((key) => symbols[key] ?? key).join("");
  }
  return keys.map((key) => (key === "Mod" ? "Ctrl" : key)).join("+");
}

const ALIGN_ICONS: Record<TextAlign, ReactNode> = {
  left: <AlignLeft aria-hidden size={17} />,
  center: <AlignCenter aria-hidden size={17} />,
  right: <AlignRight aria-hidden size={17} />,
  justify: <AlignJustify aria-hidden size={17} />,
};

const ALIGN_KEYS: Record<TextAlign, string> = { left: "L", center: "E", right: "R", justify: "J" };

export function EditorToolbar({ editor }: { editor: Editor | null }) {
  const apple = useIsApplePlatform();
  const state = useEditorState({ editor, selector: ({ editor }) => readState(editor) }) ?? DISABLED_STATE;

  const run = (fn: (editor: Editor) => void) => {
    if (editor && !editor.isDestroyed) fn(editor);
  };

  // Radix returns focus to its trigger on close; send it back to the editor instead.
  // ProseMirror keeps its selection while blurred, so focus() restores it.
  const refocus = (event: Event) => {
    event.preventDefault();
    run((ed) => ed.commands.focus());
  };

  const onBlockChange = (value: string) =>
    run((ed) => {
      const chain = ed.chain().focus();
      if (value === "paragraph") chain.setParagraph().run();
      else if (value === "h1") chain.setHeading({ level: 1 }).run();
      else if (value === "h2") chain.setHeading({ level: 2 }).run();
      else if (value === "h3") chain.setHeading({ level: 3 }).run();
    });

  const onFontChange = (value: string) =>
    run((ed) => {
      if (value) ed.chain().focus().setFontFamily(value).run();
      else ed.chain().focus().unsetFontFamily().run();
    });

  const onSizeChange = (value: string) =>
    run((ed) => {
      if (value) ed.chain().focus().setFontSize(value).run();
      else ed.chain().focus().unsetFontSize().run();
    });

  const blockTitle = [
    `Paragraph (${shortcut(apple, ["Mod", "Alt", "0"])})`,
    `Heading 1 (${shortcut(apple, ["Mod", "Alt", "1"])})`,
    `Heading 2 (${shortcut(apple, ["Mod", "Alt", "2"])})`,
    `Heading 3 (${shortcut(apple, ["Mod", "Alt", "3"])})`,
  ].join(", ");

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      aria-orientation="horizontal"
      className="flex flex-wrap items-center gap-x-1 gap-y-1 px-3 py-1.5 sm:px-4"
    >
      <Group>
        <ToolbarButton
          label="Undo"
          title={`Undo (${shortcut(apple, ["Mod", "Z"])})`}
          disabled={!state.canUndo}
          onClick={() => run((ed) => ed.chain().focus().undo().run())}
        >
          <Undo2 aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Redo"
          title={`Redo (${shortcut(apple, ["Mod", "Shift", "Z"])})`}
          disabled={!state.canRedo}
          onClick={() => run((ed) => ed.chain().focus().redo().run())}
        >
          <Redo2 aria-hidden size={17} />
        </ToolbarButton>
      </Group>

      <Divider />

      <Group>
        <Select
          ariaLabel="Text style"
          title={blockTitle}
          size="sm"
          value={state.blockType}
          disabled={!state.canSetBlock}
          onValueChange={onBlockChange}
          onCloseAutoFocus={refocus}
          className="w-[7.5rem]"
          options={[
            { value: "paragraph", label: "Paragraph" },
            { value: "h1", label: "Heading 1" },
            { value: "h2", label: "Heading 2" },
            { value: "h3", label: "Heading 3" },
            ...(state.blockType === "other" ? [{ value: "other", label: "Other", disabled: true }] : []),
          ]}
        />
        <Select
          ariaLabel="Font"
          title="Font"
          size="sm"
          value={state.fontFamily}
          disabled={!state.editable}
          onValueChange={onFontChange}
          onCloseAutoFocus={refocus}
          className="w-[8.5rem]"
          triggerStyle={state.fontFamily ? { fontFamily: state.fontFamily } : undefined}
          options={[
            { value: "", label: "Default font" },
            ...FONT_FAMILIES.map((font) => ({ value: font.value, label: font.label, style: { fontFamily: font.value } })),
          ]}
        />
        <Select
          ariaLabel="Font size"
          title="Font size"
          size="sm"
          value={state.fontSize}
          disabled={!state.editable}
          onValueChange={onSizeChange}
          onCloseAutoFocus={refocus}
          className="w-[4.75rem] tabular-nums"
          options={[{ value: "", label: "Size" }, ...FONT_SIZES.map((size) => ({ value: `${size}px`, label: String(size) }))]}
        />
      </Group>

      <Divider />

      <Group>
        <ToolbarButton
          label="Bold"
          title={`Bold (${shortcut(apple, ["Mod", "B"])})`}
          pressed={state.isBold}
          disabled={!state.canBold}
          onClick={() => run((ed) => ed.chain().focus().toggleBold().run())}
        >
          <Bold aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          title={`Italic (${shortcut(apple, ["Mod", "I"])})`}
          pressed={state.isItalic}
          disabled={!state.canItalic}
          onClick={() => run((ed) => ed.chain().focus().toggleItalic().run())}
        >
          <Italic aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          title={`Underline (${shortcut(apple, ["Mod", "U"])})`}
          pressed={state.isUnderline}
          disabled={!state.canUnderline}
          onClick={() => run((ed) => ed.chain().focus().toggleUnderline().run())}
        >
          <Underline aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          title={`Strikethrough (${shortcut(apple, ["Mod", "Shift", "S"])})`}
          pressed={state.isStrike}
          disabled={!state.canStrike}
          onClick={() => run((ed) => ed.chain().focus().toggleStrike().run())}
        >
          <Strikethrough aria-hidden size={17} />
        </ToolbarButton>
        <ColorPicker
          label="Text color"
          title="Text color"
          kind="text"
          icon={<Baseline aria-hidden size={15} />}
          value={state.color}
          colors={TEXT_COLORS}
          clearLabel="Default"
          disabled={!state.editable}
          onSelect={(color) =>
            run((ed) => {
              if (color) ed.chain().focus().setColor(color).run();
              else ed.chain().focus().unsetColor().run();
            })
          }
        />
        <ColorPicker
          label="Highlight color"
          title="Highlight color"
          kind="highlight"
          icon={<Highlighter aria-hidden size={15} />}
          value={state.highlight}
          colors={HIGHLIGHT_COLORS}
          clearLabel="None"
          disabled={!state.editable}
          onSelect={(color) =>
            run((ed) => {
              if (color) ed.chain().focus().setHighlight({ color }).run();
              else ed.chain().focus().unsetHighlight().run();
            })
          }
        />
        <LinkControl
          editor={editor}
          title={`Link (${shortcut(apple, ["Mod", "K"])})`}
          isActive={state.isLink}
          disabled={!state.canLink}
        />
      </Group>

      <Divider />

      <Group>
        {TEXT_ALIGNS.map((align) => (
          <ToolbarButton
            key={align.value}
            label={align.label}
            title={`${align.label} (${shortcut(apple, ["Mod", "Shift", ALIGN_KEYS[align.value]])})`}
            pressed={state.canAlign && state.textAlign === align.value}
            disabled={!state.canAlign}
            onClick={() => run((ed) => ed.chain().focus().setTextAlign(align.value).run())}
          >
            {ALIGN_ICONS[align.value]}
          </ToolbarButton>
        ))}
      </Group>

      <Divider />

      <Group>
        <ToolbarButton
          label="Bulleted list"
          title={`Bulleted list (${shortcut(apple, ["Mod", "Shift", "8"])})`}
          pressed={state.isBulletList}
          disabled={!state.canBulletList}
          onClick={() => run((ed) => ed.chain().focus().toggleBulletList().run())}
        >
          <List aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          title={`Numbered list (${shortcut(apple, ["Mod", "Shift", "7"])})`}
          pressed={state.isOrderedList}
          disabled={!state.canOrderedList}
          onClick={() => run((ed) => ed.chain().focus().toggleOrderedList().run())}
        >
          <ListOrdered aria-hidden size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Clear formatting"
          title="Clear formatting"
          disabled={!state.editable}
          onClick={() => run((ed) => ed.chain().focus().unsetAllMarks().clearNodes().unsetTextAlign().run())}
        >
          <RemoveFormatting aria-hidden size={17} />
        </ToolbarButton>
      </Group>
    </div>
  );
}

/** Keeps related controls together when the toolbar wraps. */
function Group({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 items-center gap-1">{children}</div>;
}

function Divider() {
  return <span aria-hidden className="mx-1 hidden h-5 w-px shrink-0 bg-line sm:block" />;
}

interface ToolbarButtonProps {
  label: string;
  title: string;
  /** Omit for action buttons (undo/redo); set for toggles. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ToolbarButton({ label, title, pressed, disabled, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title}
      disabled={disabled}
      // Keep the editor selection when clicking toolbar buttons.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={clsx(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors",
        "disabled:cursor-default disabled:text-ink-faint disabled:opacity-60",
        pressed ? "bg-accent-soft text-accent" : "text-ink-muted enabled:hover:bg-sunk enabled:hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
