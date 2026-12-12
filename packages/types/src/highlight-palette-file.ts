import {
  HIGHLIGHT_PALETTE_NAME_MAX_LENGTH,
  HIGHLIGHT_STYLE_NAME_MAX_LENGTH,
  HIGHLIGHT_STYLE_SCHEMA_VERSION,
  readDrawableHighlightLayers,
  validateHighlightStyleDefinition,
  type HighlightPalette,
  type HighlightStyleDefinition,
} from "./highlight-style";

/**
 * A palette saved as a file, for backups and sharing. It holds only names and style definitions:
 * no ids, owners or usage, so a file is safe to hand to someone else.
 */
export const HIGHLIGHT_PALETTE_FILE_KIND = "bookorbit.highlight-palette";
/** Palette files exported by LoreKeeper, the fork these styles came from. Still accepted on import. */
const LEGACY_HIGHLIGHT_PALETTE_FILE_KINDS: readonly string[] = ["lorekeep.highlight-palette"];
export const HIGHLIGHT_PALETTE_FILE_VERSION = 1;
export const HIGHLIGHT_PALETTE_FILE_MAX_STYLES = 200;
export const HIGHLIGHT_PALETTE_FILE_EXTENSION = ".bookorbit-palette.json";

export interface HighlightPaletteFileStyle {
  name: string;
  definition: HighlightStyleDefinition;
}

export interface HighlightPaletteFile {
  kind: typeof HIGHLIGHT_PALETTE_FILE_KIND;
  formatVersion: number;
  exportedAt: string;
  palette: { name: string; styles: HighlightPaletteFileStyle[] };
}

export interface HighlightPaletteFileProblem {
  /** Position of the style in the file, from 1. */
  position: number;
  name: string;
  reason: string;
}

export type HighlightPaletteFileRead =
  | {
      ok: true;
      name: string;
      styles: HighlightPaletteFileStyle[];
      /** Styles left out because nothing in them could be used. */
      skipped: HighlightPaletteFileProblem[];
      /** Styles kept without some layers this version does not understand. */
      trimmed: HighlightPaletteFileProblem[];
    }
  | { ok: false; errors: string[] };

export function buildHighlightPaletteFile(name: string, styles: readonly HighlightPaletteFileStyle[], exportedAt = new Date()): HighlightPaletteFile {
  return {
    kind: HIGHLIGHT_PALETTE_FILE_KIND,
    formatVersion: HIGHLIGHT_PALETTE_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    palette: { name, styles: styles.map((style) => ({ name: style.name, definition: style.definition })) },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanName(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Reads a palette file someone wants to import. Strict about the envelope, forgiving about styles:
 * a style from a newer version keeps the layers this version can draw, and a style with nothing
 * usable is skipped and reported instead of failing the whole file.
 */
export function readHighlightPaletteFile(raw: unknown): HighlightPaletteFileRead {
  if (!isRecord(raw) || (raw.kind !== HIGHLIGHT_PALETTE_FILE_KIND && !LEGACY_HIGHLIGHT_PALETTE_FILE_KINDS.includes(String(raw.kind))))
    return { ok: false, errors: ["This is not a highlight palette file."] };
  if (typeof raw.formatVersion !== "number" || !Number.isInteger(raw.formatVersion) || raw.formatVersion < 1) {
    return { ok: false, errors: ["The palette file has no valid format version."] };
  }
  const palette = raw.palette;
  if (!isRecord(palette) || !Array.isArray(palette.styles)) return { ok: false, errors: ["The palette file has no styles list."] };
  const name = cleanName(palette.name, HIGHLIGHT_PALETTE_NAME_MAX_LENGTH);
  if (!name) return { ok: false, errors: ["The palette in the file has no name."] };
  if (palette.styles.length > HIGHLIGHT_PALETTE_FILE_MAX_STYLES) {
    return { ok: false, errors: [`A palette file can hold at most ${HIGHLIGHT_PALETTE_FILE_MAX_STYLES} styles.`] };
  }

  const styles: HighlightPaletteFileStyle[] = [];
  const skipped: HighlightPaletteFileProblem[] = [];
  const trimmed: HighlightPaletteFileProblem[] = [];
  palette.styles.forEach((entry, index) => {
    const position = index + 1;
    const styleName = isRecord(entry) ? cleanName(entry.name, HIGHLIGHT_STYLE_NAME_MAX_LENGTH) : "";
    if (!isRecord(entry) || !styleName) {
      skipped.push({ position, name: styleName, reason: "missing name" });
      return;
    }
    const strict = validateHighlightStyleDefinition(entry.definition);
    if (strict.ok) {
      styles.push({ name: styleName, definition: strict.definition });
      return;
    }
    // Keep what this version understands; unknown layers or a newer schema should not lose a style.
    const layers = readDrawableHighlightLayers(entry.definition);
    const kept = layers.length > 0 ? validateHighlightStyleDefinition({ schemaVersion: HIGHLIGHT_STYLE_SCHEMA_VERSION, layers }) : null;
    if (kept?.ok) {
      styles.push({ name: styleName, definition: kept.definition });
      trimmed.push({ position, name: styleName, reason: "some layers are not supported and were left out" });
    } else {
      skipped.push({ position, name: styleName, reason: ("errors" in strict ? strict.errors[0] : undefined) ?? "invalid style" });
    }
  });
  return { ok: true, name, styles, skipped, trimmed };
}

/** What the server answers after an import: the new palette and what was left out or trimmed. */
export interface HighlightPaletteImportResult {
  palette: HighlightPalette;
  importedCount: number;
  skipped: HighlightPaletteFileProblem[];
  trimmed: HighlightPaletteFileProblem[];
}
