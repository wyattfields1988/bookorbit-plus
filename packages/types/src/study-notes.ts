import type { AnnotationHubItem } from "./annotation";

/**
 * Notes, notebooks and tags. Passage notes are highlight notes (AnnotationItem.note);
 * standalone notes, notebooks and tags add organisation on top. Shared by the server, the web app
 * and the future mobile app.
 */

export const STUDY_NOTE_TITLE_MAX_LENGTH = 300;
export const STUDY_NOTE_BODY_MAX_LENGTH = 50000;
export const STUDY_NOTEBOOK_NAME_MAX_LENGTH = 200;
export const STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH = 2000;
export const STUDY_NOTE_TAG_MAX_LENGTH = 60;
/** Most tags or notebooks one highlight or note can be put in at once. */
export const STUDY_NOTE_LINKS_MAX = 50;
export const STUDY_NOTEBOOK_ENTRIES_PAGE_SIZE = 50;

export interface StudyNote {
  id: number;
  clientId: string;
  title: string;
  /** Markdown. */
  body: string;
  bookId: number | null;
  bookTitle: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface StudyNotebook {
  id: number;
  clientId: string;
  name: string;
  description: string;
  sortPosition: number;
  version: number;
  /** Live highlights and notes in the notebook. */
  entryCount: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface StudyNoteTag {
  id: number;
  name: string;
  /** How many live highlights and notes wear the tag; present on the tag list. */
  usageCount?: number;
}

/** Exactly one of the two: a highlight (its note is the passage note) or a standalone note. */
export type StudyNoteTarget = { annotationId: number; noteId?: undefined } | { noteId: number; annotationId?: undefined };

export interface StudyNoteLinks {
  notebookIds: number[];
  tags: StudyNoteTag[];
}

interface StudyNotebookEntryBase {
  id: number;
  sortPosition: number;
  addedAt: string;
  tags: StudyNoteTag[];
}

export type StudyNotebookEntry =
  (StudyNotebookEntryBase & { kind: "highlight"; annotation: AnnotationHubItem }) | (StudyNotebookEntryBase & { kind: "note"; note: StudyNote });

export interface StudyNotebookEntriesResponse {
  items: StudyNotebookEntry[];
  total: number;
  page: number;
  pageSize: number;
}

/** Tags compare case-insensitively with spaces collapsed, so "Foreshadowing " and "foreshadowing" are one tag. */
export function normalizeNoteTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** How a tag is shown: trimmed with spaces collapsed, but keeping the user's capitals. */
export function cleanNoteTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, STUDY_NOTE_TAG_MAX_LENGTH);
}

// ── Notes page ──────────────────────────────────────────────

export const STUDY_NOTE_FEED_PAGE_SIZE = 30;
export const STUDY_NOTE_FEED_KINDS = ["highlight", "note"] as const;
export type StudyNoteFeedKind = (typeof STUDY_NOTE_FEED_KINDS)[number];

export interface StudyNotebookRef {
  id: number;
  name: string;
}

interface StudyNoteFeedItemBase {
  /** Unique across both kinds, for list keys. */
  key: string;
  tags: StudyNoteTag[];
  notebooks: StudyNotebookRef[];
}

/** One row of the Notes page: a highlight with a note (or filed in a notebook or tagged), or a standalone note. */
export type StudyNoteFeedItem =
  (StudyNoteFeedItemBase & { kind: "highlight"; annotation: AnnotationHubItem }) | (StudyNoteFeedItemBase & { kind: "note"; note: StudyNote });

export interface StudyNoteFeedResponse {
  items: StudyNoteFeedItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Books and authors that have notes, for the Notes page filters. */
export interface StudyNoteFeedFacets {
  books: { id: number; title: string }[];
  authors: { id: number; name: string }[];
}

// ── Notebook export ─────────────────────────────────────────

export const STUDY_NOTEBOOK_EXPORT_KIND = "bookorbit.notebook";
export const STUDY_NOTEBOOK_EXPORT_VERSION = 1;
export const STUDY_NOTEBOOK_EXPORT_FORMATS = ["md", "json"] as const;
export type StudyNotebookExportFormat = (typeof STUDY_NOTEBOOK_EXPORT_FORMATS)[number];
/** Notebooks larger than this export their first entries only, and say so in the file. */
export const STUDY_NOTEBOOK_EXPORT_MAX_ENTRIES = 5000;
