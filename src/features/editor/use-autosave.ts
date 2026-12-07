"use client";

import type { PageSettings } from "@/features/documents/page-settings";
import type { JSONContent } from "@/features/documents/types";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Editor } from "@tiptap/react";
import { getDocumentVersionAction, saveDocumentAction } from "@/features/documents/actions";
import { Autosaver, type SaveStatus } from "./autosave";

interface UseAutosaveArgs {
  documentId: string;
  version: number;
  updatedAt: string;
  editor: Editor | null;
  /** False for read-only viewers: never saves, never guards unload, status stays "idle". Default true. */
  enabled?: boolean;
  /** The document's loaded page settings; later changes go through the returned setPageSettings. */
  pageSettings?: PageSettings;
}

let bypassUnloadGuard = false;

/**
 * Reloads the page without the unsaved-edits prompt. Only for explicit user choices
 * that already confirmed discarding local edits (e.g. "Reload latest" after a conflict).
 */
export function reloadDiscardingLocalEdits() {
  bypassUnloadGuard = true;
  window.location.reload();
}

export interface AutosaveControls {
  status: SaveStatus;
  flush: () => void;
  retry: () => void;
  /** Marks the document dirty with new page settings; saved with the content on the normal debounce. */
  setPageSettings: (settings: PageSettings) => void;
  /** True while edits exist that are not stored yet (dirty, in flight, or refused by the server). */
  hasUnsavedWork: () => boolean;
}

/**
 * Wires an Autosaver to a Tiptap editor: saves ~800ms after the last edit,
 * Mod-S flushes immediately, and a beforeunload prompt guards unsaved edits.
 */
export function useAutosave({
  documentId,
  version,
  updatedAt,
  editor,
  enabled = true,
  pageSettings,
}: UseAutosaveArgs): AutosaveControls {
  // Recreated if `enabled` flips (e.g. the page re-renders with a different role).
  const [saver, setSaver] = useState(
    () => new Autosaver({ documentId, version, updatedAt, save: saveDocumentAction, enabled, pageSettings }),
  );
  const [saverEnabled, setSaverEnabled] = useState(enabled);
  if (saverEnabled !== enabled) {
    setSaverEnabled(enabled);
    setSaver(new Autosaver({ documentId, version, updatedAt, save: saveDocumentAction, enabled, pageSettings }));
  }
  const status = useSyncExternalStore(saver.subscribe, saver.getSnapshot, saver.getSnapshot);

  // Listen for content edits. The "update" event only fires for doc-changing
  // transactions, so the initial content load never schedules a save.
  useEffect(() => {
    if (!editor || !enabled) return;
    // ProseMirror builds attrs as null-prototype objects, which React's Server Action
    // serializer does not treat as plain data. A JSON round-trip yields plain objects.
    saver.attach(() => (editor.isDestroyed ? null : (JSON.parse(JSON.stringify(editor.getJSON())) as JSONContent)));
    const onUpdate = () => saver.markDirty();
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
    };
  }, [editor, saver, enabled]);

  // Mod-S saves now instead of opening the browser's save dialog.
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saver.flush();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saver, enabled]);

  // Warn before closing or reloading the tab with unsaved edits.
  useEffect(() => {
    if (!enabled) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassUnloadGuard || !saver.hasPendingChanges()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saver, enabled]);

  // Browser back/forward can restore a cached page holding an older version. If the server has moved on
  // and nothing was typed here yet, reload so the editor starts from the latest content.
  useEffect(() => {
    let cancelled = false;
    void getDocumentVersionAction(documentId).then((result) => {
      if (cancelled || !result.ok) return;
      if (result.data.version > saver.currentVersion() && !saver.hasPendingChanges()) {
        window.location.reload();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [documentId, saver]);

  // In-app navigation (e.g. the back link): flush pending edits on unmount.
  useEffect(() => () => saver.dispose(), [saver]);

  return {
    status,
    flush: saver.flush,
    retry: saver.retry,
    setPageSettings: saver.setPageSettings,
    hasUnsavedWork: () => saver.hasPendingChanges(),
  };
}
