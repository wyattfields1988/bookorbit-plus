import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import {
  HIGHLIGHT_RECENT_STYLES_LIMIT,
  HIGHLIGHT_STYLE_NAME_MAX_LENGTH,
  buildHighlightPaletteFile,
  deriveHighlightStyleFallback,
  readHighlightPaletteFile,
  type HighlightPaletteFile,
  type HighlightPaletteFileProblem,
  validateHighlightStyleDefinition,
  type HighlightStyleDefinition,
} from '@bookorbit/types';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { HighlightPaletteRow, HighlightStyleRow } from '../../db/schema';
import {
  CreateHighlightPaletteDto,
  CreateHighlightStyleDto,
  DuplicateHighlightDto,
  ImportHighlightPaletteDto,
  ListHighlightQueryDto,
  ReorderHighlightPalettesDto,
  ReorderHighlightStylesDto,
  UpdateHighlightPaletteDto,
  UpdateHighlightStyleDto,
} from './dto/highlight-style.dto';
import { HighlightStyleRepository, type ListOptions } from './highlight-style.repository';
import { STARTER_PALETTE_CLIENT_ID, STARTER_PALETTE_NAME, STARTER_STYLES } from './starter-palette';

const PALETTE_NOT_FOUND = 'Highlight palette not found';
const STYLE_NOT_FOUND = 'Highlight style not found';

export type HighlightPaletteResponse = Omit<HighlightPaletteRow, 'userId'>;
export type HighlightStyleResponse = Omit<HighlightStyleRow, 'userId'> & { annotationCount?: number };

export interface HighlightStyleExport {
  name: string;
  definition: HighlightStyleDefinition;
}

export interface HighlightPaletteImportResult {
  palette: HighlightPaletteResponse;
  importedCount: number;
  skipped: HighlightPaletteFileProblem[];
  trimmed: HighlightPaletteFileProblem[];
}

/** What the annotation module needs to dress a highlight in a style. */
export interface ResolvedHighlightStyle {
  id: number;
  fallbackColor: string;
  fallbackStyle: string;
}

/** Responses never carry the owner id: the caller is always the owner. */
function withoutOwner<T extends { userId: number }>(row: T): Omit<T, 'userId'> {
  const copy: Partial<T> = { ...row };
  delete copy.userId;
  return copy as Omit<T, 'userId'>;
}

function copyName(name: string): string {
  return `${name} copy`.slice(0, HIGHLIGHT_STYLE_NAME_MAX_LENGTH);
}

function toPalette(row: HighlightPaletteRow): HighlightPaletteResponse {
  return withoutOwner(row);
}

function toStyle(row: HighlightStyleRow): HighlightStyleResponse {
  return withoutOwner(row);
}

@Injectable()
export class HighlightStyleService {
  private readonly logger = new Logger(HighlightStyleService.name);

  constructor(private readonly repo: HighlightStyleRepository) {}

  private listOptions(query: ListHighlightQueryDto): ListOptions {
    return { includeDeleted: query.includeDeleted, ...(query.updatedSince ? { updatedSince: new Date(query.updatedSince) } : {}) };
  }

  private async ownedPalette(id: number, user: RequestUser): Promise<HighlightPaletteRow> {
    const palette = await this.repo.findPalette(id);
    // Another user's palette answers exactly like a missing one, so ids reveal nothing.
    if (!palette || palette.userId !== user.id) throw new NotFoundException(PALETTE_NOT_FOUND);
    return palette;
  }

  private async ownedStyle(id: number, user: RequestUser): Promise<HighlightStyleRow> {
    const style = await this.repo.findStyle(id);
    if (!style || style.userId !== user.id) throw new NotFoundException(STYLE_NOT_FOUND);
    return style;
  }

  private validDefinition(raw: unknown): HighlightStyleDefinition {
    const result = validateHighlightStyleDefinition(raw);
    if (!result.ok) throw new BadRequestException({ message: 'Invalid highlight style definition', errors: result.errors });
    return result.definition;
  }

  private conflict(kind: string, current: unknown): never {
    throw new ConflictException({ message: `This ${kind} was changed somewhere else first`, errorCode: 'VERSION_CONFLICT', current });
  }

  // ── Palettes ────────────────────────────────────────────────

  async listPalettes(user: RequestUser, query: ListHighlightQueryDto): Promise<HighlightPaletteResponse[]> {
    const rows = await this.repo.listPalettes(user.id, this.listOptions(query));
    return rows.map(toPalette);
  }

