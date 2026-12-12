import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { StudyNote, StudyNoteTarget } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { BookService } from '../book/book.service';
import type { CreateStudyNoteDto, StudyNoteListQueryDto, StudyNoteTargetDto, UpdateStudyNoteDto } from './dto/study-notes.dto';
import { StudyNotesRepository, type NoteWithBookRow } from './study-notes.repository';

const NOTE_NOT_FOUND = 'Note not found';
const DEFAULT_PAGE_SIZE = 50;

const iso = (value: Date | null): string | null => (value ? value.toISOString() : null);

export function toStudyNote(row: NoteWithBookRow): StudyNote {
  return {
    id: row.id,
    clientId: row.clientId,
    title: row.title,
    body: row.body,
    bookId: row.bookId,
    bookTitle: row.bookTitle,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: iso(row.deletedAt),
  };
}

/** Standalone notes: a title and Markdown body, optionally about a book. */
@Injectable()
export class StudyNotesService {
  constructor(
    private readonly repo: StudyNotesRepository,
    private readonly bookService: BookService,
  ) {}

  /** Checks a target names exactly one item the caller owns and can still use. */
  async resolveTarget(user: RequestUser, dto: StudyNoteTargetDto): Promise<StudyNoteTarget> {
    const hasAnnotation = dto.annotationId !== undefined;
    if (hasAnnotation === (dto.noteId !== undefined)) throw new BadRequestException('Name exactly one highlight or note');
    if (hasAnnotation) {
      if (!(await this.repo.ownsLiveAnnotation(user.id, dto.annotationId!))) throw new NotFoundException('Highlight not found');
      return { annotationId: dto.annotationId! };
    }
    await this.ownedLive(dto.noteId!, user);
    return { noteId: dto.noteId! };
  }

  private async owned(id: number, user: RequestUser): Promise<NoteWithBookRow> {
    const row = await this.repo.findNote(id);
    // Another user's note answers exactly like a missing one, so ids reveal nothing.
    if (!row || row.userId !== user.id) throw new NotFoundException(NOTE_NOT_FOUND);
    return row;
  }

  private async ownedLive(id: number, user: RequestUser): Promise<NoteWithBookRow> {
    const row = await this.owned(id, user);
    if (row.deletedAt) throw new NotFoundException(NOTE_NOT_FOUND);
    return row;
  }

  async list(user: RequestUser, query: StudyNoteListQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const { items, total } = await this.repo.listNotes(user.id, {
      includeDeleted: query.includeDeleted,
      ...(query.updatedSince ? { updatedSince: new Date(query.updatedSince) } : {}),
      ...(query.bookId !== undefined ? { bookId: query.bookId } : {}),
      page,
      pageSize,
    });
    return { items: items.map(toStudyNote), total, page, pageSize };
  }

  async get(id: number, user: RequestUser): Promise<StudyNote> {
    return toStudyNote(await this.owned(id, user));
  }

  async listByIds(user: RequestUser, ids: number[]): Promise<StudyNote[]> {
    return (await this.repo.listNotesByIds(user.id, ids)).map(toStudyNote);
  }

  async create(user: RequestUser, dto: CreateStudyNoteDto): Promise<StudyNote> {
    if (dto.clientId) {
      const existing = await this.repo.findNoteIdByClientId(user.id, dto.clientId);
      if (existing !== null) return this.get(existing, user);
    }
    if (dto.bookId !== undefined) await this.bookService.verifyBookAccess(dto.bookId, user);
    try {
      const id = await this.repo.insertNote({
        userId: user.id,
        title: dto.title ?? '',
        body: dto.body ?? '',
        bookId: dto.bookId ?? null,
        ...(dto.clientId ? { clientId: dto.clientId } : {}),
      });
      return this.get(id, user);
    } catch (error) {
      // A retry racing the first request hits the unique client id: answer with the winner.
      const raced = dto.clientId ? await this.repo.findNoteIdByClientId(user.id, dto.clientId) : null;
      if (raced !== null) return this.get(raced, user);
      throw error;
    }
  }

  async update(id: number, user: RequestUser, dto: UpdateStudyNoteDto): Promise<StudyNote> {
    await this.ownedLive(id, user);
    if (typeof dto.bookId === 'number') await this.bookService.verifyBookAccess(dto.bookId, user);
    const updated = await this.repo.updateNote(
      id,
      user.id,
      {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.body !== undefined && { body: dto.body }),
        ...(dto.bookId !== undefined && { bookId: dto.bookId }),
      },
      dto.baseVersion,
    );
    if (!updated) {
      throw new ConflictException({
        message: 'This note was changed somewhere else first',
        errorCode: 'VERSION_CONFLICT',
        current: await this.get(id, user),
      });
    }
    return this.get(id, user);
  }

  async setDeleted(id: number, user: RequestUser, deleted: boolean): Promise<StudyNote> {
    await this.owned(id, user);
    await this.repo.setNoteDeleted(id, user.id, deleted);
    return this.get(id, user);
  }
}
