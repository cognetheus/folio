import { DEFAULT_PAGE_SETTINGS, pageDimensions, type PageSettings } from "@/features/documents/page-settings";

/**
 * "PDF (print / save as PDF)": renders only the document into a hidden iframe with @page rules from the
 * page settings, then opens the browser's print dialog, where the user can choose "Save as PDF".
 * No PDF library: the browser's own print engine lays out the pages.
 */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/**
 * The body comes from the editor's getHTML() (the trusted schema renderer). As defence in depth we still drop
 * script/style/iframe/object elements, inline event handlers and javascript: URLs.
 */
export function stripActiveContent(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|link|meta|base)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}

const mm = (value: number) => `${Number(value.toFixed(2))}mm`;

/** Mirrors the .folio-prose typography so the printout matches the editor. */
const PROSE_CSS = `
body { margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: 16px; line-height: 1.6; color: #111337; }
h1, h2, h3 { line-height: 1.25; margin: 1.2em 0 0.5em; break-after: avoid; }
h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.25em; }
p { margin: 0 0 0.8em; }
ul, ol { margin: 0 0 0.8em; padding-left: 1.5em; }
li > p { margin: 0 0 0.25em; }
blockquote { margin: 0 0 0.8em; padding-left: 1em; border-left: 3px solid #bfc5d2; font-style: italic; color: #525b72; }
pre { background: #f3f4f6; padding: 0.75em 1em; border-radius: 4px; white-space: pre-wrap; font-size: 0.875em; }
code { font-family: "Courier New", ui-monospace, monospace; }
hr { border: 0; border-top: 1px solid #bfc5d2; margin: 1.5em 0; }
a { color: #4f46e5; }
mark { padding: 0 0.1em; }
img { max-width: 100%; }
`;

export interface PrintOptions {
  title: string;
  pageSettings?: PageSettings;
}

export function buildPrintHtml(bodyHtml: string, { title, pageSettings = DEFAULT_PAGE_SETTINGS }: PrintOptions): string {
  const { width, height } = pageDimensions(pageSettings);
  const { margins, border, backgroundColor } = pageSettings;
  const borderCss =
    border.style !== "none"
      ? // Fixed boxes repeat on every printed page; offsets are relative to the page area, so subtract the margin
        // to place the border `inset` mm from the paper edge.
        `.folio-print-border { position: fixed; top: ${mm(border.inset - margins.top)}; right: ${mm(border.inset - margins.right)}; bottom: ${mm(border.inset - margins.bottom)}; left: ${mm(border.inset - margins.left)}; border: ${mm(border.width)} ${border.style} ${border.color}; pointer-events: none; }`
      : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title || "Untitled")}</title>
<style>
@page { size: ${mm(width)} ${mm(height)}; margin: ${mm(margins.top)} ${mm(margins.right)} ${mm(margins.bottom)} ${mm(margins.left)}; }
html, body { background: ${backgroundColor}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${PROSE_CSS}
${borderCss}
</style>
</head>
<body>
${borderCss ? '<div class="folio-print-border" aria-hidden="true"></div>\n' : ""}<main class="folio-prose">${stripActiveContent(bodyHtml)}</main>
</body>
</html>`;
}

/** Writes the print document into a hidden iframe, prints it and removes the iframe afterwards. */
export function printDocument(bodyHtml: string, options: PrintOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.setAttribute("tabindex", "-1");
    iframe.dataset.folioPrint = "";
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    const frameDoc = iframe.contentDocument;
    if (!win || !frameDoc) {
      iframe.remove();
      reject(new Error("Print view could not be created."));
      return;
    }
    frameDoc.open();
    frameDoc.write(buildPrintHtml(bodyHtml, options));
    frameDoc.close();
    const cleanup = () => setTimeout(() => iframe.remove(), 1000);
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
      win.focus();
      win.print();
      // print() blocks in most browsers; afterprint may not fire everywhere, so also clean up on a timer.
      setTimeout(() => iframe.remove(), 60_000);
      resolve();
    } catch (error) {
      iframe.remove();
      reject(error instanceof Error ? error : new Error("Printing failed."));
    }
  });
}