  async createPalette(user: RequestUser, dto: CreateHighlightPaletteDto): Promise<HighlightPaletteResponse> {
    if (dto.clientId) {
      const existing = await this.repo.findPaletteByClientId(user.id, dto.clientId);
      if (existing) return toPalette(existing);
    }
    const created = await this.repo.insertPalette({
      userId: user.id,
      name: dto.name,
      sortPosition: await this.repo.nextPaletteSortPosition(user.id),
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
    });
    return toPalette(created);
  }

  async updatePalette(id: number, user: RequestUser, dto: UpdateHighlightPaletteDto): Promise<HighlightPaletteResponse> {
    await this.ownedPalette(id, user);
    const updated = await this.repo.updatePalette(
      id,
      user.id,
      { ...(dto.name !== undefined && { name: dto.name }), ...(dto.sortPosition !== undefined && { sortPosition: dto.sortPosition }) },
      dto.baseVersion,
    );
    if (!updated) this.conflict('palette', toPalette(await this.ownedPalette(id, user)));
    return toPalette(updated);
  }

  async setPaletteDeleted(id: number, user: RequestUser, deleted: boolean): Promise<HighlightPaletteResponse> {
    await this.ownedPalette(id, user);
    const palette = await this.repo.setPaletteDeleted(id, user.id, deleted);
    if (!palette) throw new NotFoundException(PALETTE_NOT_FOUND);
    return toPalette(palette);
  }

  async reorderPalettes(user: RequestUser, dto: ReorderHighlightPalettesDto): Promise<void> {
    const updated = await this.repo.reorderPalettes(user.id, dto.paletteIds);
    if (updated !== dto.paletteIds.length) throw new ForbiddenException('One or more palettes are not yours');
  }

  /** Copies a palette and its live styles. The copy is independent: editing it never changes the original. */
  async duplicatePalette(id: number, user: RequestUser, dto: DuplicateHighlightDto): Promise<HighlightPaletteResponse> {
    const event = 'highlight_style.duplicate_palette';
    const startedAt = Date.now();
    if (dto.clientId) {
      const existing = await this.repo.findPaletteByClientId(user.id, dto.clientId);
      if (existing) return toPalette(existing);
    }
    const source = await this.ownedPalette(id, user);
    if (source.deletedAt) throw new BadRequestException('Restore this palette before duplicating it');
    const styles = await this.repo.listStyles(user.id, { paletteId: source.id });
    const palette = await this.repo.insertPaletteWithStyles(
      {
        userId: user.id,
        name: dto.name ?? copyName(source.name),
        sortPosition: await this.repo.nextPaletteSortPosition(user.id),
        ...(dto.clientId ? { clientId: dto.clientId } : {}),
      },
      styles.map((style, index) => ({
        userId: user.id,
        name: style.name,
        definition: style.definition,
        fallbackColor: style.fallbackColor,
        fallbackStyle: style.fallbackStyle,
        sortPosition: index,
      })),
    );
    this.logger.log(
      `[${event}] [end] userId=${user.id} sourcePaletteId=${source.id} paletteId=${palette.id} durationMs=${Date.now() - startedAt} styleCount=${styles.length} - palette duplicated`,
    );
    return toPalette(palette);
  }

  /** The palette as a file: names and definitions of its live styles, nothing personal. */
  async exportPalette(id: number, user: RequestUser): Promise<HighlightPaletteFile> {
    const palette = await this.ownedPalette(id, user);
    if (palette.deletedAt) throw new BadRequestException('Restore this palette before exporting it');
    const styles = await this.repo.listStyles(user.id, { paletteId: palette.id });
    return buildHighlightPaletteFile(palette.name, styles);
  }

  /** Always creates a new palette, so importing never overwrites anything. */
  async importPalette(user: RequestUser, dto: ImportHighlightPaletteDto): Promise<HighlightPaletteImportResult> {
    const event = 'highlight_style.import_palette';
    const startedAt = Date.now();
    if (dto.clientId) {
      const existing = await this.repo.findPaletteByClientId(user.id, dto.clientId);
      if (existing) return { palette: toPalette(existing), importedCount: 0, skipped: [], trimmed: [] };
    }
    const read = readHighlightPaletteFile(dto.file);
    if (!read.ok) throw new BadRequestException({ message: 'Invalid palette file', errors: read.errors });
    if (read.styles.length === 0) {
      throw new BadRequestException({
        message: 'The palette file has no styles this version can use',
        errors: read.skipped.map((problem) => problem.reason),
      });
    }
    const palette = await this.repo.insertPaletteWithStyles(
      {
        userId: user.id,
        name: read.name,
        sortPosition: await this.repo.nextPaletteSortPosition(user.id),
        ...(dto.clientId ? { clientId: dto.clientId } : {}),
      },
      read.styles.map((style, index) => {
        const fallback = deriveHighlightStyleFallback(style.definition);
        return {
          userId: user.id,
          name: style.name,
          definition: style.definition,
          fallbackColor: fallback.color,
          fallbackStyle: fallback.style,
          sortPosition: index,
        };
      }),
    );
    this.logger.log(
      `[${event}] [end] userId=${user.id} paletteId=${palette.id} durationMs=${Date.now() - startedAt} importedCount=${read.styles.length} skippedCount=${read.skipped.length} trimmedCount=${read.trimmed.length} - palette imported`,
    );
    return { palette: toPalette(palette), importedCount: read.styles.length, skipped: read.skipped, trimmed: read.trimmed };
  }

