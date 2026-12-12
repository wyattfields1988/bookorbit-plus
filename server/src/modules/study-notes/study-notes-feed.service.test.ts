import { NotFoundException } from '@nestjs/common';

import { EMPTY_CONTENT_FILTER_RULES, STUDY_NOTEBOOK_EXPORT_KIND } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { StudyNotesFeedService } from './study-notes-feed.service';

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

const HIGHLIGHT = {
  id: 12,
  bookId: 3,
  text: 'The sky burned red.\nAnd the sea was still.',
  note: 'This matters later.',
  color: '#FACC15',
  style: 'highlight',
  styleId: 7,
  cfi: 'epubcfi(/6/4!/4/2)',
  pageno: null,
  positionStatus: 'failed',
  chapterTitle: 'Chapter One',
  bookTitle: 'The Time Machine',
  author: 'H. G. Wells',
  highlightedAt: '2026-11-23T10:00:00.000Z',
};

const NOTE = {
  id: 5,
  clientId: 'c',
  title: 'Rules of time travel',
  body: '- never meet yourself',
  bookId: 3,
  bookTitle: 'The Time Machine',
  version: 1,
  createdAt: '2026-11-23T09:00:00.000Z',
  updatedAt: '2026-11-23T09:00:00.000Z',
  deletedAt: null,
};

function makeService() {
  const repo = {
    feedPage: vi.fn().mockResolvedValue({
      rows: [
        { kind: 'note', id: 5 },
        { kind: 'highlight', id: 12 },
        { kind: 'highlight', id: 99 },
      ],
      total: 3,
    }),
    feedFacets: vi.fn().mockResolvedValue({ books: [], authors: [] }),
    tagsForMany: vi.fn().mockResolvedValue([{ id: 9, name: 'Foreshadowing', annotationId: 12, noteId: null }]),
    notebooksForMany: vi.fn().mockResolvedValue([{ id: 4, name: 'Science Fiction Ideas', annotationId: null, noteId: 5 }]),
  };
  const notes = { listByIds: vi.fn().mockResolvedValue([NOTE]) };
  const notebooks = {
    get: vi.fn().mockResolvedValue({ id: 4, name: 'Science Fiction Ideas', description: 'Ideas for stories' }),
    entries: vi.fn().mockResolvedValue({
      items: [
        {
          id: 31,
          kind: 'highlight',
          sortPosition: 0,
          addedAt: '2026-11-23T11:00:00.000Z',
          tags: [{ id: 9, name: 'Plot twist' }],
          annotation: HIGHLIGHT,
        },
        { id: 32, kind: 'note', sortPosition: 1, addedAt: '2026-11-23T11:00:00.000Z', tags: [], note: NOTE },
      ],
      total: 2,
    }),
  };
  const annotationHub = { itemsByIds: vi.fn().mockResolvedValue([HIGHLIGHT]) };
  const highlightStyles = {
    describeStylesForExport: vi.fn().mockResolvedValue(new Map([[7, { name: 'Plot clue', definition: { schemaVersion: 2, layers: [] } }]])),
  };
  const service = new StudyNotesFeedService(repo as never, notes as never, notebooks as never, annotationHub as never, highlightStyles as never);
  return { service, repo, notes, notebooks, annotationHub, highlightStyles };
}

describe('StudyNotesFeedService', () => {
  describe('feed', () => {
    it('passes trimmed search and every filter to the query, for this user only', async () => {
      const { service, repo } = makeService();

      await service.feed(makeUser(), {
        search: '  morlock ',
        notebookId: 4,
        tagId: 9,
        bookId: 3,
        authorId: 2,
        styleId: 7,
        kind: 'highlight',
        passageNotFound: true,
        page: 2,
      });

      expect(repo.feedPage).toHaveBeenCalledWith(
        1,
        { search: 'morlock', notebookId: 4, tagId: 9, bookId: 3, authorId: 2, styleId: 7, kind: 'highlight', passageNotFound: true },
        2,
        30,
      );
    });

    it('keeps the newest-first order and attaches tags and notebooks to each item', async () => {
      const { service, annotationHub, notes } = makeService();

      const page = await service.feed(makeUser(), {});

      expect(annotationHub.itemsByIds).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), [12, 99]);
      expect(notes.listByIds).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), [5]);
      expect(page.items.map((item) => item.key)).toEqual(['n5', 'h12']);
      expect(page.items[0]).toMatchObject({ kind: 'note', notebooks: [{ id: 4, name: 'Science Fiction Ideas' }], tags: [] });
      expect(page.items[1]).toMatchObject({ kind: 'highlight', tags: [{ id: 9, name: 'Foreshadowing' }], notebooks: [] });
      expect(page.total).toBe(3);
    });

    it('leaves out highlights the user can no longer open', async () => {
      const { service } = makeService();

      const page = await service.feed(makeUser(), {});

      expect(page.items.some((item) => item.key === 'h99')).toBe(false);
    });
  });

  describe('export', () => {
    it('exports a notebook as a versioned JSON file with quotes, notes, books, locations, tags and style names', async () => {
      const { service } = makeService();

      const file = await service.exportNotebook(4, makeUser(), 'json');
      const parsed = JSON.parse(file.content);

      expect(file.filename).toBe('science-fiction-ideas.bookorbit-notebook.json');
      expect(file.contentType).toContain('application/json');
      expect(parsed).toMatchObject({
        kind: STUDY_NOTEBOOK_EXPORT_KIND,
        formatVersion: 1,
        notebook: { name: 'Science Fiction Ideas', description: 'Ideas for stories' },
        truncated: false,
      });
      expect(parsed.entries[0]).toMatchObject({
        kind: 'highlight',
        tags: ['Plot twist'],
        highlight: {
          quote: HIGHLIGHT.text,
          note: 'This matters later.',
          book: { id: 3, title: 'The Time Machine', author: 'H. G. Wells' },
          location: { cfi: 'epubcfi(/6/4!/4/2)', positionStatus: 'failed' },
          highlightStyle: { name: 'Plot clue' },
        },
      });
      expect(parsed.entries[1]).toMatchObject({ kind: 'note', note: { title: 'Rules of time travel', book: { id: 3, title: 'The Time Machine' } } });
    });

    it('exports readable Markdown with quoted passages and a not-found marker', async () => {
      const { service } = makeService();

      const file = await service.exportNotebook(4, makeUser(), 'md');

      expect(file.filename).toBe('science-fiction-ideas.md');
      expect(file.content).toContain('# Science Fiction Ideas');
      expect(file.content).toContain('**The Time Machine · H. G. Wells · Chapter One** (Plot clue)');
      expect(file.content).toContain('> The sky burned red.\n> And the sea was still.');
      expect(file.content).toContain('This matters later.');
      expect(file.content).toContain('could not be found');
      expect(file.content).toContain('Tags: #Plot-twist');
      expect(file.content).toContain('## Rules of time travel');
    });

    it("refuses another user's notebook", async () => {
      const { service, notebooks } = makeService();
      notebooks.get.mockRejectedValue(new NotFoundException('Notebook not found'));

      await expect(service.exportNotebook(4, makeUser(2), 'md')).rejects.toBeInstanceOf(NotFoundException);
      expect(notebooks.entries).not.toHaveBeenCalled();
    });
  });
});
