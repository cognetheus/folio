import { describe, expect, it } from "vitest";
import { mapDbError } from "@/features/documents/errors";

describe("mapDbError", () => {
  it("passes through known machine keys", () => {
    expect(mapDbError({ message: "version_conflict" }).code).toBe("version_conflict");
    expect(mapDbError({ message: "not_found" }).code).toBe("not_found");
  });

  it("treats the anon role's missing EXECUTE grant as an expired session", () => {
    const mapped = mapDbError({ code: "42501", message: "permission denied for function save_document" });
    expect(mapped).toEqual({ code: "not_authenticated", error: "Your session has expired. Sign in again." });
  });

  it("treats JWT errors as an expired session", () => {
    expect(mapDbError({ code: "PGRST303", message: "JWT expired" }).code).toBe("not_authenticated");
    expect(mapDbError({ code: "PGRST301", message: "No suitable key or wrong key type" }).code).toBe(
      "not_authenticated",
    );
  });

  it("maps anything else to unknown without leaking the raw message", () => {
    expect(mapDbError({ message: "duplicate key value violates unique constraint" })).toEqual({
      code: "unknown",
      error: "Something went wrong. Please try again.",
    });
    expect(mapDbError(null).code).toBe("unknown");
  });
});