  /** Creates the editable sample palette once; asking again returns it (restoring it if deleted). */
  async createStarterPalette(user: RequestUser): Promise<HighlightPaletteResponse> {
    const event = 'highlight_style.starter_palette';
    const startedAt = Date.now();
    const existing = await this.repo.findPaletteByClientId(user.id, STARTER_PALETTE_CLIENT_ID);
    if (existing) {
      if (!existing.deletedAt) return toPalette(existing);
      return this.setPaletteDeleted(existing.id, user, false);
    }
    try {
      const palette = await this.repo.insertPaletteWithStyles(
        {
          userId: user.id,
          clientId: STARTER_PALETTE_CLIENT_ID,
          name: STARTER_PALETTE_NAME,
          sortPosition: await this.repo.nextPaletteSortPosition(user.id),
        },
        STARTER_STYLES.map((style, index) => {
          const fallback = deriveHighlightStyleFallback(style.definition);
          return {
            userId: user.id,
            name: style.name,
            definition: style.definition,
            fallbackColor: fallback.color,
            fallbackStyle: fallback.style,
            sortPosition: index,
          };
        }),
      );
      this.logger.log(
        `[${event}] [end] userId=${user.id} paletteId=${palette.id} durationMs=${Date.now() - startedAt} styleCount=${STARTER_STYLES.length} - starter palette created`,
      );
      return toPalette(palette);
    } catch (error) {
      // Two simultaneous requests: the loser hits the unique client id and returns the winner's palette.
      const raced = await this.repo.findPaletteByClientId(user.id, STARTER_PALETTE_CLIENT_ID);
      if (raced) return toPalette(raced);
      this.logger.warn(
        `[${event}] [fail] userId=${user.id} durationMs=${Date.now() - startedAt} errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - starter palette failed`,
      );
      throw error;
    }
  }

  // ── Styles ──────────────────────────────────────────────────

  async listStyles(user: RequestUser, query: ListHighlightQueryDto): Promise<HighlightStyleResponse[]> {
    const rows = await this.repo.listStyles(user.id, { ...this.listOptions(query), paletteId: query.paletteId });
    const counts = await this.repo.countAnnotationsByStyle(
      user.id,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({ ...toStyle(row), annotationCount: counts.get(row.id) ?? 0 }));
  }

  async createStyle(user: RequestUser, dto: CreateHighlightStyleDto): Promise<HighlightStyleResponse> {
    if (dto.clientId) {
      const existing = await this.repo.findStyleByClientId(user.id, dto.clientId);
      if (existing) return toStyle(existing);
    }
    const palette = await this.ownedPalette(dto.paletteId, user);
    if (palette.deletedAt) throw new BadRequestException('Restore this palette before adding styles to it');
    const definition = this.validDefinition(dto.definition);
    const fallback = deriveHighlightStyleFallback(definition);
    const created = await this.repo.insertStyle({
      userId: user.id,
      paletteId: palette.id,
      name: dto.name,
      definition,
      fallbackColor: fallback.color,
      fallbackStyle: fallback.style,
      sortPosition: await this.repo.nextStyleSortPosition(palette.id),
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
    });
    return toStyle(created);
  }

