import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { annotations, highlightPalettes, highlightStyles, type NewHighlightPalette, type NewHighlightStyle } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export interface ListOptions {
  includeDeleted?: boolean;
  updatedSince?: Date;
}

@Injectable()
export class HighlightStyleRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private listConditions(table: typeof highlightPalettes | typeof highlightStyles, userId: number, options: ListOptions): SQL[] {
    const conditions: SQL[] = [eq(table.userId, userId)];
    // A sync caller asking for changes since a time needs the tombstones too.
    if (options.updatedSince) conditions.push(gt(table.updatedAt, options.updatedSince));
    else if (!options.includeDeleted) conditions.push(isNull(table.deletedAt));
    return conditions;
  }

  listPalettes(userId: number, options: ListOptions = {}) {
    return this.db
      .select()
      .from(highlightPalettes)
      .where(and(...this.listConditions(highlightPalettes, userId, options)))
      .orderBy(asc(highlightPalettes.sortPosition), asc(highlightPalettes.id));
  }

  listStyles(userId: number, options: ListOptions & { paletteId?: number } = {}) {
    const conditions = this.listConditions(highlightStyles, userId, options);
    if (options.paletteId !== undefined) conditions.push(eq(highlightStyles.paletteId, options.paletteId));
    return this.db
      .select()
      .from(highlightStyles)
      .where(and(...conditions))
      .orderBy(asc(highlightStyles.paletteId), asc(highlightStyles.sortPosition), asc(highlightStyles.id));
  }

  async findPalette(id: number) {
    const [row] = await this.db.select().from(highlightPalettes).where(eq(highlightPalettes.id, id)).limit(1);
    return row ?? null;
  }

  async findPaletteByClientId(userId: number, clientId: string) {
    const [row] = await this.db
      .select()
      .from(highlightPalettes)
      .where(and(eq(highlightPalettes.userId, userId), eq(highlightPalettes.clientId, clientId)))
      .limit(1);
    return row ?? null;
  }

  async findStyle(id: number) {
    const [row] = await this.db.select().from(highlightStyles).where(eq(highlightStyles.id, id)).limit(1);
    return row ?? null;
  }

  async findStyleByClientId(userId: number, clientId: string) {
    const [row] = await this.db
      .select()
      .from(highlightStyles)
      .where(and(eq(highlightStyles.userId, userId), eq(highlightStyles.clientId, clientId)))
      .limit(1);
    return row ?? null;
  }

  async nextPaletteSortPosition(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ next: sql<number>`coalesce(max(${highlightPalettes.sortPosition}) + 1, 0)::int` })
      .from(highlightPalettes)
      .where(eq(highlightPalettes.userId, userId));
    return row?.next ?? 0;
  }

  async nextStyleSortPosition(paletteId: number): Promise<number> {
    const [row] = await this.db
      .select({ next: sql<number>`coalesce(max(${highlightStyles.sortPosition}) + 1, 0)::int` })
      .from(highlightStyles)
      .where(eq(highlightStyles.paletteId, paletteId));
    return row?.next ?? 0;
  }

  async insertPalette(values: NewHighlightPalette) {
    const [row] = await this.db.insert(highlightPalettes).values(values).returning();
    return row;
  }

  /** Inserts a palette and its styles together, so a starter palette is never left half-built. */
  async insertPaletteWithStyles(palette: NewHighlightPalette, styles: Omit<NewHighlightStyle, 'paletteId'>[]) {
    return this.db.transaction(async (tx) => {
      const [created] = await tx.insert(highlightPalettes).values(palette).returning();
      if (styles.length > 0) await tx.insert(highlightStyles).values(styles.map((style) => ({ ...style, paletteId: created.id })));
      return created;
    });
  }

  async insertStyle(values: NewHighlightStyle) {
    const [row] = await this.db.insert(highlightStyles).values(values).returning();
    return row;
  }

  /**
   * Applies a change only if the row is still at `baseVersion` (when given). Returns null when the
   * row moved on, so the caller can answer with a conflict and the current copy.
   */
  async updatePalette(id: number, userId: number, patch: Partial<NewHighlightPalette>, baseVersion?: number) {
    const [row] = await this.db
      .update(highlightPalettes)
      .set({ ...patch, version: sql`${highlightPalettes.version} + 1`, updatedAt: sql`now()` })
      .where(
        and(
          eq(highlightPalettes.id, id),
          eq(highlightPalettes.userId, userId),
          ...(baseVersion !== undefined ? [eq(highlightPalettes.version, baseVersion)] : []),
        ),
      )
      .returning();
    return row ?? null;
  }

  async updateStyle(id: number, userId: number, patch: Partial<NewHighlightStyle>, baseVersion?: number) {
    return this.db.transaction(async (tx) => {
      // A number key belongs to one style: taking it releases it from whichever style had it.
      if (typeof patch.shortcut === 'number') {
        await tx
          .update(highlightStyles)
          .set({ shortcut: null, version: sql`${highlightStyles.version} + 1`, updatedAt: sql`now()` })
          .where(and(eq(highlightStyles.userId, userId), eq(highlightStyles.shortcut, patch.shortcut), ne(highlightStyles.id, id)));
      }
      const [row] = await tx
        .update(highlightStyles)
        .set({ ...patch, version: sql`${highlightStyles.version} + 1`, updatedAt: sql`now()` })
        .where(
          and(
            eq(highlightStyles.id, id),
            eq(highlightStyles.userId, userId),
            ...(baseVersion !== undefined ? [eq(highlightStyles.version, baseVersion)] : []),
          ),
        )
        .returning();
      return row ?? null;
    });
  }

  /** Soft-deletes or restores a palette together with the styles that went with it. */
  async setPaletteDeleted(id: number, userId: number, deleted: boolean) {
    return this.db.transaction(async (tx) => {
      const [before] = await tx
        .select({ deletedAt: highlightPalettes.deletedAt })
        .from(highlightPalettes)
        .where(and(eq(highlightPalettes.id, id), eq(highlightPalettes.userId, userId)))
        .for('update');
      if (!before) return null;
      const [palette] = await tx
        .update(highlightPalettes)
        .set({ deletedAt: deleted ? sql`now()` : null, version: sql`${highlightPalettes.version} + 1`, updatedAt: sql`now()` })
        .where(eq(highlightPalettes.id, id))
        .returning();
      // now() is the transaction's start time, so styles deleted here share the palette's exact
      // timestamp; restoring brings back only those, not styles the user had deleted on their own.
      const styleScope = deleted
        ? isNull(highlightStyles.deletedAt)
        : before.deletedAt
          ? eq(highlightStyles.deletedAt, before.deletedAt)
          : sql`false`;
      await tx
        .update(highlightStyles)
        .set({ deletedAt: deleted ? sql`now()` : null, version: sql`${highlightStyles.version} + 1`, updatedAt: sql`now()` })
        .where(and(eq(highlightStyles.paletteId, id), styleScope));
      return palette;
    });
  }

  async setStyleDeleted(id: number, userId: number, deleted: boolean) {
    const [row] = await this.db
      .update(highlightStyles)
      .set({
        deletedAt: deleted ? sql`now()` : null,
        // A deleted style gives up its number key, so restoring it can never clash with a newer owner.
        ...(deleted ? { shortcut: null } : {}),
        version: sql`${highlightStyles.version} + 1`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(highlightStyles.id, id), eq(highlightStyles.userId, userId)))
      .returning();
    return row ?? null;
  }

  async reorderPalettes(userId: number, orderedIds: number[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let updated = 0;
      for (const [position, id] of orderedIds.entries()) {
        const rows = await tx
          .update(highlightPalettes)
          .set({ sortPosition: position, version: sql`${highlightPalettes.version} + 1`, updatedAt: sql`now()` })
          .where(and(eq(highlightPalettes.id, id), eq(highlightPalettes.userId, userId)))
          .returning({ id: highlightPalettes.id });
        updated += rows.length;
      }
      return updated;
    });
  }

  async reorderStyles(userId: number, paletteId: number, orderedIds: number[]): Promise<number> {
    return this.db.transaction(async (tx) => {
      let updated = 0;
      for (const [position, id] of orderedIds.entries()) {
        const rows = await tx
          .update(highlightStyles)
          .set({ sortPosition: position, version: sql`${highlightStyles.version} + 1`, updatedAt: sql`now()` })
          .where(and(eq(highlightStyles.id, id), eq(highlightStyles.userId, userId), eq(highlightStyles.paletteId, paletteId)))
          .returning({ id: highlightStyles.id });
        updated += rows.length;
      }
      return updated;
    });
  }

  /**
   * Gives every highlight wearing these styles the styles' current device fallback, bumping their
   * version so KOReader and Kobo receive the new colour on their next sync. Only rows whose fallback
   * actually changes are touched.
   */
  async refreshAnnotationFallbacks(userId: number, styleId: number, fallback: { color: string; style: string }): Promise<number> {
    const rows = await this.db
      .update(annotations)
      .set({
        color: fallback.color,
        style: fallback.style,
        version: sql`${annotations.version} + 1`,
        contentUpdatedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(annotations.userId, userId),
          eq(annotations.styleId, styleId),
          sql`(${annotations.color} is distinct from ${fallback.color} or ${annotations.style} is distinct from ${fallback.style})`,
        ),
      )
      .returning({ id: annotations.id });
    return rows.length;
  }

  /** Styles by id for one user, deleted ones included (exports name the style a highlight wears). */
  listStylesByIds(userId: number, ids: number[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db
      .select()
      .from(highlightStyles)
      .where(and(eq(highlightStyles.userId, userId), inArray(highlightStyles.id, ids)));
  }

  /** The styles the user's newest highlights wear, newest first. Bounded by `limit`. */
  async recentStyleIds(userId: number, limit: number): Promise<number[]> {
    const lastUsed = sql`max(${annotations.createdAt})`;
    const rows = await this.db
      .select({ styleId: annotations.styleId })
      .from(annotations)
      .innerJoin(highlightStyles, eq(highlightStyles.id, annotations.styleId))
      .where(and(eq(annotations.userId, userId), isNull(annotations.deletedAt), isNull(highlightStyles.deletedAt)))
      .groupBy(annotations.styleId)
      .orderBy(desc(lastUsed))
      .limit(limit);
    return rows.map((row) => row.styleId as number);
  }

  async countAnnotationsByStyle(userId: number, styleIds: number[]): Promise<Map<number, number>> {
    if (styleIds.length === 0) return new Map();
    const rows = await this.db
      .select({ styleId: annotations.styleId, count: sql<number>`count(*)::int` })
      .from(annotations)
      .where(and(eq(annotations.userId, userId), inArray(annotations.styleId, styleIds), isNull(annotations.deletedAt)))
      .groupBy(annotations.styleId);
    return new Map(rows.map((row) => [row.styleId as number, row.count]));
  }
}
