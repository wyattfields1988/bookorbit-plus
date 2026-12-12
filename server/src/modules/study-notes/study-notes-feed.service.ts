import { Injectable, Logger } from '@nestjs/common';

import {
  STUDY_NOTE_FEED_PAGE_SIZE,
  STUDY_NOTEBOOK_EXPORT_KIND,
  STUDY_NOTEBOOK_EXPORT_MAX_ENTRIES,
  STUDY_NOTEBOOK_EXPORT_VERSION,
  type AnnotationHubItem,
  type StudyNote,
  type StudyNoteFeedFacets,
  type StudyNoteFeedItem,
  type StudyNoteFeedResponse,
  type StudyNoteTag,
  type StudyNotebookEntry,
  type StudyNotebookExportFormat,
  type StudyNotebookRef,
} from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { AnnotationHubService } from '../annotation/annotation-hub.service';
import { HighlightStyleService, type HighlightStyleExport } from '../highlight-style/highlight-style.service';
import type { NoteFeedQueryDto } from './dto/study-notes.dto';
import { StudyNotebooksService } from './study-notebooks.service';
import { StudyNotesRepository } from './study-notes.repository';
import { StudyNotesService } from './study-notes.service';

export interface NotebookExportFile {
  filename: string;
  contentType: string;
  content: string;
}

type Linked = { annotationId: number | null; noteId: number | null };

function linkedTo<T extends Linked>(rows: T[], key: 'annotationId' | 'noteId', id: number): T[] {
  return rows.filter((row) => row[key] === id);
}

function fileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'notebook'
  );
}

/** Markdown quote: every line of the passage prefixed, so multi-paragraph quotes stay quoted. */
function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

/** The Notes page (highlights with notes and standalone notes together) and notebook exports. */
@Injectable()
export class StudyNotesFeedService {
  private readonly logger = new Logger(StudyNotesFeedService.name);

  constructor(
    private readonly repo: StudyNotesRepository,
    private readonly notes: StudyNotesService,
    private readonly notebooks: StudyNotebooksService,
    private readonly annotationHub: AnnotationHubService,
    private readonly highlightStyles: HighlightStyleService,
  ) {}

  async feed(user: RequestUser, query: NoteFeedQueryDto): Promise<StudyNoteFeedResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? STUDY_NOTE_FEED_PAGE_SIZE;
    const { rows, total } = await this.repo.feedPage(
      user.id,
      {
        ...(query.search?.trim() ? { search: query.search.trim() } : {}),
        notebookId: query.notebookId,
        tagId: query.tagId,
        bookId: query.bookId,
        authorId: query.authorId,
        styleId: query.styleId,
        kind: query.kind,
        passageNotFound: query.passageNotFound,
      },
      page,
      pageSize,
    );
    const annotationIds = rows.filter((row) => row.kind === 'highlight').map((row) => row.id);
    const noteIds = rows.filter((row) => row.kind === 'note').map((row) => row.id);
    const [highlights, notes, tagRows, notebookRows] = await Promise.all([
      this.annotationHub.itemsByIds(user, annotationIds),
      this.notes.listByIds(user, noteIds),
      this.repo.tagsForMany(user.id, annotationIds, noteIds),
      this.repo.notebooksForMany(user.id, annotationIds, noteIds),
    ]);
    const highlightById = new Map(highlights.map((item) => [item.id, item]));
    const noteById = new Map(notes.map((note) => [note.id, note]));
    const tagsOf = (key: 'annotationId' | 'noteId', id: number): StudyNoteTag[] =>
      linkedTo(tagRows, key, id).map((row) => ({ id: row.id, name: row.name }));
    const notebooksOf = (key: 'annotationId' | 'noteId', id: number): StudyNotebookRef[] =>
      linkedTo(notebookRows, key, id).map((row) => ({ id: row.id, name: row.name }));

