import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, max, ne, or, sql, type SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import type { StudyNoteFeedKind, StudyNoteTarget } from '@bookorbit/types';
import { accentInsensitiveIlike, buildSearchPattern } from '../../common/utils/accent-insensitive-search.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import {
  annotations,
  bookMetadata,
  studyNotebookEntries,
  studyNotebooks,
  studyNotes,
  studyTagLinks,
  studyTags,
  type StudyNoteRow,
  type NewStudyNote,
  type NewStudyNotebook,
} from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface ListOptions {
  includeDeleted?: boolean;
  updatedSince?: Date;
}

export interface NoteFeedFilters {
  search?: string;
  notebookId?: number;
  tagId?: number;
  bookId?: number;
  authorId?: number;
  styleId?: number;
  kind?: StudyNoteFeedKind;
  /** Only highlights whose passage could not be found in the current book file. */
  passageNotFound?: boolean;
}

export interface NoteFeedRow {
  kind: StudyNoteFeedKind;
  id: number;
}

/**
 * A highlight belongs on the Notes page when it has a note, a tag or a live notebook. Raw SQL with
 * explicit aliases, since these run inside a union.
 */
const HIGHLIGHT_IS_NOTE = sql.raw(
  "(coalesce(btrim(a.note), '') <> ''" +
    ' or exists (select 1 from study_tag_links l where l.annotation_id = a.id)' +
    ' or exists (select 1 from study_notebook_entries e join study_notebooks nb on nb.id = e.notebook_id and nb.deleted_at is null where e.annotation_id = a.id))',
);

export interface NoteListOptions extends ListOptions {
  bookId?: number;
  page: number;
  pageSize: number;
}

const noteColumns = {
  id: studyNotes.id,
  userId: studyNotes.userId,
  clientId: studyNotes.clientId,
  title: studyNotes.title,
  body: studyNotes.body,
  bookId: studyNotes.bookId,
  bookTitle: bookMetadata.title,
  version: studyNotes.version,
  createdAt: studyNotes.createdAt,
  updatedAt: studyNotes.updatedAt,
  deletedAt: studyNotes.deletedAt,
};

export type NoteWithBookRow = StudyNoteRow & { bookTitle: string | null };

/**
 * Live means neither the highlight nor the note is in the trash. Written with explicit table names:
 * inside a sub-query, unqualified column names would bind to the wrong table.
 */
function liveTarget(alias: string): SQL {
  return sql.raw(
    `((${alias}.annotation_id is not null and exists (select 1 from annotations a where a.id = ${alias}.annotation_id and a.deleted_at is null))` +
      ` or (${alias}.note_id is not null and exists (select 1 from study_notes n where n.id = ${alias}.note_id and n.deleted_at is null)))`,
  );
}

function entryTarget(target: StudyNoteTarget): SQL {
  return target.annotationId !== undefined
    ? eq(studyNotebookEntries.annotationId, target.annotationId)
    : eq(studyNotebookEntries.noteId, target.noteId);
}

function tagLinkTarget(target: StudyNoteTarget): SQL {
  return target.annotationId !== undefined ? eq(studyTagLinks.annotationId, target.annotationId) : eq(studyTagLinks.noteId, target.noteId);
}

function targetColumns(target: StudyNoteTarget) {
  return target.annotationId !== undefined ? { annotationId: target.annotationId, noteId: null } : { annotationId: null, noteId: target.noteId };
}

function bumpVersion(table: { version: typeof studyNotes.version | typeof studyNotebooks.version }) {
  return { version: sql`${table.version} + 1`, updatedAt: sql`now()` };
}

