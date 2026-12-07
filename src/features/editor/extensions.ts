import StarterKit from "@tiptap/starter-kit";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import {
  FONT_FAMILY_VALUES,
  FONT_SIZE_VALUES,
  HIGHLIGHT_COLOR_VALUES,
  LINK_PROTOCOLS,
  LINK_REL,
  LINK_TARGET,
  TEXT_ALIGN_NODE_TYPES,
  TEXT_ALIGN_VALUES,
  TEXT_COLOR_VALUES,
} from "./formatting/constants";
import { isSafeHref, normalizeColorValue, normalizeFontFamily, normalizeFontSize } from "./formatting/validation";

/*
 * Formatting attributes are restricted to the allowlists in formatting/constants.
 * Parsing (paste, HTML import) maps known values onto the allowlist and drops
 * everything else, so pasted content never produces a document the server
 * (src/features/documents/content-schema.ts) would reject. Rendering only ever
 * emits allowlisted values.
 */

const FolioFontFamily = FontFamily.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (element) => normalizeFontFamily(element.style.fontFamily),
            renderHTML: (attributes) =>
              FONT_FAMILY_VALUES.includes(attributes.fontFamily) ? { style: `font-family: ${attributes.fontFamily}` } : {},
          },
        },
      },
    ];
  },
});

const FolioFontSize = FontSize.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => normalizeFontSize(element.style.fontSize),
            renderHTML: (attributes) =>
              FONT_SIZE_VALUES.includes(attributes.fontSize) ? { style: `font-size: ${attributes.fontSize}` } : {},
          },
        },
      },
    ];
  },
});

const FolioColor = Color.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          color: {
            default: null,
            parseHTML: (element) => normalizeColorValue(element.style.color, TEXT_COLOR_VALUES),
            renderHTML: (attributes) =>
              TEXT_COLOR_VALUES.includes(attributes.color) ? { style: `color: ${attributes.color}` } : {},
          },
        },
      },
    ];
  },
});

const FolioHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) =>
          normalizeColorValue(element.getAttribute("data-color") ?? element.style.backgroundColor, HIGHLIGHT_COLOR_VALUES),
        renderHTML: (attributes) =>
          HIGHLIGHT_COLOR_VALUES.includes(attributes.color)
            ? { "data-color": attributes.color, style: `background-color: ${attributes.color}; color: inherit` }
            : {},
      },
    };
  },
}).configure({ multicolor: true });

/**
 * The document schema shared by the browser editor and server-side validation.
 */
export const documentExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      enableClickSelection: true,
      autolink: true,
      linkOnPaste: true,
      defaultProtocol: "https",
      protocols: [...LINK_PROTOCOLS],
      HTMLAttributes: { rel: LINK_REL, target: LINK_TARGET, class: null },
      isAllowedUri: (url) => isSafeHref(url),
      shouldAutoLink: (url) => /^https?:\/\//i.test(url) && isSafeHref(url),
    },
  }),
  TextStyle,
  FolioFontFamily,
  FolioFontSize,
  FolioColor,
  FolioHighlight,
  TextAlign.configure({
    types: [...TEXT_ALIGN_NODE_TYPES],
    alignments: [...TEXT_ALIGN_VALUES],
    defaultAlignment: null,
  }),
];

/** Safe link check used by the toolbar and server validation (http, https, mailto only). */
export const isSafeLinkHref = isSafeHref;
