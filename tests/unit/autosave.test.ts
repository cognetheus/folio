import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosaver } from "@/features/editor/autosave";
import type { JSONContent } from "@/features/documents/types";

const doc = (text: string): JSONContent => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("Autosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("enters forbidden and stops saving for good when the server says forbidden", async () => {
    const save = vi.fn().mockResolvedValue({ ok: false, code: "forbidden", error: "You have view-only access to this document." });
    let content = doc("a");
    const saver = new Autosaver({ documentId: "d", version: 1, save, debounceMs: 10 });
    saver.attach(() => content);
    content = doc("b");
    saver.markDirty();
    await vi.advanceTimersByTimeAsync(20);
    expect(saver.getSnapshot()).toEqual({ kind: "forbidden" });
    expect(save).toHaveBeenCalledTimes(1);

    content = doc("c");
    saver.markDirty();
    saver.flush();
    saver.retry();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(saver.getSnapshot()).toEqual({ kind: "forbidden" });
    expect(saver.hasPendingChanges()).toBe(true);
  });

  it("still enters conflict on version_conflict", async () => {
    const save = vi.fn().mockResolvedValue({ ok: false, code: "version_conflict", error: "x" });
    let content = doc("a");
    const saver = new Autosaver({ documentId: "d", version: 1, save, debounceMs: 10 });
    saver.attach(() => content);
    content = doc("b");
    saver.markDirty();
    await vi.advanceTimersByTimeAsync(20);
    expect(saver.getSnapshot()).toEqual({ kind: "conflict" });
  });

  it("never saves when disabled", async () => {
    const save = vi.fn();
    let content = doc("a");
    const saver = new Autosaver({ documentId: "d", version: 1, save, debounceMs: 10, enabled: false });
    saver.attach(() => content);
    content = doc("b");
    saver.markDirty();
    saver.flush();
    saver.retry();
    saver.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
    expect(saver.getSnapshot()).toEqual({ kind: "idle" });
    expect(saver.hasPendingChanges()).toBe(false);
  });
});
