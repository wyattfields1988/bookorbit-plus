import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

import { EMPTY_CONTENT_FILTER_RULES, HIGHLIGHT_PALETTE_FILE_KIND, HIGHLIGHT_RECENT_STYLES_LIMIT } from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { HighlightStyleService } from './highlight-style.service';
import { STARTER_PALETTE_CLIENT_ID, STARTER_STYLES } from './starter-palette';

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

const NOW = new Date('2026-11-22T12:00:00Z');

function palette(overrides: Record<string, unknown> = {}) {
  return {
    id: 3,
    userId: 1,
    clientId: 'c-palette',
    name: 'Research',
    sortPosition: 0,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

const PLOT_CLUE = {
  schemaVersion: 1 as const,
  layers: [
    { type: 'fill' as const, color: '#F4A340', opacity: 0.3 },
    { type: 'underline' as const, color: '#A76539', thickness: 2, line: 'wavy' as const },
  ],
};

function style(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    userId: 1,
    paletteId: 3,
    clientId: 'c-style',
    name: 'Plot clue',
    definition: PLOT_CLUE,
    fallbackColor: '#F4A340',
    fallbackStyle: 'highlight',
    sortPosition: 0,
    version: 1,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeService() {
  const repo = {
    listPalettes: vi.fn().mockResolvedValue([]),
    listStyles: vi.fn().mockResolvedValue([]),
    findPalette: vi.fn().mockResolvedValue(palette()),
    findPaletteByClientId: vi.fn().mockResolvedValue(null),
    findStyle: vi.fn().mockResolvedValue(style()),
    findStyleByClientId: vi.fn().mockResolvedValue(null),
    nextPaletteSortPosition: vi.fn().mockResolvedValue(2),
    nextStyleSortPosition: vi.fn().mockResolvedValue(4),
    insertPalette: vi.fn((values: Record<string, unknown>) => Promise.resolve(palette(values))),
    insertPaletteWithStyles: vi.fn((values: Record<string, unknown>) => Promise.resolve(palette({ id: 9, ...values }))),
    insertStyle: vi.fn((values: Record<string, unknown>) => Promise.resolve(style(values))),
    updatePalette: vi.fn((id: number, _userId: number, patch: Record<string, unknown>) => Promise.resolve(palette({ id, ...patch, version: 2 }))),
    updateStyle: vi.fn((id: number, _userId: number, patch: Record<string, unknown>) => Promise.resolve(style({ id, ...patch, version: 2 }))),
    setPaletteDeleted: vi.fn((id: number, _userId: number, deleted: boolean) => Promise.resolve(palette({ id, deletedAt: deleted ? NOW : null }))),
    setStyleDeleted: vi.fn((id: number, _userId: number, deleted: boolean) => Promise.resolve(style({ id, deletedAt: deleted ? NOW : null }))),
    reorderStyles: vi.fn(),
    reorderPalettes: vi.fn(),
    recentStyleIds: vi.fn().mockResolvedValue([]),
    refreshAnnotationFallbacks: vi.fn().mockResolvedValue(0),
    listStylesByIds: vi.fn().mockResolvedValue([]),
    countAnnotationsByStyle: vi.fn().mockResolvedValue(new Map()),
  };
  return { service: new HighlightStyleService(repo as never), repo };
}

describe('HighlightStyleService', () => {
  describe('palettes', () => {
    it('creates a palette at the end of the list and never returns the owner id', async () => {
      const { service, repo } = makeService();

      const created = await service.createPalette(makeUser(), { name: 'Research' });

      expect(repo.insertPalette).toHaveBeenCalledWith({ userId: 1, name: 'Research', sortPosition: 2 });
      expect(created).not.toHaveProperty('userId');
    });

    it('returns the existing palette when a create is retried with the same client id', async () => {
      const { service, repo } = makeService();
      repo.findPaletteByClientId.mockResolvedValue(palette({ id: 5 }));

      const result = await service.createPalette(makeUser(), { name: 'Research', clientId: '33333333-3333-4333-8333-333333333333' });

      expect(result.id).toBe(5);
      expect(repo.insertPalette).not.toHaveBeenCalled();
    });

    it("treats another user's palette as missing", async () => {
      const { service, repo } = makeService();
      repo.findPalette.mockResolvedValue(palette({ userId: 2 }));

      await expect(service.updatePalette(3, makeUser(1), { name: 'Mine now' })).rejects.toThrow(NotFoundException);
      await expect(service.setPaletteDeleted(3, makeUser(1), true)).rejects.toThrow(NotFoundException);
      expect(repo.updatePalette).not.toHaveBeenCalled();
      expect(repo.setPaletteDeleted).not.toHaveBeenCalled();
    });

    it('answers a stale baseVersion with a conflict carrying the current palette', async () => {
      const { service, repo } = makeService();
      repo.updatePalette.mockResolvedValue(null);
      repo.findPalette.mockResolvedValue(palette({ version: 4, name: 'Newer' }));

      const error = await service.updatePalette(3, makeUser(), { name: 'Older', baseVersion: 3 }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({ errorCode: 'VERSION_CONFLICT', current: { version: 4, name: 'Newer' } });
    });
  });

  describe('starter palette', () => {
    it('creates the six sample styles with derived device fallbacks, once', async () => {
      const { service, repo } = makeService();

      await service.createStarterPalette(makeUser());

      const [paletteValues, styles] = repo.insertPaletteWithStyles.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>[]];
      expect(paletteValues).toMatchObject({ userId: 1, clientId: STARTER_PALETTE_CLIENT_ID });
      expect(styles).toHaveLength(STARTER_STYLES.length);
      expect(styles[0]).toMatchObject({ name: 'Plot clue', fallbackColor: '#F4A340', fallbackStyle: 'highlight', sortPosition: 0 });
      expect(styles.find((s) => s.name === 'Question')).toMatchObject({ fallbackStyle: 'underline' });
    });

    it('returns the existing starter palette instead of making a second one', async () => {
      const { service, repo } = makeService();
      repo.findPaletteByClientId.mockResolvedValue(palette({ id: 9, clientId: STARTER_PALETTE_CLIENT_ID }));

      const result = await service.createStarterPalette(makeUser());

      expect(result.id).toBe(9);
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });

    it('restores a deleted starter palette rather than duplicating it', async () => {
      const { service, repo } = makeService();
      repo.findPaletteByClientId.mockResolvedValue(palette({ id: 9, clientId: STARTER_PALETTE_CLIENT_ID, deletedAt: NOW }));
      repo.findPalette.mockResolvedValue(palette({ id: 9, deletedAt: NOW }));

      await service.createStarterPalette(makeUser());

      expect(repo.setPaletteDeleted).toHaveBeenCalledWith(9, 1, false);
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });
  });

  describe('styles', () => {
    it('validates and stores a style with its derived fallback', async () => {
      const { service, repo } = makeService();

      await service.createStyle(makeUser(), { paletteId: 3, name: 'Plot clue', definition: PLOT_CLUE });

      expect(repo.insertStyle).toHaveBeenCalledWith(
        expect.objectContaining({
          paletteId: 3,
          definition: { ...PLOT_CLUE, schemaVersion: 2 },
          fallbackColor: '#F4A340',
          fallbackStyle: 'highlight',
          sortPosition: 4,
        }),
      );
    });

    it('rejects an invalid definition with every problem listed', async () => {
      const { service, repo } = makeService();

      const error = await service
        .createStyle(makeUser(), {
          paletteId: 3,
          name: 'Bad',
          definition: { schemaVersion: 1, layers: [{ type: 'fill', color: 'red', opacity: 9 }] },
        })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect(((error as BadRequestException).getResponse() as { errors: string[] }).errors).toHaveLength(2);
      expect(repo.insertStyle).not.toHaveBeenCalled();
    });

    it('will not add a style to a deleted palette', async () => {
      const { service, repo } = makeService();
      repo.findPalette.mockResolvedValue(palette({ deletedAt: NOW }));

      await expect(service.createStyle(makeUser(), { paletteId: 3, name: 'X', definition: PLOT_CLUE })).rejects.toThrow(BadRequestException);
    });

    it('refreshes the device fallback of every highlight wearing a style when its look changes', async () => {
      const { service, repo } = makeService();
      const boxed = { schemaVersion: 1, layers: [{ type: 'underline', color: '#38BDF8', thickness: 2, line: 'double' }] };

      await service.updateStyle(7, makeUser(), { definition: boxed });

      expect(repo.updateStyle).toHaveBeenCalledWith(
        7,
        1,
        expect.objectContaining({ fallbackColor: '#38BDF8', fallbackStyle: 'underline' }),
        undefined,
      );
      expect(repo.refreshAnnotationFallbacks).toHaveBeenCalledWith(1, 7, { color: '#38BDF8', style: 'underline' });
    });

    it('does not touch highlights when only the name changes', async () => {
      const { service, repo } = makeService();

      await service.updateStyle(7, makeUser(), { name: 'Clue' });

      expect(repo.refreshAnnotationFallbacks).not.toHaveBeenCalled();
    });

    it('answers a stale baseVersion with a conflict carrying the current style', async () => {
      const { service, repo } = makeService();
      repo.updateStyle.mockResolvedValue(null);
      repo.findStyle.mockResolvedValue(style({ version: 6 }));

      await expect(service.updateStyle(7, makeUser(), { name: 'Old', baseVersion: 5 })).rejects.toThrow(ConflictException);
      expect(repo.refreshAnnotationFallbacks).not.toHaveBeenCalled();
    });

    it('will not restore a style whose palette is deleted', async () => {
      const { service, repo } = makeService();
      repo.findStyle.mockResolvedValue(style({ deletedAt: NOW }));
      repo.findPalette.mockResolvedValue(palette({ deletedAt: NOW }));

      await expect(service.setStyleDeleted(7, makeUser(), false)).rejects.toThrow(BadRequestException);
      expect(repo.setStyleDeleted).not.toHaveBeenCalled();
    });

    it('refuses a reorder that names styles outside the palette', async () => {
      const { service, repo } = makeService();
      repo.reorderStyles.mockResolvedValue(1);

      await expect(service.reorderStyles(makeUser(), { paletteId: 3, styleIds: [7, 8] })).rejects.toThrow(ForbiddenException);
    });

    it('lists styles with how many live highlights wear each', async () => {
      const { service, repo } = makeService();
      repo.listStyles.mockResolvedValue([style({ id: 7 }), style({ id: 8 })]);
      repo.countAnnotationsByStyle.mockResolvedValue(new Map([[7, 12]]));

      const result = await service.listStyles(makeUser(), {});

      expect(result.map((s) => s.annotationCount)).toEqual([12, 0]);
    });
  });

  describe('duplicating and reordering', () => {
    it('copies a style into the same palette under the new name, keeping its look', async () => {
      const { service, repo } = makeService();

      const copy = await service.duplicateStyle(7, makeUser(), { name: 'Plot clue (copy)' });

      expect(repo.insertStyle).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 1,
          paletteId: 3,
          name: 'Plot clue (copy)',
          definition: PLOT_CLUE,
          fallbackColor: '#F4A340',
          sortPosition: 4,
        }),
      );
      expect(copy).not.toHaveProperty('userId');
    });

    it("will not copy another user's style", async () => {
      const { service, repo } = makeService();
      repo.findStyle.mockResolvedValue(style({ userId: 2 }));

      await expect(service.duplicateStyle(7, makeUser(), {})).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.insertStyle).not.toHaveBeenCalled();
    });

    it('returns the existing copy when a duplicate is retried with the same client id', async () => {
      const { service, repo } = makeService();
      repo.findStyleByClientId.mockResolvedValue(style({ id: 12, name: 'Plot clue copy' }));

      const copy = await service.duplicateStyle(7, makeUser(), { clientId: '7f0c3c1e-2d5b-4c47-9a8e-0f4a8b8f2a11' });

      expect(copy.id).toBe(12);
      expect(repo.insertStyle).not.toHaveBeenCalled();
    });

    it('copies a palette with its live styles, in order, as an independent palette', async () => {
      const { service, repo } = makeService();
      repo.listStyles.mockResolvedValue([style({ id: 7, sortPosition: 0 }), style({ id: 8, name: 'Question', sortPosition: 1 })]);

      const copy = await service.duplicatePalette(3, makeUser(), {});

      expect(repo.listStyles).toHaveBeenCalledWith(1, { paletteId: 3 });
      const [newPalette, newStyles] = repo.insertPaletteWithStyles.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>[]];
      expect(newPalette).toMatchObject({ userId: 1, name: 'Research copy', sortPosition: 2 });
      expect(newStyles.map((entry) => [entry.name, entry.sortPosition])).toEqual([
        ['Plot clue', 0],
        ['Question', 1],
      ]);
      expect(newStyles[0]).not.toHaveProperty('clientId');
      expect(copy.id).toBe(9);
    });

    it('will not copy a deleted palette', async () => {
      const { service, repo } = makeService();
      repo.findPalette.mockResolvedValue(palette({ deletedAt: NOW }));

      await expect(service.duplicatePalette(3, makeUser(), {})).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });

    it('reorders palettes and refuses ids the caller does not own', async () => {
      const { service, repo } = makeService();
      repo.reorderPalettes.mockResolvedValueOnce(2).mockResolvedValueOnce(1);

      await service.reorderPalettes(makeUser(), { paletteIds: [4, 3] });
      expect(repo.reorderPalettes).toHaveBeenCalledWith(1, [4, 3]);
      await expect(service.reorderPalettes(makeUser(), { paletteIds: [4, 99] })).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('stores new symbol, pattern and text layers', async () => {
      const { service, repo } = makeService();
      const definition = {
        schemaVersion: 2,
        layers: [
          { type: 'text', color: '#b45309', emphasis: true },
          { type: 'symbol', symbol: 'star', color: '#E5B563', scale: 0.8, placement: 'start' },
          { type: 'pattern', shape: 'flame', color: '#F4A340', thickness: 1.5, position: 'around' },
        ],
      };

      await service.createStyle(makeUser(), { paletteId: 3, name: 'Fiery', definition });

      expect(repo.insertStyle).toHaveBeenCalledWith(
        expect.objectContaining({
          definition: expect.objectContaining({ schemaVersion: 2, layers: expect.arrayContaining([expect.objectContaining({ color: '#B45309' })]) }),
          fallbackColor: '#B45309',
          fallbackStyle: 'underline',
        }),
      );
    });
  });

  describe('favourites and number keys', () => {
    it('stores a favourite', async () => {
      const { service, repo } = makeService();

      await service.updateStyle(7, makeUser(), { isFavorite: true });

      expect(repo.updateStyle).toHaveBeenCalledWith(7, 1, { isFavorite: true }, undefined);
    });

    it('makes a style with a number key a favourite too', async () => {
      const { service, repo } = makeService();

      await service.updateStyle(7, makeUser(), { shortcut: 3 });

      expect(repo.updateStyle).toHaveBeenCalledWith(7, 1, { isFavorite: true, shortcut: 3 }, undefined);
    });

    it('removes the number key when a style stops being a favourite', async () => {
      const { service, repo } = makeService();

      await service.updateStyle(7, makeUser(), { isFavorite: false });

      expect(repo.updateStyle).toHaveBeenCalledWith(7, 1, { isFavorite: false, shortcut: null }, undefined);
    });

    it('clears just the number key', async () => {
      const { service, repo } = makeService();

      await service.updateStyle(7, makeUser(), { shortcut: null });

      expect(repo.updateStyle).toHaveBeenCalledWith(7, 1, { shortcut: null }, undefined);
    });

    it("never sets a key on another user's style", async () => {
      const { service, repo } = makeService();
      repo.findStyle.mockResolvedValue(style({ userId: 2 }));

      await expect(service.updateStyle(7, makeUser(), { shortcut: 1 })).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.updateStyle).not.toHaveBeenCalled();
    });

    it('lists recently used styles, bounded', async () => {
      const { service, repo } = makeService();
      repo.recentStyleIds.mockResolvedValue([8, 7]);

      await expect(service.recentStyles(makeUser())).resolves.toEqual([8, 7]);
      expect(repo.recentStyleIds).toHaveBeenCalledWith(1, HIGHLIGHT_RECENT_STYLES_LIMIT);
    });
  });

  describe('palette files', () => {
    const file = (styles: unknown[]) => ({
      kind: HIGHLIGHT_PALETTE_FILE_KIND,
      formatVersion: 1,
      exportedAt: NOW.toISOString(),
      palette: { name: 'Shared', styles },
    });

    it('exports names and definitions of the live styles only', async () => {
      const { service, repo } = makeService();
      repo.listStyles.mockResolvedValue([style()]);

      const exported = await service.exportPalette(3, makeUser());

      expect(repo.listStyles).toHaveBeenCalledWith(1, { paletteId: 3 });
      expect(exported).toMatchObject({
        kind: HIGHLIGHT_PALETTE_FILE_KIND,
        palette: { name: 'Research', styles: [{ name: 'Plot clue', definition: PLOT_CLUE }] },
      });
      expect(JSON.stringify(exported)).not.toMatch(/userId|clientId|"id"/);
    });

    it("will not export another user's palette", async () => {
      const { service, repo } = makeService();
      repo.findPalette.mockResolvedValue(palette({ userId: 2 }));

      await expect(service.exportPalette(3, makeUser())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('imports into a new palette with derived fallbacks and reports what it skipped', async () => {
      const { service, repo } = makeService();

      const result = await service.importPalette(makeUser(), {
        file: file([
          { name: 'Plot clue', definition: PLOT_CLUE },
          { name: 'Broken', definition: { schemaVersion: 2, layers: [{ type: 'fill', color: 'red', opacity: 2 }] } },
        ]),
      });

      const [newPalette, newStyles] = repo.insertPaletteWithStyles.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>[]];
      expect(newPalette).toMatchObject({ userId: 1, name: 'Shared', sortPosition: 2 });
      expect(newStyles).toEqual([
        expect.objectContaining({ userId: 1, name: 'Plot clue', fallbackColor: '#F4A340', fallbackStyle: 'highlight', sortPosition: 0 }),
      ]);
      expect(result).toMatchObject({ importedCount: 1, skipped: [{ position: 2, name: 'Broken' }], trimmed: [] });
      expect(result.palette).not.toHaveProperty('userId');
    });

    it('rejects a file that is not a palette file', async () => {
      const { service, repo } = makeService();

      await expect(service.importPalette(makeUser(), { file: { kind: 'something else' } })).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });

    it('rejects a file with no usable styles instead of creating an empty palette', async () => {
      const { service, repo } = makeService();

      await expect(service.importPalette(makeUser(), { file: file([{ name: 'Broken', definition: { layers: 'nope' } }]) })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });

    it('returns the earlier palette when an import is retried with the same client id', async () => {
      const { service, repo } = makeService();
      repo.findPaletteByClientId.mockResolvedValue(palette({ id: 11, name: 'Shared' }));

      const result = await service.importPalette(makeUser(), { file: file([]), clientId: '6f1d8c6e-6a7c-4b0e-9a55-0b7a1c7d2e10' });

      expect(result.palette.id).toBe(11);
      expect(repo.insertPaletteWithStyles).not.toHaveBeenCalled();
    });
  });

  describe('resolveForAnnotation', () => {
    it('gives the annotation module the style id and device fallback', async () => {
      const { service } = makeService();

      await expect(service.resolveForAnnotation(7, makeUser())).resolves.toEqual({ id: 7, fallbackColor: '#F4A340', fallbackStyle: 'highlight' });
    });

    it.each([
      ['another user', style({ userId: 2 })],
      ['a deleted style', style({ deletedAt: NOW })],
      ['a missing style', null],
    ])('refuses %s', async (_label, row) => {
      const { service, repo } = makeService();
      repo.findStyle.mockResolvedValue(row);

      await expect(service.resolveForAnnotation(7, makeUser())).rejects.toThrow(BadRequestException);
    });
  });

  it('describes styles for exports, deleted ones included', async () => {
    const { service, repo } = makeService();
    repo.listStylesByIds.mockResolvedValue([style({ id: 7, deletedAt: NOW })]);

    const described = await service.describeStylesForExport(makeUser(), [7, 7]);

    expect(repo.listStylesByIds).toHaveBeenCalledWith(1, [7]);
    expect(described.get(7)).toEqual({ name: 'Plot clue', definition: PLOT_CLUE });
  });
});
