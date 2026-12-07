import { describe, expect, it } from "vitest";
import {
  CONTENT_MAX_BYTES,
  contentSchema,
  documentIdSchema,
  emailSchema,
  titleSchema,
  versionSchema,
} from "@/features/documents/validation";
import { friendly, mapDbError } from "@/features/documents/errors";

describe("titleSchema", () => {
  it("trims surrounding whitespace", () => {
    expect(titleSchema.parse("  Q3 plan  ")).toBe("Q3 plan");
  });
  it.each(["", "   ", "\t\n"])("rejects empty or blank title %j", (t) => {
    expect(titleSchema.safeParse(t).success).toBe(false);
  });
  it("accepts 200 characters and rejects 201", () => {
    expect(titleSchema.safeParse("a".repeat(200)).success).toBe(true);
    expect(titleSchema.safeParse("a".repeat(201)).success).toBe(false);
  });
  it("rejects non-strings", () => {
    expect(titleSchema.safeParse(42).success).toBe(false);
    expect(titleSchema.safeParse(null).success).toBe(false);
  });
});

describe("contentSchema", () => {
  it("accepts a Tiptap doc", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hi" }] }] };
    expect(contentSchema.parse(doc)).toEqual(doc);
  });
  it("accepts a doc without content", () => {
    expect(contentSchema.safeParse({ type: "doc" }).success).toBe(true);
  });
  it.each([
    ["a paragraph root", { type: "paragraph" }],
    ["missing type", { content: [] }],
    ["content not an array", { type: "doc", content: "x" }],
    ["content items not objects", { type: "doc", content: ["x"] }],
    ["null", null],
    ["an array", [{ type: "doc" }]],
    ["a string", "doc"],
  ])("rejects %s", (_label, value) => {
    expect(contentSchema.safeParse(value).success).toBe(false);
  });
  it("rejects content larger than 2 MB", () => {
    const big = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a".repeat(CONTENT_MAX_BYTES) }] }] };
    const result = contentSchema.safeParse(big);
    expect(result.success).toBe(false);
  });
});

describe("other schemas", () => {
  it("documentIdSchema accepts UUIDs only", () => {
    expect(documentIdSchema.safeParse("6f1c2c1e-8d2a-4b8e-9a3f-1f2d3c4b5a69").success).toBe(true);
    expect(documentIdSchema.safeParse("not-a-uuid").success).toBe(false);
  });
  it("emailSchema lowercases", () => {
    expect(emailSchema.parse("Bob@Folio.Example")).toBe("bob@folio.example");
    expect(emailSchema.safeParse("nope").success).toBe(false);
  });
  it("versionSchema requires a positive integer", () => {
    expect(versionSchema.safeParse(1).success).toBe(true);
    expect(versionSchema.safeParse(0).success).toBe(false);
    expect(versionSchema.safeParse(1.5).success).toBe(false);
  });
});

describe("mapDbError", () => {
  it.each([
    "not_authenticated",
    "not_found",
    "forbidden",
    "invalid_title",
    "invalid_content",
    "content_too_large",
    "invalid_recipient",
    "version_conflict",
  ] as const)("maps %s to its code with a friendly message", (key) => {
    expect(mapDbError({ message: key })).toEqual({ code: key, error: friendly(key) });
  });
  it("prefers database details when present", () => {
    expect(mapDbError({ message: "forbidden", details: "Only the owner can rename a document." })).toEqual({
      code: "forbidden",
      error: "Only the owner can rename a document.",
    });
  });
  it("tolerates surrounding whitespace in the message", () => {
    expect(mapDbError({ message: " not_found " }).code).toBe("not_found");
  });
  it("maps unknown errors without leaking the raw database message", () => {
    const mapped = mapDbError({ message: 'relation "public.secret" does not exist', details: "internal" });
    expect(mapped).toEqual({ code: "unknown", error: friendly("unknown") });
  });
  it("handles null and undefined", () => {
    expect(mapDbError(null).code).toBe("unknown");
    expect(mapDbError(undefined).code).toBe("unknown");
    expect(mapDbError({}).code).toBe("unknown");
  });
  it("does not treat invalid_file or unknown as database keys", () => {
    expect(mapDbError({ message: "invalid_file" }).code).toBe("unknown");
  });
});
