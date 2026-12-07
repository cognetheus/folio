import type { DocumentFilter } from "@/features/documents/types";

export const WORKSPACE_VIEWS: {
  value: DocumentFilter;
  label: string;
  description: string;
}[] = [
  { value: "all", label: "All documents", description: "Documents you own and documents shared with you." },
  { value: "owned", label: "Owned by me", description: "Documents you created or imported." },
  {
    value: "shared",
    label: "Shared with me",
    description: "Editors can change the content, viewers can read and export. Only the owner can rename or share.",
  },
];

export function parseView(value: string | string[] | undefined): DocumentFilter {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "owned" || v === "shared" ? v : "all";
}

export function viewHref(view: DocumentFilter): string {
  return view === "all" ? "/" : `/?view=${view}`;
}
