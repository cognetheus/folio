import type { PageSettings } from "@/features/documents/page-settings";
import type { ActionResult, ErrorCode, JSONContent } from "@/features/documents/types";

export type SaveStatus =
  | { kind: "saved"; savedAt: Date | null }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "error"; code: ErrorCode; message: string; retrying: boolean }
  | { kind: "conflict" }
  /** The server refused the save because the caller can no longer edit (e.g. downgraded to viewer). */
  | { kind: "forbidden" }
  /** Autosave is disabled (read-only view). Nothing is ever saved or shown. */
  | { kind: "idle" };

type SaveFn = (
  documentId: string,
  content: JSONContent,
  expectedVersion: number,
  /** Only passed when the page settings changed since the last save; omitted means "keep stored". */
  pageSettings?: PageSettings,
) => Promise<ActionResult<{ version: number; updatedAt: string }>>;

export interface AutosaverOptions {
  documentId: string;
  version: number;
  /** ISO timestamp of the last server-side update, shown as the initial "Saved" time. */
  updatedAt?: string;
  save: SaveFn;
  debounceMs?: number;
  maxAutoRetries?: number;
  /** When false the saver never saves and stays "idle". Defaults to true. */
  enabled?: boolean;
  /** The document's loaded page settings (the baseline for page-setup changes). */
  pageSettings?: PageSettings;
}

/**
 * Serialized, debounced autosave with optimistic concurrency.
 *
 * - At most one save is in flight. Edits made during a save mark the document
 *   dirty and trigger another save (with the version returned by the server)
 *   once the current one completes.
 * - "unknown" failures are retried automatically with exponential backoff.
 * - A version conflict or a "forbidden" answer (access downgraded to view only)
 *   stops autosaving for good; the editor keeps local content.
 * - With enabled: false (read-only view) nothing is ever saved and the status stays "idle".
 *
 * Framework-agnostic so it can be driven by useSyncExternalStore.
 */
export class Autosaver {
  private readonly documentId: string;
  private readonly save: SaveFn;
  private readonly debounceMs: number;
  private readonly maxAutoRetries: number;
  private readonly enabled: boolean;

  private version: number;
  private getContent: (() => JSONContent | null) | null = null;
  /** Content captured at dispose time, used if the editor is destroyed before a pending save runs. */
  private finalSnapshot: JSONContent | null = null;
  /** Serialized content of the last successful save (or the initial load). */
  private baseline: string | null = null;
  /** Latest page settings and the serialized value last saved (or loaded). */
  private pageSettings: PageSettings | null;
  private pageSettingsBaseline: string | null;
  private dirty = false;
  private inFlight = false;
  private stopped = false;
  private retryCount = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSavedAt: Date | null;

  private status: SaveStatus;
  private readonly listeners = new Set<() => void>();

  constructor(options: AutosaverOptions) {
    this.documentId = options.documentId;
    this.version = options.version;
    this.save = options.save;
    this.debounceMs = options.debounceMs ?? 800;
    this.maxAutoRetries = options.maxAutoRetries ?? 3;
    this.lastSavedAt = options.updatedAt ? new Date(options.updatedAt) : null;
    this.enabled = options.enabled ?? true;
    this.pageSettings = options.pageSettings ?? null;
    this.pageSettingsBaseline = options.pageSettings ? JSON.stringify(options.pageSettings) : null;
    this.stopped = !this.enabled;
    this.status = this.enabled ? { kind: "saved", savedAt: this.lastSavedAt } : { kind: "idle" };
  }

  // --- external store -------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SaveStatus => this.status;

  private setStatus(next: SaveStatus) {
    this.status = next;
    for (const listener of this.listeners) listener();
  }

  // --- wiring ---------------------------------------------------------------

  /** Connects the content source. The first call records the loaded content as the baseline. */
  attach(getContent: () => JSONContent | null) {
    this.getContent = getContent;
    if (this.baseline === null) {
      const content = getContent();
      if (content) this.baseline = JSON.stringify(content);
    }
  }

  /** True when leaving the page would lose edits. */
  /** The version this editor last loaded or saved. */
  currentVersion(): number {
    return this.version;
  }

  hasPendingChanges(): boolean {
    if (!this.enabled) return false;
    return this.dirty || this.inFlight;
  }

  // --- commands -------------------------------------------------------------

