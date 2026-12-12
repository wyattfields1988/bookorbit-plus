import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { EMPTY_CONTENT_FILTER_RULES } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { StudyNoteTagsService } from './study-note-tags.service';
import { StudyNotebooksService } from './study-notebooks.service';
import { StudyNotesService } from './study-notes.service';

function makeUser(id = 1): RequestUser {
  return {
    id,
    username: `reader${id}`,
    name: 'Reader',
    email: null,
    active: true,
    isSuperuser: false,
    isDefaultPassword: false,
    tokenVersion: 1,
    settings: {},
    avatarUrl: null,
    provisioningMethod: 'local',
    permissions: [],
    contentFilters: EMPTY_CONTENT_FILTER_RULES,
  };
}

const NOW = new Date('2026-11-23T12:00:00Z');

function noteRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    userId: 1,
    clientId: 'c-note',
    title: 'Ideas',
    body: 'A thought',
    bookId: null,
    bookTitle: null,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function notebookRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 4,
    userId: 1,
    clientId: 'c-notebook',
    name: 'Science Fiction Ideas',
    description: '',
    sortPosition: 0,
    version: 1,
    entryCount: 2,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeRepo() {
  return {
    ownsLiveAnnotation: vi.fn().mockResolvedValue(true),
    listNotes: vi.fn().mockResolvedValue({ items: [noteRow()], total: 1 }),
    listNotesByIds: vi.fn().mockResolvedValue([noteRow()]),
    findNote: vi.fn().mockResolvedValue(noteRow()),
    findNoteIdByClientId: vi.fn().mockResolvedValue(null),
    insertNote: vi.fn().mockResolvedValue(5),
    updateNote: vi.fn().mockResolvedValue(true),
    setNoteDeleted: vi.fn().mockResolvedValue(true),
    listNotebooks: vi.fn().mockResolvedValue([notebookRow()]),
    findNotebook: vi.fn().mockResolvedValue(notebookRow()),
    findNotebookIdByClientId: vi.fn().mockResolvedValue(null),
    nextNotebookSortPosition: vi.fn().mockResolvedValue(3),
    insertNotebook: vi.fn().mockResolvedValue(4),
    updateNotebook: vi.fn().mockResolvedValue(true),
    setNotebookDeleted: vi.fn().mockResolvedValue(true),
    reorderNotebooks: vi.fn(),
    listEntries: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    addEntry: vi.fn(),
    removeEntry: vi.fn().mockResolvedValue(true),
    reorderEntries: vi.fn(),
    notebookIdsFor: vi.fn().mockResolvedValue([4]),
    setMembership: vi.fn(),
    countLiveNotebooks: vi.fn((_userId: number, ids: number[]) => Promise.resolve(ids.length)),
    listTags: vi.fn().mockResolvedValue([]),
    findTag: vi.fn((id: number) => Promise.resolve({ id, userId: 1, name: `tag${id}`, normalizedName: `tag${id}` })),
    ensureTags: vi.fn((_userId: number, tags: { name: string; normalizedName: string }[]) =>
      Promise.resolve(tags.map((tag, index) => ({ id: 20 + index, userId: 1, ...tag }))),
    ),
    renameTag: vi.fn().mockResolvedValue(true),
    deleteTag: vi.fn().mockResolvedValue(true),
    mergeTag: vi.fn().mockResolvedValue(3),
    tagsFor: vi.fn().mockResolvedValue([]),
    tagsForMany: vi.fn().mockResolvedValue([]),
    setTags: vi.fn(),
    tagNameTaken: vi.fn().mockResolvedValue(false),
  };
}

function makeServices() {
  const repo = makeRepo();
  const bookService = { verifyBookAccess: vi.fn().mockResolvedValue(undefined) };
  const annotationHub = { itemsByIds: vi.fn().mockResolvedValue([]) };
  const notes = new StudyNotesService(repo as never, bookService as never);
  const notebooks = new StudyNotebooksService(repo as never, notes, annotationHub as never);
  const tags = new StudyNoteTagsService(repo as never);
  return { repo, bookService, annotationHub, notes, notebooks, tags };
}