@Injectable()
export class StudyNotesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private listConditions(table: typeof studyNotes | typeof studyNotebooks, userId: number, options: ListOptions): SQL[] {
    const conditions: SQL[] = [eq(table.userId, userId)];
    // A sync caller asking for changes since a time needs the tombstones too.
    if (options.updatedSince) conditions.push(gt(table.updatedAt, options.updatedSince));
    else if (!options.includeDeleted) conditions.push(isNull(table.deletedAt));
    return conditions;
  }

  // ── Ownership ───────────────────────────────────────────────

  async ownsLiveAnnotation(userId: number, annotationId: number): Promise<boolean> {
    const [row] = await this.db
      .select({ id: annotations.id })
      .from(annotations)
      .where(and(eq(annotations.id, annotationId), eq(annotations.userId, userId), isNull(annotations.deletedAt)))
      .limit(1);
    return Boolean(row);
  }

  // ── Notes ───────────────────────────────────────────────────

  async listNotes(userId: number, options: NoteListOptions): Promise<{ items: NoteWithBookRow[]; total: number }> {
    const conditions = this.listConditions(studyNotes, userId, options);
    if (options.bookId !== undefined) conditions.push(eq(studyNotes.bookId, options.bookId));
    const [items, [totalRow]] = await Promise.all([
      this.db
        .select(noteColumns)
        .from(studyNotes)
        .leftJoin(bookMetadata, eq(bookMetadata.bookId, studyNotes.bookId))
        .where(and(...conditions))
        .orderBy(desc(studyNotes.updatedAt), desc(studyNotes.id))
        .limit(options.pageSize)
        .offset((options.page - 1) * options.pageSize),
      this.db
        .select({ total: count() })
        .from(studyNotes)
        .where(and(...conditions)),
    ]);
    return { items: items as NoteWithBookRow[], total: Number(totalRow?.total ?? 0) };
  }

  async listNotesByIds(userId: number, ids: number[]): Promise<NoteWithBookRow[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select(noteColumns)
      .from(studyNotes)
      .leftJoin(bookMetadata, eq(bookMetadata.bookId, studyNotes.bookId))
      .where(and(eq(studyNotes.userId, userId), inArray(studyNotes.id, ids), isNull(studyNotes.deletedAt)));
    return rows as NoteWithBookRow[];
  }

  async findNote(id: number): Promise<NoteWithBookRow | null> {
    const [row] = await this.db
      .select(noteColumns)
      .from(studyNotes)
      .leftJoin(bookMetadata, eq(bookMetadata.bookId, studyNotes.bookId))
      .where(eq(studyNotes.id, id))
      .limit(1);
    return (row as NoteWithBookRow | undefined) ?? null;
  }

  async findNoteIdByClientId(userId: number, clientId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ id: studyNotes.id })
      .from(studyNotes)
      .where(and(eq(studyNotes.userId, userId), eq(studyNotes.clientId, clientId)))
      .limit(1);
    return row?.id ?? null;
  }

  async insertNote(values: NewStudyNote): Promise<number> {
    const [row] = await this.db.insert(studyNotes).values(values).returning({ id: studyNotes.id });
    return row.id;
  }

  /** Returns false when the note is missing, not the caller's, or changed since `baseVersion`. */
  async updateNote(id: number, userId: number, patch: Partial<NewStudyNote>, baseVersion?: number): Promise<boolean> {
    const rows = await this.db
      .update(studyNotes)
      .set({ ...patch, ...bumpVersion(studyNotes) })
      .where(
        and(
          eq(studyNotes.id, id),
          eq(studyNotes.userId, userId),
          isNull(studyNotes.deletedAt),
          ...(baseVersion !== undefined ? [eq(studyNotes.version, baseVersion)] : []),
        ),
      )
      .returning({ id: studyNotes.id });
    return rows.length > 0;
  }

  async setNoteDeleted(id: number, userId: number, deleted: boolean): Promise<boolean> {
    const rows = await this.db
      .update(studyNotes)
      .set({ deletedAt: deleted ? sql`now()` : null, ...bumpVersion(studyNotes) })
      .where(and(eq(studyNotes.id, id), eq(studyNotes.userId, userId), deleted ? isNull(studyNotes.deletedAt) : isNotNull(studyNotes.deletedAt)))
      .returning({ id: studyNotes.id });
    return rows.length > 0;
  }

  // ── Notes page ──────────────────────────────────────────────

  private highlightFeedConditions(userId: number, filters: NoteFeedFilters): SQL[] | null {
    if (filters.kind === 'note') return null;
    const conditions: SQL[] = [sql`a.user_id = ${userId}`, sql`a.deleted_at is null`, HIGHLIGHT_IS_NOTE];
    if (filters.search) {
      const pattern = buildSearchPattern(filters.search);
      conditions.push(sql`(${accentInsensitiveIlike(sql`a.text`, pattern)} or ${accentInsensitiveIlike(sql`coalesce(a.note, '')`, pattern)})`);
    }
    if (filters.notebookId !== undefined) {
      conditions.push(sql`exists (select 1 from study_notebook_entries e where e.annotation_id = a.id and e.notebook_id = ${filters.notebookId})`);
    }
    if (filters.tagId !== undefined) {
      conditions.push(sql`exists (select 1 from study_tag_links l where l.annotation_id = a.id and l.tag_id = ${filters.tagId})`);
    }
    if (filters.bookId !== undefined) conditions.push(sql`a.book_id = ${filters.bookId}`);
    if (filters.authorId !== undefined) {
      conditions.push(sql`exists (select 1 from book_authors ba where ba.book_id = a.book_id and ba.author_id = ${filters.authorId})`);
    }
    if (filters.styleId !== undefined) conditions.push(sql`a.style_id = ${filters.styleId}`);
    if (filters.passageNotFound) {
      conditions.push(sql`exists (select 1 from annotation_positions p where p.annotation_id = a.id and p.format = 'cfi' and p.status = 'failed')`);
    }
    return conditions;
  }

  private noteFeedConditions(userId: number, filters: NoteFeedFilters): SQL[] | null {
    // Styles and passages belong to highlights only.
    if (filters.kind === 'highlight' || filters.styleId !== undefined || filters.passageNotFound) return null;
    const conditions: SQL[] = [sql`n.user_id = ${userId}`, sql`n.deleted_at is null`];
    if (filters.search) {
      const pattern = buildSearchPattern(filters.search);
      conditions.push(sql`(${accentInsensitiveIlike(sql`n.title`, pattern)} or ${accentInsensitiveIlike(sql`n.body`, pattern)})`);
    }
    if (filters.notebookId !== undefined) {
      conditions.push(sql`exists (select 1 from study_notebook_entries e where e.note_id = n.id and e.notebook_id = ${filters.notebookId})`);
    }
    if (filters.tagId !== undefined) {
      conditions.push(sql`exists (select 1 from study_tag_links l where l.note_id = n.id and l.tag_id = ${filters.tagId})`);
    }
    if (filters.bookId !== undefined) conditions.push(sql`n.book_id = ${filters.bookId}`);
    if (filters.authorId !== undefined) {
      conditions.push(sql`exists (select 1 from book_authors ba where ba.book_id = n.book_id and ba.author_id = ${filters.authorId})`);
    }
    return conditions;
  }

  /** One page of the Notes page, newest change first, across highlights and standalone notes. */
  async feedPage(userId: number, filters: NoteFeedFilters, page: number, pageSize: number): Promise<{ rows: NoteFeedRow[]; total: number }> {
    const parts: SQL[] = [];
    const highlightConditions = this.highlightFeedConditions(userId, filters);
    if (highlightConditions) {
      parts.push(
        sql`select 'highlight' as kind, a.id as id, coalesce(a.content_updated_at, a.created_at) as sort_at from annotations a where ${sql.join(highlightConditions, sql` and `)}`,
      );
    }
    const noteConditions = this.noteFeedConditions(userId, filters);
    if (noteConditions) {
      parts.push(sql`select 'note' as kind, n.id as id, n.updated_at as sort_at from study_notes n where ${sql.join(noteConditions, sql` and `)}`);
    }
    if (parts.length === 0) return { rows: [], total: 0 };
    const feed = sql.join(parts, sql` union all `);
    const [rowsResult, totalResult] = await Promise.all([
      this.db.execute(
        sql`select kind, id from (${feed}) f order by sort_at desc, kind asc, id desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
      ),
      this.db.execute(sql`select count(*)::int as total from (${feed}) f`),
    ]);
    const rows = (rowsResult.rows as { kind: StudyNoteFeedKind; id: number | string }[]).map((row) => ({ kind: row.kind, id: Number(row.id) }));
    return { rows, total: Number((totalResult.rows[0] as { total?: number } | undefined)?.total ?? 0) };
  }

  /** Books and authors that have notes, for the filters. Bounded so a huge library stays quick. */
  async feedFacets(userId: number, limit = 500) {
    const noteBooks = sql`
      select a.book_id as book_id from annotations a where a.user_id = ${userId} and a.deleted_at is null and ${HIGHLIGHT_IS_NOTE}
      union
      select n.book_id from study_notes n where n.user_id = ${userId} and n.deleted_at is null and n.book_id is not null`;
    const [books, authorRows] = await Promise.all([
      this.db.execute(sql`
        select b.book_id as id, coalesce(bm.title, '') as title from (${noteBooks}) b
        left join book_metadata bm on bm.book_id = b.book_id
        order by lower(coalesce(bm.title, '')) limit ${limit}`),
      this.db.execute(sql`
        select distinct au.id as id, au.name as name from (${noteBooks}) b
        join book_authors ba on ba.book_id = b.book_id
        join authors au on au.id = ba.author_id
        order by au.name limit ${limit}`),
    ]);
    return {
      books: (books.rows as { id: number; title: string }[]).map((row) => ({ id: Number(row.id), title: row.title })),
      authors: (authorRows.rows as { id: number; name: string }[]).map((row) => ({ id: Number(row.id), name: row.name })),
    };
  }

  /** The live notebooks of many highlights and notes at once, for a page of the Notes page. */
  async notebooksForMany(userId: number, annotationIds: number[], noteIds: number[]) {
    if (annotationIds.length === 0 && noteIds.length === 0) return [];
    const targets: SQL[] = [];
    if (annotationIds.length > 0) targets.push(inArray(studyNotebookEntries.annotationId, annotationIds));
    if (noteIds.length > 0) targets.push(inArray(studyNotebookEntries.noteId, noteIds));
    return this.db
      .select({
        id: studyNotebooks.id,
        name: studyNotebooks.name,
        annotationId: studyNotebookEntries.annotationId,
        noteId: studyNotebookEntries.noteId,
      })
      .from(studyNotebookEntries)
      .innerJoin(studyNotebooks, eq(studyNotebooks.id, studyNotebookEntries.notebookId))
      .where(and(eq(studyNotebookEntries.userId, userId), isNull(studyNotebooks.deletedAt), or(...targets)))
      .orderBy(asc(studyNotebooks.sortPosition), asc(studyNotebooks.id));
  }

  // ── Notebooks ───────────────────────────────────────────────

  private notebookColumns() {
    return {
      id: studyNotebooks.id,
      userId: studyNotebooks.userId,
      clientId: studyNotebooks.clientId,
      name: studyNotebooks.name,
      description: studyNotebooks.description,
      sortPosition: studyNotebooks.sortPosition,
      version: studyNotebooks.version,
      createdAt: studyNotebooks.createdAt,
      updatedAt: studyNotebooks.updatedAt,
      deletedAt: studyNotebooks.deletedAt,
      entryCount: sql<number>`(select count(*)::int from study_notebook_entries e where e.notebook_id = "study_notebooks"."id" and ${liveTarget('e')})`,
    };
  }

  listNotebooks(userId: number, options: ListOptions = {}) {
    return this.db
      .select(this.notebookColumns())
      .from(studyNotebooks)
      .where(and(...this.listConditions(studyNotebooks, userId, options)))
      .orderBy(asc(studyNotebooks.sortPosition), asc(studyNotebooks.id));
  }

  async findNotebook(id: number) {
    const [row] = await this.db.select(this.notebookColumns()).from(studyNotebooks).where(eq(studyNotebooks.id, id)).limit(1);
    return row ?? null;
  }

  async findNotebookIdByClientId(userId: number, clientId: string): Promise<number | null> {
    const [row] = await this.db
      .select({ id: studyNotebooks.id })
      .from(studyNotebooks)
      .where(and(eq(studyNotebooks.userId, userId), eq(studyNotebooks.clientId, clientId)))
      .limit(1);
    return row?.id ?? null;
  }

  async nextNotebookSortPosition(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ top: max(studyNotebooks.sortPosition) })
      .from(studyNotebooks)
      .where(eq(studyNotebooks.userId, userId));
    return row?.top === null || row?.top === undefined ? 0 : row.top + 1;
  }

  async insertNotebook(values: NewStudyNotebook): Promise<number> {
    const [row] = await this.db.insert(studyNotebooks).values(values).returning({ id: studyNotebooks.id });
    return row.id;
  }

  async updateNotebook(id: number, userId: number, patch: Partial<NewStudyNotebook>, baseVersion?: number): Promise<boolean> {
    const rows = await this.db
      .update(studyNotebooks)
      .set({ ...patch, ...bumpVersion(studyNotebooks) })
      .where(
        and(
          eq(studyNotebooks.id, id),
          eq(studyNotebooks.userId, userId),
          ...(baseVersion !== undefined ? [eq(studyNotebooks.version, baseVersion)] : []),
        ),
      )
      .returning({ id: studyNotebooks.id });
    return rows.length > 0;
  }

  async setNotebookDeleted(id: number, userId: number, deleted: boolean): Promise<boolean> {
    const rows = await this.db
      .update(studyNotebooks)
      .set({ deletedAt: deleted ? sql`now()` : null, ...bumpVersion(studyNotebooks) })
      .where(and(eq(studyNotebooks.id, id), eq(studyNotebooks.userId, userId)))
      .returning({ id: studyNotebooks.id });
    return rows.length > 0;
  }

  async reorderNotebooks(userId: number, orderedIds: number[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let updated = 0;
      for (const [position, id] of orderedIds.entries()) {
        const rows = await tx
          .update(studyNotebooks)
          .set({ sortPosition: position, ...bumpVersion(studyNotebooks) })
          .where(and(eq(studyNotebooks.id, id), eq(studyNotebooks.userId, userId)))
          .returning({ id: studyNotebooks.id });
        updated += rows.length;
      }
      return updated;
    });
  }

  // ── Notebook entries ────────────────────────────────────────

  async listEntries(notebookId: number, page: number, pageSize: number) {
    const conditions = and(eq(studyNotebookEntries.notebookId, notebookId), liveTarget('"study_notebook_entries"'));
    const [items, [totalRow]] = await Promise.all([
      this.db
        .select({
          id: studyNotebookEntries.id,
          annotationId: studyNotebookEntries.annotationId,
          noteId: studyNotebookEntries.noteId,
          sortPosition: studyNotebookEntries.sortPosition,
          addedAt: studyNotebookEntries.addedAt,
        })
        .from(studyNotebookEntries)
        .where(conditions)
        .orderBy(asc(studyNotebookEntries.sortPosition), asc(studyNotebookEntries.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ total: count() }).from(studyNotebookEntries).where(conditions),
    ]);
    return { items, total: Number(totalRow?.total ?? 0) };
  }

  private async nextEntrySortPosition(executor: Db | Tx, notebookId: number): Promise<number> {
    const [row] = await executor
      .select({ top: max(studyNotebookEntries.sortPosition) })
      .from(studyNotebookEntries)
      .where(eq(studyNotebookEntries.notebookId, notebookId));
    return row?.top === null || row?.top === undefined ? 0 : row.top + 1;
  }

  /** Adds the item at the end of the notebook; adding it twice keeps the first entry. */
  async addEntry(userId: number, notebookId: number, target: StudyNoteTarget): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(studyNotebookEntries)
        .values({ userId, notebookId, ...targetColumns(target), sortPosition: await this.nextEntrySortPosition(tx, notebookId) })
        .onConflictDoNothing();
    });
  }

  async removeEntry(userId: number, notebookId: number, entryId: number): Promise<boolean> {
    const rows = await this.db
      .delete(studyNotebookEntries)
      .where(and(eq(studyNotebookEntries.id, entryId), eq(studyNotebookEntries.notebookId, notebookId), eq(studyNotebookEntries.userId, userId)))
      .returning({ id: studyNotebookEntries.id });
    return rows.length > 0;
  }

  async reorderEntries(userId: number, notebookId: number, orderedIds: number[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let updated = 0;
      for (const [position, id] of orderedIds.entries()) {
        const rows = await tx
          .update(studyNotebookEntries)
          .set({ sortPosition: position })
          .where(and(eq(studyNotebookEntries.id, id), eq(studyNotebookEntries.notebookId, notebookId), eq(studyNotebookEntries.userId, userId)))
          .returning({ id: studyNotebookEntries.id });
        updated += rows.length;
      }
      return updated;
    });
  }

  async notebookIdsFor(userId: number, target: StudyNoteTarget): Promise<number[]> {
    const rows = await this.db
      .select({ notebookId: studyNotebookEntries.notebookId })
      .from(studyNotebookEntries)
      .innerJoin(studyNotebooks, eq(studyNotebooks.id, studyNotebookEntries.notebookId))
      .where(and(eq(studyNotebookEntries.userId, userId), entryTarget(target), isNull(studyNotebooks.deletedAt)))
      .orderBy(asc(studyNotebooks.sortPosition), asc(studyNotebooks.id));
    return rows.map((row) => row.notebookId);
  }

  /** Makes the item belong to exactly these live notebooks; entries in deleted notebooks are kept for a restore. */
  async setMembership(userId: number, target: StudyNoteTarget, notebookIds: number[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const current = await tx
        .select({ id: studyNotebookEntries.id, notebookId: studyNotebookEntries.notebookId })
        .from(studyNotebookEntries)
        .innerJoin(studyNotebooks, eq(studyNotebooks.id, studyNotebookEntries.notebookId))
        .where(and(eq(studyNotebookEntries.userId, userId), entryTarget(target), isNull(studyNotebooks.deletedAt)));
      const wanted = new Set(notebookIds);
      const stale = current.filter((entry) => !wanted.has(entry.notebookId)).map((entry) => entry.id);
      if (stale.length > 0) await tx.delete(studyNotebookEntries).where(inArray(studyNotebookEntries.id, stale));
      const have = new Set(current.map((entry) => entry.notebookId));
      for (const notebookId of notebookIds) {
        if (have.has(notebookId)) continue;
        await tx
          .insert(studyNotebookEntries)
          .values({ userId, notebookId, ...targetColumns(target), sortPosition: await this.nextEntrySortPosition(tx, notebookId) })
          .onConflictDoNothing();
      }
    });
  }

  /** How many of these notebook ids are the user's live notebooks. */
  async countLiveNotebooks(userId: number, ids: number[]): Promise<number> {
    if (ids.length === 0) return 0;
    const [row] = await this.db
      .select({ total: count() })
      .from(studyNotebooks)
      .where(and(eq(studyNotebooks.userId, userId), inArray(studyNotebooks.id, ids), isNull(studyNotebooks.deletedAt)));
    return Number(row?.total ?? 0);
  }

  // ── Tags ────────────────────────────────────────────────────

  listTags(userId: number) {
    return this.db
      .select({
        id: studyTags.id,
        name: studyTags.name,
        usageCount: sql<number>`(select count(*)::int from study_tag_links l where l.tag_id = "study_tags"."id" and ${liveTarget('l')})`,
      })
      .from(studyTags)
      .where(eq(studyTags.userId, userId))
      .orderBy(asc(studyTags.normalizedName));
  }

  async findTag(id: number) {
    const [row] = await this.db.select().from(studyTags).where(eq(studyTags.id, id)).limit(1);
    return row ?? null;
  }

  async findTagByName(userId: number, normalizedName: string) {
    const [row] = await this.db
      .select()
      .from(studyTags)
      .where(and(eq(studyTags.userId, userId), eq(studyTags.normalizedName, normalizedName)))
      .limit(1);
    return row ?? null;
  }

  /** Creates the tags that do not exist yet and returns all of them, in the order asked. */
  async ensureTags(userId: number, tags: { name: string; normalizedName: string }[]) {
    if (tags.length === 0) return [];
    await this.db
      .insert(studyTags)
      .values(tags.map((tag) => ({ userId, ...tag })))
      .onConflictDoNothing();
    const rows = await this.db
      .select()
      .from(studyTags)
      .where(
        and(
          eq(studyTags.userId, userId),
          inArray(
            studyTags.normalizedName,
            tags.map((tag) => tag.normalizedName),
          ),
        ),
      );
    const byName = new Map(rows.map((row) => [row.normalizedName, row]));
    return tags.map((tag) => byName.get(tag.normalizedName)!).filter(Boolean);
  }

  async renameTag(id: number, userId: number, name: string, normalizedName: string): Promise<boolean> {
    const rows = await this.db
      .update(studyTags)
      .set({ name, normalizedName, updatedAt: sql`now()` })
      .where(and(eq(studyTags.id, id), eq(studyTags.userId, userId)))
      .returning({ id: studyTags.id });
    return rows.length > 0;
  }

  async deleteTag(id: number, userId: number): Promise<boolean> {
    const rows = await this.db
      .delete(studyTags)
      .where(and(eq(studyTags.id, id), eq(studyTags.userId, userId)))
      .returning({ id: studyTags.id });
    return rows.length > 0;
  }

  /** Moves every link of one tag onto another, then removes the first. Returns links moved. */
  async mergeTag(userId: number, fromId: number, intoId: number): Promise<number> {
    return this.db.transaction(async (tx) => {
      const links = await tx
        .select({ annotationId: studyTagLinks.annotationId, noteId: studyTagLinks.noteId })
        .from(studyTagLinks)
        .where(and(eq(studyTagLinks.tagId, fromId), eq(studyTagLinks.userId, userId)));
      if (links.length > 0) {
        await tx
          .insert(studyTagLinks)
          .values(links.map((link) => ({ userId, tagId: intoId, annotationId: link.annotationId, noteId: link.noteId })))
          .onConflictDoNothing();
      }
      await tx.delete(studyTags).where(and(eq(studyTags.id, fromId), eq(studyTags.userId, userId)));
      await tx
        .update(studyTags)
        .set({ updatedAt: sql`now()` })
        .where(eq(studyTags.id, intoId));
      return links.length;
    });
  }

  async tagsFor(userId: number, target: StudyNoteTarget) {
    return this.db
      .select({ id: studyTags.id, name: studyTags.name })
      .from(studyTagLinks)
      .innerJoin(studyTags, eq(studyTags.id, studyTagLinks.tagId))
      .where(and(eq(studyTagLinks.userId, userId), tagLinkTarget(target)))
      .orderBy(asc(studyTags.normalizedName));
  }

  /** Tags of many highlights and notes at once, for a page of notebook entries. */
  async tagsForMany(userId: number, annotationIds: number[], noteIds: number[]) {
    if (annotationIds.length === 0 && noteIds.length === 0) return [];
    const targets: SQL[] = [];
    if (annotationIds.length > 0) targets.push(inArray(studyTagLinks.annotationId, annotationIds));
    if (noteIds.length > 0) targets.push(inArray(studyTagLinks.noteId, noteIds));
    return this.db
      .select({ id: studyTags.id, name: studyTags.name, annotationId: studyTagLinks.annotationId, noteId: studyTagLinks.noteId })
      .from(studyTagLinks)
      .innerJoin(studyTags, eq(studyTags.id, studyTagLinks.tagId))
      .where(and(eq(studyTagLinks.userId, userId), or(...targets)))
      .orderBy(asc(studyTags.normalizedName));
  }

  async setTags(userId: number, target: StudyNoteTarget, tagIds: number[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(studyTagLinks).where(
        and(
          eq(studyTagLinks.userId, userId),
          tagLinkTarget(target),
          ...(tagIds.length > 0
            ? [
                sql`${studyTagLinks.tagId} not in (${sql.join(
                  tagIds.map((id) => sql`${id}`),
                  sql`, `,
                )})`,
              ]
            : []),
        ),
      );
      if (tagIds.length > 0) {
        await tx
          .insert(studyTagLinks)
          .values(tagIds.map((tagId) => ({ userId, tagId, ...targetColumns(target) })))
          .onConflictDoNothing();
      }
    });
  }

  /** Other tags with this normalised name, so a rename can refuse to collide. */
  async tagNameTaken(userId: number, normalizedName: string, exceptId: number): Promise<boolean> {
    const [row] = await this.db
      .select({ id: studyTags.id })
      .from(studyTags)
      .where(and(eq(studyTags.userId, userId), eq(studyTags.normalizedName, normalizedName), ne(studyTags.id, exceptId)))
      .limit(1);
    return Boolean(row);
  }
}
