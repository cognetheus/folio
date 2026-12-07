"use client";

import type { ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Bold, Italic, List, ListOrdered, Redo2, Underline, Undo2 } from "lucide-react";
import clsx from "clsx";
import { useIsApplePlatform } from "./use-client-env";

type BlockType = "paragraph" | "h1" | "h2" | "h3" | "other";

interface ToolbarState {
  canUndo: boolean;
  canRedo: boolean;
  isBold: boolean;
  canBold: boolean;
  isItalic: boolean;
  canItalic: boolean;
  isUnderline: boolean;
  canUnderline: boolean;
  isBulletList: boolean;
  canBulletList: boolean;
  isOrderedList: boolean;
  canOrderedList: boolean;
  blockType: BlockType;
  canSetBlock: boolean;
}

const DISABLED_STATE: ToolbarState = {
  canUndo: false,
  canRedo: false,
  isBold: false,
  canBold: false,
  isItalic: false,
  canItalic: false,
  isUnderline: false,
  canUnderline: false,
  isBulletList: false,
  canBulletList: false,
  isOrderedList: false,
  canOrderedList: false,
  blockType: "paragraph",
  canSetBlock: false,
};

function readState(editor: Editor | null): ToolbarState {
  if (!editor || editor.isDestroyed) return DISABLED_STATE;
  const editable = editor.isEditable;
  const can = editor.can();
  let blockType: BlockType = "other";
  if (editor.isActive("paragraph")) blockType = "paragraph";
  for (const level of [1, 2, 3] as const) {
    if (editor.isActive("heading", { level })) blockType = `h${level}`;
  }
  return {
    canUndo: editable && can.undo(),
    canRedo: editable && can.redo(),
    isBold: editor.isActive("bold"),
    canBold: editable && can.toggleBold(),
    isItalic: editor.isActive("italic"),
    canItalic: editable && can.toggleItalic(),
    isUnderline: editor.isActive("underline"),
    canUnderline: editable && can.toggleUnderline(),
    isBulletList: editor.isActive("bulletList"),
    canBulletList: editable && can.toggleBulletList(),
    isOrderedList: editor.isActive("orderedList"),
    canOrderedList: editable && can.toggleOrderedList(),
    blockType,
    canSetBlock: editable && (can.setParagraph() || can.toggleHeading({ level: 1 })),
  };
}

function shortcut(apple: boolean, keys: string[]): string {
  if (apple) {
    const symbols: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥" };
    return keys.map((key) => symbols[key] ?? key).join("");
  }
  return keys.map((key) => (key === "Mod" ? "Ctrl" : key)).join("+");
}

export function EditorToolbar({ editor }: { editor: Editor | null }) {
  const apple = useIsApplePlatform();
  const state = useEditorState({ editor, selector: ({ editor }) => readState(editor) }) ?? DISABLED_STATE;

  const run = (fn: (editor: Editor) => void) => {
    if (editor && !editor.isDestroyed) fn(editor);
  };

  const onBlockChange = (value: string) =>
    run((ed) => {
      const chain = ed.chain().focus();
      if (value === "paragraph") chain.setParagraph().run();
      else if (value === "h1") chain.setHeading({ level: 1 }).run();
      else if (value === "h2") chain.setHeading({ level: 2 }).run();
      else if (value === "h3") chain.setHeading({ level: 3 }).run();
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
      className="flex items-center gap-1 overflow-x-auto px-3 py-1.5 sm:px-4 [scrollbar-width:thin]"
    >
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

      <Divider />

      <select
        aria-label="Text style"
        title={blockTitle}
        value={state.blockType}
        disabled={!state.canSetBlock}
        onChange={(event) => onBlockChange(event.target.value)}
        className="h-8 shrink-0 rounded-md border border-transparent bg-transparent pl-2 pr-1 text-sm text-ink hover:bg-sunk disabled:text-ink-faint disabled:hover:bg-transparent"
      >
        <option value="paragraph">Paragraph</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        {state.blockType === "other" && (
          <option value="other" disabled>
            Other
          </option>
        )}
      </select>

      <Divider />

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

      <Divider />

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
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />;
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
