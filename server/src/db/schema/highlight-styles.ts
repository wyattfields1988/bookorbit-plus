import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgTable, serial, smallint, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import type { HighlightFallbackStyle, HighlightStyleDefinition } from '@bookorbit/types';

import { users } from './auth';

// reusable highlight palettes and styles. Kept in their own file so upstream BookOrbit
// schema changes rarely touch it. Rows are soft-deleted (deleted_at) so highlights that use a deleted
// style keep their full look, and so a deletion can reach other devices before any purge.

export const highlightPalettes = pgTable(
  'highlight_palettes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Client-generated, so a palette created offline can be retried without duplicating it.
    clientId: uuid('client_id').notNull().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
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
    uniqueIndex('highlight_palettes_user_client_id_uidx').on(t.userId, t.clientId),
    index('highlight_palettes_user_order_idx').on(t.userId, t.sortPosition, t.id),
    index('highlight_palettes_user_updated_idx').on(t.userId, t.updatedAt),
    check('highlight_palettes_version_positive_chk', sql`${t.version} >= 1`),
  ],
);

export type HighlightPaletteRow = typeof highlightPalettes.$inferSelect;
export type NewHighlightPalette = typeof highlightPalettes.$inferInsert;

export const highlightStyles = pgTable(
  'highlight_styles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    paletteId: integer('palette_id')
      .notNull()
      .references(() => highlightPalettes.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id').notNull().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(),
    // Validated with validateHighlightStyleDefinition before it is stored; carries its own schemaVersion.
    definition: jsonb('definition').$type<HighlightStyleDefinition>().notNull(),
    // What devices and the classic renderer show; derived from the definition on every write.
    fallbackColor: varchar('fallback_color', { length: 20 }).notNull(),
    fallbackStyle: varchar('fallback_style', { length: 20 }).$type<HighlightFallbackStyle>().notNull(),
    isFavorite: boolean('is_favorite').notNull().default(false),
    // Number key (1 to 9) that applies the style while text is selected; one style per key per user.
    shortcut: smallint('shortcut'),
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
    uniqueIndex('highlight_styles_user_client_id_uidx').on(t.userId, t.clientId),
    uniqueIndex('highlight_styles_user_shortcut_uidx')
      .on(t.userId, t.shortcut)
      .where(sql`${t.shortcut} is not null`),
    check('highlight_styles_shortcut_range_chk', sql`${t.shortcut} is null or ${t.shortcut} between 1 and 9`),
    index('highlight_styles_palette_order_idx').on(t.paletteId, t.sortPosition, t.id),
    index('highlight_styles_user_updated_idx').on(t.userId, t.updatedAt),
    check('highlight_styles_fallback_style_chk', sql`${t.fallbackStyle} in ('highlight', 'underline', 'strikethrough', 'squiggly', 'invert')`),
    check('highlight_styles_version_positive_chk', sql`${t.version} >= 1`),
  ],
);

export type HighlightStyleRow = typeof highlightStyles.$inferSelect;
export type NewHighlightStyle = typeof highlightStyles.$inferInsert;