  /** Call on every user edit. Schedules a debounced save. */
  markDirty = () => {
    if (!this.enabled) return;
    this.dirty = true;
    if (this.stopped) return;
    if (!this.inFlight && this.status.kind !== "error" && this.status.kind !== "dirty") {
      this.setStatus({ kind: "dirty" });
    }
    if (this.inFlight) return; // the in-flight save will pick this up on completion
    this.clearTimer("debounce");
    this.debounceTimer = setTimeout(() => void this.run(), this.debounceMs);
  };

  /**
   * Records new page settings and marks the document dirty, so they are saved together with the
   * content on the normal debounce (one save, one version bump).
   */
  setPageSettings = (settings: PageSettings) => {
    if (!this.enabled) return;
    this.pageSettings = settings;
    this.markDirty();
  };

  /** Save immediately (Mod-S). */
  flush = () => {
    if (this.stopped || this.inFlight) return;
    void this.run();
  };

  /** Manual retry after a failure; resets the automatic retry budget. */
  retry = () => {
    if (this.stopped) return;
    this.retryCount = 0;
    this.dirty = true;
    void this.run();
  };

  /** Stops timers. If edits are pending, fires one last save so in-app navigation loses nothing. */
  dispose = () => {
    this.clearTimer("debounce");
    this.clearTimer("retry");
    // The editor is destroyed shortly after unmount; keep its last content so a
    // save that is still in flight can be followed by one final save.
    this.finalSnapshot = this.getContent?.() ?? this.finalSnapshot;
    if (this.dirty && !this.inFlight && !this.stopped) void this.run();
  };

  // --- internals ------------------------------------------------------------

  private clearTimer(which: "debounce" | "retry") {
    if (which === "debounce" && this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (which === "retry" && this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async run(): Promise<void> {
    if (this.stopped || this.inFlight) return;
    this.clearTimer("debounce");
    this.clearTimer("retry");

    const content = this.getContent?.() ?? this.finalSnapshot;
    if (!content) return;
    const serialized = JSON.stringify(content);
    const settings = this.pageSettings;
    const settingsSerialized = settings ? JSON.stringify(settings) : null;
    const settingsChanged = settings !== null && settingsSerialized !== this.pageSettingsBaseline;

    if (serialized === this.baseline && !settingsChanged) {
      // Nothing actually changed (e.g. undo back to the saved state).
      this.dirty = false;
      if (this.status.kind !== "saved") {
        this.setStatus({ kind: "saved", savedAt: this.lastSavedAt });
      }
      return;
    }

    this.dirty = false;
    this.inFlight = true;
    this.setStatus({ kind: "saving" });

    let result: Awaited<ReturnType<SaveFn>>;
    try {
      result = settingsChanged
        ? await this.save(this.documentId, content, this.version, settings)
        : await this.save(this.documentId, content, this.version);
    } catch {
      result = { ok: false, code: "unknown", error: "Could not reach the server." };
    }
    this.inFlight = false;

    if (result.ok) {
      this.version = result.data.version;
      this.baseline = serialized;
      if (settingsChanged) this.pageSettingsBaseline = settingsSerialized;
      this.retryCount = 0;
      this.lastSavedAt = new Date(result.data.updatedAt);
      if (this.stopped) return;
      if (this.dirty) {
        // Edits arrived while saving: save again with the new version.
        this.setStatus({ kind: "dirty" });
        void this.run();
      } else {
        this.setStatus({ kind: "saved", savedAt: this.lastSavedAt });
      }
      return;
    }

    // The content we tried to save is still unsaved.
    this.dirty = true;

    if (result.code === "version_conflict") {
      this.stopped = true;
      this.setStatus({ kind: "conflict" });
      return;
    }
    if (result.code === "forbidden") {
      // Access changed to view only: stop for good and keep the local content.
      this.stopped = true;
      this.setStatus({ kind: "forbidden" });
      return;
    }

    const canAutoRetry = result.code === "unknown" && this.retryCount < this.maxAutoRetries;
    this.setStatus({ kind: "error", code: result.code, message: result.error, retrying: canAutoRetry });
    if (canAutoRetry) {
      const delay = 1000 * 2 ** this.retryCount; // 1s, 2s, 4s
      this.retryCount += 1;
      this.retryTimer = setTimeout(() => void this.run(), delay);
    }
  }
}
