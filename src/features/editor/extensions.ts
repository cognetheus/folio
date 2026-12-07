import StarterKit from "@tiptap/starter-kit";

/**
 * The document schema shared by the browser editor and server-side validation.
 * Links are disabled because Folio has no link UI; this also keeps arbitrary
 * link attributes (href/class/target) out of stored documents.
 */
export const documentExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: false,
  }),
];
