import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, serial, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';
import { books } from './books';
import { annotations } from './reader';

// standalone notes, user-named notebooks and tags. Passage notes stay as highlight notes
// (annotations.note) so device sync and exports keep working; these tables only add organisation.
// Kept in their own file so upstream BookOrbit schema changes rarely touch it.

export const STUDY_NOTE_TITLE_MAX = 300;
export const STUDY_NOTE_BODY_MAX = 50000;

export const studyNotes = pgTable(
  'study_notes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id').notNull().defaultRandom(),
    title: varchar('title', { length: STUDY_NOTE_TITLE_MAX }).notNull().default(''),
    // Markdown, shown through the client's sanitiser.
    body: text('body').notNull().default(''),
    // A note can be about a book without pointing at a passage; removing the book keeps the note.
    bookId: integer('book_id').references(() => books.id, { onDelete: 'set null' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('study_notes_user_client_id_uidx').on(t.userId, t.clientId),
    index('study_notes_user_updated_idx').on(t.userId, t.updatedAt),
    index('study_notes_book_id_idx').on(t.bookId),
    index('study_notes_title_trgm').using('gin', t.title.op('gin_trgm_ops')),
    index('study_notes_body_trgm').using('gin', t.body.op('gin_trgm_ops')),
    check('study_notes_body_length_chk', sql`char_length(${t.body}) <= ${sql.raw(String(STUDY_NOTE_BODY_MAX))}`),
    check('study_notes_version_positive_chk', sql`${t.version} >= 1`),
  ],
);

export type StudyNoteRow = typeof studyNotes.$inferSelect;
export type NewStudyNote = typeof studyNotes.$inferInsert;

export const studyNotebooks = pgTable(
  'study_notebooks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id').notNull().defaultRandom(),
    name: varchar('name', { length: 200 }).notNull(),
    description: varchar('description', { length: 2000 }).notNull().default(''),
    sortPosition: integer('sort_position').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('study_notebooks_user_client_id_uidx').on(t.userId, t.clientId),
    index('study_notebooks_user_order_idx').on(t.userId, t.sortPosition, t.id),
    index('study_notebooks_user_updated_idx').on(t.userId, t.updatedAt),
    check('study_notebooks_version_positive_chk', sql`${t.version} >= 1`),
  ],
);

export type StudyNotebookRow = typeof studyNotebooks.$inferSelect;
export type NewStudyNotebook = typeof studyNotebooks.$inferInsert;

/** One highlight or one standalone note in a notebook. Removing an entry never touches the item. */
export const studyNotebookEntries = pgTable(
  'study_notebook_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    notebookId: integer('notebook_id')
      .notNull()
      .references(() => studyNotebooks.id, { onDelete: 'cascade' }),
    annotationId: integer('annotation_id').references(() => annotations.id, { onDelete: 'cascade' }),
    noteId: integer('note_id').references(() => studyNotes.id, { onDelete: 'cascade' }),
    sortPosition: integer('sort_position').notNull().default(0),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('study_notebook_entries_annotation_uidx')
      .on(t.notebookId, t.annotationId)
      .where(sql`${t.annotationId} is not null`),
    uniqueIndex('study_notebook_entries_note_uidx')
      .on(t.notebookId, t.noteId)
      .where(sql`${t.noteId} is not null`),
    index('study_notebook_entries_order_idx').on(t.notebookId, t.sortPosition, t.id),
    index('study_notebook_entries_annotation_idx').on(t.annotationId),
    index('study_notebook_entries_note_idx').on(t.noteId),
    index('study_notebook_entries_user_idx').on(t.userId),
    check('study_notebook_entries_one_target_chk', sql`(${t.annotationId} is null) <> (${t.noteId} is null)`),
  ],
);

export type StudyNotebookEntryRow = typeof studyNotebookEntries.$inferSelect;
export type NewStudyNotebookEntry = typeof studyNotebookEntries.$inferInsert;

export const studyTags = pgTable(
  'study_tags',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 60 }).notNull(),
    // Lower-cased and space-collapsed, so "Foreshadowing" and "foreshadowing " are one tag.
    normalizedName: varchar('normalized_name', { length: 60 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (t) => [uniqueIndex('study_tags_user_name_uidx').on(t.userId, t.normalizedName)],
);

export type StudyTagRow = typeof studyTags.$inferSelect;
export type NewStudyTag = typeof studyTags.$inferInsert;

export const studyTagLinks = pgTable(
  'study_tag_links',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => studyTags.id, { onDelete: 'cascade' }),
    annotationId: integer('annotation_id').references(() => annotations.id, { onDelete: 'cascade' }),
    noteId: integer('note_id').references(() => studyNotes.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('study_tag_links_annotation_uidx')
      .on(t.tagId, t.annotationId)
      .where(sql`${t.annotationId} is not null`),
    uniqueIndex('study_tag_links_note_uidx')
      .on(t.tagId, t.noteId)
      .where(sql`${t.noteId} is not null`),
    index('study_tag_links_annotation_idx').on(t.annotationId),
    index('study_tag_links_note_idx').on(t.noteId),
    index('study_tag_links_user_idx').on(t.userId),
    check('study_tag_links_one_target_chk', sql`(${t.annotationId} is null) <> (${t.noteId} is null)`),
  ],
);

export type StudyTagLinkRow = typeof studyTagLinks.$inferSelect;
export type NewStudyTagLink = typeof studyTagLinks.$inferInsert;
