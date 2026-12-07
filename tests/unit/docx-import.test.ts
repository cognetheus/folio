import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseDocxImport, DOCX_LIMITS, DOCX_CORRUPT } from "@/features/imports/docx-import";
import { normalizeContent } from "@/features/documents/content-schema";
import type { JSONContent } from "@/features/documents/types";
import { buildDocx, sampleBody, w } from "../fixtures/imports/build-docx";

function texts(node: JSONContent): JSONContent[] {
  const out: JSONContent[] = [];
  const walk = (n: JSONContent) => {
    if (n.type === "text") out.push(n);
    n.content?.forEach(walk);
  };
  walk(node);
  return out;
}
const marksOf = (doc: JSONContent, text: string) =>
  texts(doc)
    .find((n) => n.text === text)
    ?.marks?.map((m) => m.type)
    .sort();

async function importBody(body: string, rels = sampleBody().rels, extraFiles?: Record<string, Uint8Array | string>) {
  const bytes = await buildDocx(body, { rels, extraFiles });
  const result = await parseDocxImport("My report.docx", bytes);
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe("parseDocxImport", () => {
  it("converts the sample document to schema-valid Tiptap JSON", async () => {
    const { body, rels } = sampleBody();
    const result = await importBody(body, rels);
    expect(result.title).toBe("My report");
    const doc = result.content;
    expect(doc.content?.[0]).toEqual({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Quarterly report" }] });
    expect(marksOf(doc, "bold")).toEqual(["bold"]);
    expect(marksOf(doc, "italic")).toEqual(["italic"]);
    expect(marksOf(doc, "underlined")).toEqual(["underline"]);
    expect(marksOf(doc, "struck")).toEqual(["strike"]);
    const list = doc.content?.find((n) => n.type === "bulletList");
    expect(list?.content?.map((item) => texts(item).map((n) => n.text).join(""))).toEqual(["First point", "Second point"]);
    const link = texts(doc).find((n) => n.text === "the site");
    expect(link?.marks).toEqual([{ type: "link", attrs: { href: "https://example.com/" } }]);
    expect(normalizeContent(doc).ok).toBe(true);
  });

  it("flattens tables into ' | ' separated paragraphs with a warning", async () => {
    const result = await importBody(w.table([["Name", "Score"], ["Ada", "42"]]));
    const paragraphs = result.content.content!.map((n) => texts(n).map((t) => t.text).join(""));
    expect(paragraphs).toEqual(["Name | Score", "Ada | 42"]);
    expect(result.warnings).toContain("Tables were converted to text");
  });

  it("clamps h4+ headings to level 3", async () => {
    const result = await importBody(w.heading(5, "Deep"));
    expect(result.content.content?.[0]).toMatchObject({ type: "heading", attrs: { level: 3 } });
  });

  it("keeps unsafe links as plain text", async () => {
    const result = await importBody(w.p(w.link("rIdBad", "click")), [{ id: "rIdBad", target: "javascript:alert(1)", type: "hyperlink" }]);
    const node = texts(result.content).find((n) => n.text === "click");
    expect(node?.marks).toBeUndefined();
    expect(JSON.stringify(result.content)).not.toContain("javascript");
  });

  it("drops images and reports how many were skipped", async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const result = await importBody(w.p(w.run("Before")) + w.image("rIdImg") + w.image("rIdImg"), [{ id: "rIdImg", target: "media/img.png", type: "image" }], {
      "word/media/img.png": png,
    });
    expect(JSON.stringify(result.content)).not.toMatch(/image|base64|src/);
    expect(result.warnings).toContain("2 images were not imported");
    expect(normalizeContent(result.content).ok).toBe(true);
  });

  it("rejects non-.docx extensions", async () => {
    const bytes = await buildDocx(w.p(w.run("x")));
    for (const name of ["a.doc", "a.docm", "a.dotx", "a.zip"]) {
      const result = await parseDocxImport(name, bytes);
      expect(result.ok).toBe(false);
    }
  });

  it("rejects corrupted bytes with a friendly message", async () => {
    const random = new Uint8Array(2048).map((_, i) => (i * 7919) % 256);
    expect(await parseDocxImport("bad.docx", random)).toEqual({ ok: false, error: DOCX_CORRUPT });
    const truncated = (await buildDocx(w.p(w.run("x")))).slice(0, 200);
    expect(await parseDocxImport("bad.docx", truncated)).toEqual({ ok: false, error: DOCX_CORRUPT });
  });

  it("rejects password-protected (OLE) files", async () => {
    const ole = new Uint8Array(1024);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await parseDocxImport("secret.docx", ole)).toEqual({ ok: false, error: DOCX_CORRUPT });
  });

  it("rejects files over the compressed size limit", async () => {
    const big = new Uint8Array(DOCX_LIMITS.maxBytes + 1);
    big.set([0x50, 0x4b, 0x03, 0x04]);
    const result = await parseDocxImport("big.docx", big);
    expect(result).toEqual({ ok: false, error: expect.stringContaining("4 MB") });
  });

  it("rejects zip bombs by declared uncompressed size", async () => {
    const huge = "<w:p><w:r><w:t>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</w:t></w:r></w:p>".repeat(
      Math.ceil((DOCX_LIMITS.maxDocumentXmlBytes + 1) / 100),
    );
    const bytes = await buildDocx(huge);
    expect(bytes.byteLength).toBeLessThan(DOCX_LIMITS.maxBytes);
    expect(await parseDocxImport("bomb.docx", bytes)).toEqual({ ok: false, error: DOCX_CORRUPT });
  });

  it("rejects archives with too many entries", async () => {
    const extra: Record<string, string> = {};
    for (let i = 0; i < DOCX_LIMITS.maxEntries; i++) extra[`junk/${i}.xml`] = "";
    const bytes = await buildDocx(w.p(w.run("x")), { extraFiles: extra });
    expect(await parseDocxImport("many.docx", bytes)).toEqual({ ok: false, error: DOCX_CORRUPT });
  });

  it("rejects archives without word/document.xml", async () => {
    const zip = new JSZip();
    zip.file("hello.txt", "hi");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    expect(await parseDocxImport("empty.docx", bytes)).toEqual({ ok: false, error: DOCX_CORRUPT });
  });
});