    const items: StudyNoteFeedItem[] = [];
    for (const row of rows) {
      if (row.kind === 'highlight') {
        // A highlight in a library the user can no longer open is left out rather than shown empty.
        const annotation = highlightById.get(row.id);
        if (annotation) {
          items.push({
            kind: 'highlight',
            key: `h${row.id}`,
            annotation,
            tags: tagsOf('annotationId', row.id),
            notebooks: notebooksOf('annotationId', row.id),
          });
        }
      } else {
        const note = noteById.get(row.id);
        if (note) items.push({ kind: 'note', key: `n${row.id}`, note, tags: tagsOf('noteId', row.id), notebooks: notebooksOf('noteId', row.id) });
      }
    }
    return { items, total, page, pageSize };
  }

  facets(user: RequestUser): Promise<StudyNoteFeedFacets> {
    return this.repo.feedFacets(user.id);
  }

  // ── Export ──────────────────────────────────────────────────

  async exportNotebook(id: number, user: RequestUser, format: StudyNotebookExportFormat): Promise<NotebookExportFile> {
    const event = 'study_notes.export_notebook';
    const startedAt = Date.now();
    const notebook = await this.notebooks.get(id, user);
    const { items, total } = await this.notebooks.entries(id, user, { page: 1, pageSize: STUDY_NOTEBOOK_EXPORT_MAX_ENTRIES });
    const styleIds = items.flatMap((entry) => (entry.kind === 'highlight' && entry.annotation.styleId ? [entry.annotation.styleId] : []));
    const styles = await this.highlightStyles.describeStylesForExport(user, styleIds);
    const truncated = total > items.length;
    const exportedAt = new Date().toISOString();
    const filename = `${fileSlug(notebook.name)}.${format === 'json' ? 'bookorbit-notebook.json' : 'md'}`;

    const content =
      format === 'json'
        ? JSON.stringify(
            {
              kind: STUDY_NOTEBOOK_EXPORT_KIND,
              formatVersion: STUDY_NOTEBOOK_EXPORT_VERSION,
              exportedAt,
              notebook: { name: notebook.name, description: notebook.description },
              truncated,
              entries: items.map((entry) => this.jsonEntry(entry, styles)),
            },
            null,
            2,
          )
        : this.markdown(notebook.name, notebook.description, items, styles, exportedAt, truncated);

    this.logger.log(
      `[${event}] [end] userId=${user.id} notebookId=${id} format=${format} durationMs=${Date.now() - startedAt} entryCount=${items.length} truncated=${truncated} - notebook exported`,
    );
    return { filename, contentType: format === 'json' ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8', content };
  }

  private jsonEntry(entry: StudyNotebookEntry, styles: Map<number, HighlightStyleExport>) {
    const tags = entry.tags.map((tag) => tag.name);
    if (entry.kind === 'note') return { kind: 'note', addedAt: entry.addedAt, tags, note: this.jsonNote(entry.note) };
    const annotation = entry.annotation;
    const style = annotation.styleId ? styles.get(annotation.styleId) : undefined;
    return {
      kind: 'highlight',
      addedAt: entry.addedAt,
      tags,
      highlight: {
        quote: annotation.text,
        note: annotation.note,
        chapter: annotation.chapterTitle,
        book: { id: annotation.bookId, title: annotation.bookTitle, author: annotation.author },
        location: { cfi: annotation.cfi, page: annotation.pageno, positionStatus: annotation.positionStatus },
        color: annotation.color,
        style: annotation.style,
        ...(style ? { highlightStyle: { name: style.name, definition: style.definition } } : {}),
        highlightedAt: annotation.highlightedAt,
      },
    };
  }

  private jsonNote(note: StudyNote) {
    return {
      title: note.title,
      body: note.body,
      book: note.bookId ? { id: note.bookId, title: note.bookTitle } : null,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    };
  }

  private markdown(
    name: string,
    description: string,
    items: StudyNotebookEntry[],
    styles: Map<number, HighlightStyleExport>,
    exportedAt: string,
    truncated: boolean,
  ): string {
    const lines: string[] = [`# ${name}`, ''];
    if (description) lines.push(description, '');
    lines.push(`_Exported from BookOrbit on ${exportedAt.slice(0, 10)}._`, '');
    if (truncated) lines.push(`_Only the first ${STUDY_NOTEBOOK_EXPORT_MAX_ENTRIES} items are included._`, '');
    for (const entry of items) {
      lines.push('---', '');
      if (entry.kind === 'highlight') lines.push(...this.markdownHighlight(entry.annotation, styles));
      else lines.push(...this.markdownNote(entry.note));
      if (entry.tags.length > 0) lines.push(`Tags: ${entry.tags.map((tag) => `#${tag.name.replace(/\s+/g, '-')}`).join(' ')}`, '');
    }
    return `${lines.join('\n').trimEnd()}\n`;
  }

  private markdownHighlight(annotation: AnnotationHubItem, styles: Map<number, HighlightStyleExport>): string[] {
    const source = [annotation.bookTitle ?? 'Unknown book', annotation.author, annotation.chapterTitle].filter(Boolean).join(' · ');
    const style = annotation.styleId ? styles.get(annotation.styleId)?.name : undefined;
    const lines = [`**${source}**${style ? ` (${style})` : ''}`, '', quote(annotation.text), ''];
    if (annotation.note) lines.push(annotation.note, '');
    if (annotation.positionStatus === 'failed') lines.push('_The passage could not be found in the current copy of the book._', '');
    return lines;
  }

  private markdownNote(note: StudyNote): string[] {
    const lines = [`## ${note.title || 'Untitled note'}`, ''];
    if (note.bookTitle) lines.push(`_About: ${note.bookTitle}_`, '');
    if (note.body) lines.push(note.body, '');
    return lines;
  }
}
