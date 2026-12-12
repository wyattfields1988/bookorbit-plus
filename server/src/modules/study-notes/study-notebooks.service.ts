import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import {
  STUDY_NOTEBOOK_ENTRIES_PAGE_SIZE,
  type StudyNoteTag,
  type StudyNotebook,
  type StudyNotebookEntriesResponse,
  type StudyNotebookEntry,
  type StudyNoteTarget,
} from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { AnnotationHubService } from '../annotation/annotation-hub.service';
import type { CreateStudyNotebookDto, StudyListQueryDto, NotebookEntriesQueryDto, UpdateStudyNotebookDto } from './dto/study-notes.dto';
import { StudyNotesRepository } from './study-notes.repository';
import { StudyNotesService } from './study-notes.service';

const NOTEBOOK_NOT_FOUND = 'Notebook not found';

type NotebookRow = NonNullable<Awaited<ReturnType<StudyNotesRepository['findNotebook']>>>;

function toNotebook(row: NotebookRow): StudyNotebook {
  return {
    id: row.id,
    clientId: row.clientId,
    name: row.name,
    description: row.description,
    sortPosition: row.sortPosition,
    version: row.version,
    entryCount: Number(row.entryCount ?? 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  };
}

/** User-named notebooks spanning many books, and what is in them. */
@Injectable()
export class StudyNotebooksService {
  constructor(
    private readonly repo: StudyNotesRepository,
    private readonly notes: StudyNotesService,
    private readonly annotationHub: AnnotationHubService,
  ) {}

  private async owned(id: number, user: RequestUser): Promise<NotebookRow> {
    const row = await this.repo.findNotebook(id);
    if (!row || row.userId !== user.id) throw new NotFoundException(NOTEBOOK_NOT_FOUND);
    return row;
  }

  private async ownedLive(id: number, user: RequestUser): Promise<NotebookRow> {
    const row = await this.owned(id, user);
    if (row.deletedAt) throw new NotFoundException(NOTEBOOK_NOT_FOUND);
    return row;
  }

  async list(user: RequestUser, query: StudyListQueryDto): Promise<StudyNotebook[]> {
    const rows = await this.repo.listNotebooks(user.id, {
      includeDeleted: query.includeDeleted,
      ...(query.updatedSince ? { updatedSince: new Date(query.updatedSince) } : {}),
    });
    return rows.map(toNotebook);
  }

  async get(id: number, user: RequestUser): Promise<StudyNotebook> {
    return toNotebook(await this.owned(id, user));
  }

  async create(user: RequestUser, dto: CreateStudyNotebookDto): Promise<StudyNotebook> {
    if (dto.clientId) {
      const existing = await this.repo.findNotebookIdByClientId(user.id, dto.clientId);
      if (existing !== null) return this.get(existing, user);
    }
    const id = await this.repo.insertNotebook({
      userId: user.id,
      name: dto.name,
      description: dto.description ?? '',
      sortPosition: await this.repo.nextNotebookSortPosition(user.id),
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
    });
    return this.get(id, user);
  }

  async update(id: number, user: RequestUser, dto: UpdateStudyNotebookDto): Promise<StudyNotebook> {
    await this.ownedLive(id, user);
    const updated = await this.repo.updateNotebook(
      id,
      user.id,
      { ...(dto.name !== undefined && { name: dto.name }), ...(dto.description !== undefined && { description: dto.description }) },
      dto.baseVersion,
    );
    if (!updated) {
      throw new ConflictException({
        message: 'This notebook was changed somewhere else first',
        errorCode: 'VERSION_CONFLICT',
        current: await this.get(id, user),
      });
    }
    return this.get(id, user);
  }

  /** Deleting hides the notebook but keeps its entries, so a restore brings everything back. */
  async setDeleted(id: number, user: RequestUser, deleted: boolean): Promise<StudyNotebook> {
    await this.owned(id, user);
    await this.repo.setNotebookDeleted(id, user.id, deleted);
    return this.get(id, user);
  }

  async reorder(user: RequestUser, ids: number[]): Promise<void> {
    const updated = await this.repo.reorderNotebooks(user.id, ids);
    if (updated !== ids.length) throw new ForbiddenException('One or more notebooks are not yours');
  }

  // ── Entries ─────────────────────────────────────────────────

  async entries(id: number, user: RequestUser, query: NotebookEntriesQueryDto): Promise<StudyNotebookEntriesResponse> {
    await this.ownedLive(id, user);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? STUDY_NOTEBOOK_ENTRIES_PAGE_SIZE;
    const { items, total } = await this.repo.listEntries(id, page, pageSize);
    const annotationIds = items.flatMap((entry) => (entry.annotationId !== null ? [entry.annotationId] : []));
    const noteIds = items.flatMap((entry) => (entry.noteId !== null ? [entry.noteId] : []));
    const [highlights, notes, tagRows] = await Promise.all([
      this.annotationHub.itemsByIds(user, annotationIds),
      this.notes.listByIds(user, noteIds),
      this.repo.tagsForMany(user.id, annotationIds, noteIds),
    ]);
    const highlightById = new Map(highlights.map((item) => [item.id, item]));
    const noteById = new Map(notes.map((note) => [note.id, note]));
    const tagsFor = (key: 'annotationId' | 'noteId', id: number): StudyNoteTag[] =>
      tagRows.filter((row) => row[key] === id).map((row) => ({ id: row.id, name: row.name }));

    const result: StudyNotebookEntry[] = [];
    for (const entry of items) {
      const base = { id: entry.id, sortPosition: entry.sortPosition, addedAt: entry.addedAt.toISOString() };
      if (entry.annotationId !== null) {
        // A highlight in a library the user can no longer see is left out rather than shown half-empty.
        const annotation = highlightById.get(entry.annotationId);
        if (annotation) result.push({ ...base, kind: 'highlight', annotation, tags: tagsFor('annotationId', entry.annotationId) });
      } else if (entry.noteId !== null) {
        const note = noteById.get(entry.noteId);
        if (note) result.push({ ...base, kind: 'note', note, tags: tagsFor('noteId', entry.noteId) });
      }
    }
    return { items: result, total, page, pageSize };
  }

  async addEntry(id: number, user: RequestUser, target: StudyNoteTarget): Promise<void> {
    await this.ownedLive(id, user);
    await this.repo.addEntry(user.id, id, target);
  }

  async removeEntry(id: number, entryId: number, user: RequestUser): Promise<void> {
    await this.owned(id, user);
    if (!(await this.repo.removeEntry(user.id, id, entryId))) throw new NotFoundException('Notebook entry not found');
  }

  async reorderEntries(id: number, user: RequestUser, entryIds: number[]): Promise<void> {
    await this.ownedLive(id, user);
    const updated = await this.repo.reorderEntries(user.id, id, entryIds);
    if (updated !== entryIds.length) throw new ForbiddenException('One or more entries are not in this notebook');
  }

  // ── Membership of one item ──────────────────────────────────

  notebookIdsFor(user: RequestUser, target: StudyNoteTarget): Promise<number[]> {
    return this.repo.notebookIdsFor(user.id, target);
  }

  async setMembership(user: RequestUser, target: StudyNoteTarget, notebookIds: number[]): Promise<void> {
    if ((await this.repo.countLiveNotebooks(user.id, notebookIds)) !== notebookIds.length) throw new NotFoundException(NOTEBOOK_NOT_FOUND);
    await this.repo.setMembership(user.id, target, notebookIds);
  }
}