  async updateStyle(id: number, user: RequestUser, dto: UpdateHighlightStyleDto): Promise<HighlightStyleResponse> {
    const event = 'highlight_style.update';
    const startedAt = Date.now();
    await this.ownedStyle(id, user);
    if (dto.paletteId !== undefined) {
      const palette = await this.ownedPalette(dto.paletteId, user);
      if (palette.deletedAt) throw new BadRequestException('Restore this palette before moving styles into it');
    }
    const definition = dto.definition !== undefined ? this.validDefinition(dto.definition) : undefined;
    const fallback = definition ? deriveHighlightStyleFallback(definition) : undefined;
    // A shortcut makes a style a favourite; un-favouriting removes its shortcut.
    const isFavorite = typeof dto.shortcut === 'number' ? true : dto.isFavorite;
    const shortcut = dto.isFavorite === false ? null : dto.shortcut;

    const updated = await this.repo.updateStyle(
      id,
      user.id,
      {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.paletteId !== undefined && { paletteId: dto.paletteId }),
        ...(isFavorite !== undefined && { isFavorite }),
        ...(shortcut !== undefined && { shortcut }),
        ...(definition && fallback && { definition, fallbackColor: fallback.color, fallbackStyle: fallback.style }),
      },
      dto.baseVersion,
    );
    if (!updated) this.conflict('style', toStyle(await this.ownedStyle(id, user)));

    if (fallback) {
      const refreshed = await this.repo.refreshAnnotationFallbacks(user.id, id, fallback);
      if (refreshed > 0) {
        this.logger.log(
          `[${event}] [end] userId=${user.id} styleId=${id} durationMs=${Date.now() - startedAt} refreshedHighlights=${refreshed} - style fallback applied to highlights`,
        );
      }
    }
    return toStyle(updated);
  }

  async duplicateStyle(id: number, user: RequestUser, dto: DuplicateHighlightDto): Promise<HighlightStyleResponse> {
    if (dto.clientId) {
      const existing = await this.repo.findStyleByClientId(user.id, dto.clientId);
      if (existing) return toStyle(existing);
    }
    const source = await this.ownedStyle(id, user);
    if (source.deletedAt) throw new BadRequestException('Restore this style before duplicating it');
    const palette = await this.ownedPalette(source.paletteId, user);
    if (palette.deletedAt) throw new BadRequestException('Restore this palette before adding styles to it');
    const created = await this.repo.insertStyle({
      userId: user.id,
      paletteId: palette.id,
      name: dto.name ?? copyName(source.name),
      definition: source.definition,
      fallbackColor: source.fallbackColor,
      fallbackStyle: source.fallbackStyle,
      sortPosition: await this.repo.nextStyleSortPosition(palette.id),
      ...(dto.clientId ? { clientId: dto.clientId } : {}),
    });
    return toStyle(created);
  }

  /** Ids of the styles the user applied most recently, newest first, live styles only. */
  async recentStyles(user: RequestUser): Promise<number[]> {
    return this.repo.recentStyleIds(user.id, HIGHLIGHT_RECENT_STYLES_LIMIT);
  }

  async setStyleDeleted(id: number, user: RequestUser, deleted: boolean): Promise<HighlightStyleResponse> {
    const style = await this.ownedStyle(id, user);
    if (!deleted) {
      const palette = await this.ownedPalette(style.paletteId, user);
      if (palette.deletedAt) throw new BadRequestException('Restore this palette before restoring its styles');
    }
    const updated = await this.repo.setStyleDeleted(id, user.id, deleted);
    if (!updated) throw new NotFoundException(STYLE_NOT_FOUND);
    return toStyle(updated);
  }

  async reorderStyles(user: RequestUser, dto: ReorderHighlightStylesDto): Promise<void> {
    await this.ownedPalette(dto.paletteId, user);
    const updated = await this.repo.reorderStyles(user.id, dto.paletteId, dto.styleIds);
    if (updated !== dto.styleIds.length) throw new ForbiddenException('One or more styles are not in this palette');
  }

  /** For exports: name and definition of the styles these highlights wear, deleted styles included. */
  async describeStylesForExport(user: RequestUser, styleIds: number[]): Promise<Map<number, HighlightStyleExport>> {
    const rows = await this.repo.listStylesByIds(user.id, [...new Set(styleIds)]);
    return new Map(rows.map((row): [number, HighlightStyleExport] => [row.id, { name: row.name, definition: row.definition }]));
  }

  /**
   * For the annotation module: the style a new or edited highlight should wear. Only the owner's live
   * styles can be applied; existing highlights keep pointing at a style after it is deleted.
   */
  async resolveForAnnotation(styleId: number, user: RequestUser): Promise<ResolvedHighlightStyle> {
    const style = await this.repo.findStyle(styleId);
    if (!style || style.userId !== user.id) throw new BadRequestException('Unknown highlight style');
    if (style.deletedAt) throw new BadRequestException('This highlight style was deleted; restore it to use it again');
    return { id: style.id, fallbackColor: style.fallbackColor, fallbackStyle: style.fallbackStyle };
  }
}