describe('study notes', () => {
  describe('standalone notes', () => {
    it('creates a note about a book only after checking the user may see the book', async () => {
      const { notes, repo, bookService } = makeServices();

      const created = await notes.create(makeUser(), { title: 'Ideas', body: 'A thought', bookId: 9 });

      expect(bookService.verifyBookAccess).toHaveBeenCalledWith(9, expect.objectContaining({ id: 1 }));
      expect(repo.insertNote).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, title: 'Ideas', body: 'A thought', bookId: 9 }));
      expect(created).toMatchObject({ id: 5, title: 'Ideas', createdAt: NOW.toISOString() });
      expect(created).not.toHaveProperty('userId');
    });

    it('returns the existing note when a create is retried with the same client id', async () => {
      const { notes, repo } = makeServices();
      repo.findNoteIdByClientId.mockResolvedValue(5);

      await notes.create(makeUser(), { clientId: '3b4d2c1e-5f6a-4b7c-8d9e-0f1a2b3c4d5e' });

      expect(repo.insertNote).not.toHaveBeenCalled();
    });

    it("treats another user's note as missing", async () => {
      const { notes, repo } = makeServices();
      repo.findNote.mockResolvedValue(noteRow({ userId: 2 }));

      await expect(notes.get(5, makeUser())).rejects.toBeInstanceOf(NotFoundException);
      await expect(notes.update(5, makeUser(), { body: 'x' })).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.updateNote).not.toHaveBeenCalled();
    });

    it('answers a stale baseVersion with a conflict carrying the current note', async () => {
      const { notes, repo } = makeServices();
      repo.updateNote.mockResolvedValue(false);

      const error = await notes.update(5, makeUser(), { body: 'new', baseVersion: 1 }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({ errorCode: 'VERSION_CONFLICT', current: { id: 5 } });
    });

    it('will not edit a note in the trash', async () => {
      const { notes, repo } = makeServices();
      repo.findNote.mockResolvedValue(noteRow({ deletedAt: NOW }));

      await expect(notes.update(5, makeUser(), { body: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      ['neither a highlight nor a note', {}],
      ['both a highlight and a note', { annotationId: 1, noteId: 5 }],
    ])('rejects a target naming %s', async (_label, target) => {
      const { notes } = makeServices();

      await expect(notes.resolveTarget(makeUser(), target)).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects another user's highlight as a target", async () => {
      const { notes, repo } = makeServices();
      repo.ownsLiveAnnotation.mockResolvedValue(false);

      await expect(notes.resolveTarget(makeUser(), { annotationId: 77 })).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.ownsLiveAnnotation).toHaveBeenCalledWith(1, 77);
    });
  });

  describe('notebooks', () => {
    it('creates a notebook at the end of the list', async () => {
      const { notebooks, repo } = makeServices();

      const created = await notebooks.create(makeUser(), { name: 'Science Fiction Ideas' });

      expect(repo.insertNotebook).toHaveBeenCalledWith(expect.objectContaining({ userId: 1, name: 'Science Fiction Ideas', sortPosition: 3 }));
      expect(created).toMatchObject({ id: 4, entryCount: 2 });
    });

    it("never shows or changes another user's notebook", async () => {
      const { notebooks, repo } = makeServices();
      repo.findNotebook.mockResolvedValue(notebookRow({ userId: 2 }));

      await expect(notebooks.entries(4, makeUser(), {})).rejects.toBeInstanceOf(NotFoundException);
      await expect(notebooks.addEntry(4, makeUser(), { noteId: 5 })).rejects.toBeInstanceOf(NotFoundException);
      await expect(notebooks.setDeleted(4, makeUser(), true)).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.addEntry).not.toHaveBeenCalled();
    });

    it('lists highlights and notes in notebook order with their tags', async () => {
      const { notebooks, repo, annotationHub } = makeServices();
      repo.listEntries.mockResolvedValue({
        items: [
          { id: 31, annotationId: 12, noteId: null, sortPosition: 0, addedAt: NOW },
          { id: 32, annotationId: null, noteId: 5, sortPosition: 1, addedAt: NOW },
          { id: 33, annotationId: 99, noteId: null, sortPosition: 2, addedAt: NOW },
        ],
        total: 3,
      });
      annotationHub.itemsByIds.mockResolvedValue([{ id: 12, text: 'The sky burned', note: 'Foreshadowing!' }]);
      repo.tagsForMany.mockResolvedValue([{ id: 9, name: 'Foreshadowing', annotationId: 12, noteId: null }]);

      const page = await notebooks.entries(4, makeUser(), {});

      expect(annotationHub.itemsByIds).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), [12, 99]);
      expect(page.items.map((entry) => [entry.id, entry.kind])).toEqual([
        [31, 'highlight'],
        [32, 'note'],
      ]);
      expect(page.items[0]).toMatchObject({ annotation: { id: 12 }, tags: [{ id: 9, name: 'Foreshadowing' }] });
      expect(page.total).toBe(3);
    });

    it('refuses to file an item into a notebook that is not a live notebook of the user', async () => {
      const { notebooks, repo } = makeServices();
      repo.countLiveNotebooks.mockResolvedValue(1);

      await expect(notebooks.setMembership(makeUser(), { annotationId: 12 }, [4, 404])).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.setMembership).not.toHaveBeenCalled();
    });

    it('files an item into the chosen notebooks', async () => {
      const { notebooks, repo } = makeServices();

      await notebooks.setMembership(makeUser(), { annotationId: 12 }, [4, 6]);

      expect(repo.setMembership).toHaveBeenCalledWith(1, { annotationId: 12 }, [4, 6]);
    });

    it('refuses reorders that name notebooks the user does not own', async () => {
      const { notebooks, repo } = makeServices();
      repo.reorderNotebooks.mockResolvedValue(1);

      await expect(notebooks.reorder(makeUser(), [4, 77])).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('reports a missing entry when removing one', async () => {
      const { notebooks, repo } = makeServices();
      repo.removeEntry.mockResolvedValue(false);

      await expect(notebooks.removeEntry(4, 55, makeUser())).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('tags', () => {
    it('treats tag names case-insensitively and keeps the first spelling', async () => {
      const { tags, repo } = makeServices();

      await tags.setTags(makeUser(), { annotationId: 12 }, ['Foreshadowing', ' foreshadowing ', 'Plot  twist', '   ']);

      expect(repo.ensureTags).toHaveBeenCalledWith(1, [
        { name: 'Foreshadowing', normalizedName: 'foreshadowing' },
        { name: 'Plot twist', normalizedName: 'plot twist' },
      ]);
      expect(repo.setTags).toHaveBeenCalledWith(1, { annotationId: 12 }, [20, 21]);
    });

    it('refuses a rename onto another tag name and suggests merging', async () => {
      const { tags, repo } = makeServices();
      repo.tagNameTaken.mockResolvedValue(true);

      const error = await tags.rename(3, makeUser(), 'Taken').catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect(repo.renameTag).not.toHaveBeenCalled();
    });

    it('merges one tag into another of the same user', async () => {
      const { tags, repo } = makeServices();

      const into = await tags.merge(3, makeUser(), 7);

      expect(repo.mergeTag).toHaveBeenCalledWith(1, 3, 7);
      expect(into).toEqual({ id: 7, name: 'tag7' });
    });

    it("will not merge into another user's tag or into itself", async () => {
      const { tags, repo } = makeServices();
      repo.findTag.mockImplementation((id: number) => Promise.resolve({ id, userId: id === 7 ? 2 : 1, name: 'x', normalizedName: 'x' }));

      await expect(tags.merge(3, makeUser(), 7)).rejects.toBeInstanceOf(NotFoundException);
      await expect(tags.merge(3, makeUser(), 3)).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.mergeTag).not.toHaveBeenCalled();
    });

    it('rejects an empty tag name', async () => {
      const { tags } = makeServices();

      await expect(tags.create(makeUser(), '   ')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
