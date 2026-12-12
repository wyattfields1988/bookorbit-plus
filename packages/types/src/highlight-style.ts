/**
 * Highlight styles: a reusable look made of layers drawn bottom to top over a passage.
 *
 * Shared by the server (which validates every definition it stores), the web reader and the future
 * mobile app (which both draw with highlight-style-compose), so a style looks the same
 * everywhere. Plain data and functions only: no DOM, no framework.
 *
 * A style never replaces a highlight's own colour and style. Those stay filled with a fallback that
 * KOReader and Kobo understand (see deriveHighlightStyleFallback), so devices and older views always
 * have a valid look.
 */

/**
 * Version 2 added the symbol, pattern and text layers. Version 1 definitions stay valid as they are;
 * anything validated now is stored as version 2.
 */
export const HIGHLIGHT_STYLE_SCHEMA_VERSION = 2;
export const HIGHLIGHT_STYLE_SCHEMA_VERSIONS = [1, 2] as const;
export type HighlightStyleSchemaVersion = (typeof HIGHLIGHT_STYLE_SCHEMA_VERSIONS)[number];
export const HIGHLIGHT_STYLE_MAX_LAYERS = 6;
export const HIGHLIGHT_STYLE_NAME_MAX_LENGTH = 100;
export const HIGHLIGHT_PALETTE_NAME_MAX_LENGTH = 100;

export const HIGHLIGHT_LAYER_TYPES = ["fill", "underline", "strike", "box", "marginBar", "symbol", "pattern", "text"] as const;
export type HighlightLayerType = (typeof HIGHLIGHT_LAYER_TYPES)[number];

export const HIGHLIGHT_UNDERLINE_LINES = ["solid", "double", "dotted", "dashed", "wavy"] as const;
export type HighlightUnderlineLine = (typeof HIGHLIGHT_UNDERLINE_LINES)[number];

export const HIGHLIGHT_BOX_LINES = ["solid", "double", "dashed"] as const;
export type HighlightBoxLine = (typeof HIGHLIGHT_BOX_LINES)[number];

export const HIGHLIGHT_BOX_CORNERS = ["square", "rounded"] as const;
export type HighlightBoxCorners = (typeof HIGHLIGHT_BOX_CORNERS)[number];

export const HIGHLIGHT_MARGIN_SIDES = ["left", "right"] as const;
export type HighlightMarginSide = (typeof HIGHLIGHT_MARGIN_SIDES)[number];

export const HIGHLIGHT_SYMBOLS = [
  "star",
  "heart",
  "sparkle",
  "dot",
  "diamond",
  "triangle",
  "arrowRight",
  "arrowLeft",
  "exclamation",
  "question",
  "check",
  "cross",
  "flag",
  "bookmark",
  "pin",
  "key",
  "lightbulb",
  "eye",
] as const;
export type HighlightSymbol = (typeof HIGHLIGHT_SYMBOLS)[number];

export const HIGHLIGHT_SYMBOL_PLACEMENTS = ["start", "end", "both", "marginLeft", "marginRight"] as const;
export type HighlightSymbolPlacement = (typeof HIGHLIGHT_SYMBOL_PLACEMENTS)[number];

export const HIGHLIGHT_PATTERN_SHAPES = ["scallop", "zigzag", "wave", "flame"] as const;
export type HighlightPatternShape = (typeof HIGHLIGHT_PATTERN_SHAPES)[number];

export const HIGHLIGHT_PATTERN_POSITIONS = ["under", "around"] as const;
export type HighlightPatternPosition = (typeof HIGHLIGHT_PATTERN_POSITIONS)[number];

/** Symbol size relative to the line height. */
export const HIGHLIGHT_SYMBOL_SCALE_MIN = 0.5;
export const HIGHLIGHT_SYMBOL_SCALE_MAX = 1.5;

/** Number keys that apply a favourite style while text is selected. */
export const HIGHLIGHT_SHORTCUT_MIN = 1;
export const HIGHLIGHT_SHORTCUT_MAX = 9;
/** How many recently used styles the reader offers. */
export const HIGHLIGHT_RECENT_STYLES_LIMIT = 6;

export const HIGHLIGHT_OPACITY_MIN = 0.05;
export const HIGHLIGHT_OPACITY_MAX = 1;
export const HIGHLIGHT_THICKNESS_MIN = 1;
export const HIGHLIGHT_THICKNESS_MAX = 6;

export interface HighlightFillLayer {
  type: "fill";
  color: string;
  opacity: number;
}

export interface HighlightUnderlineLayer {
  type: "underline";
  color: string;
  thickness: number;
  line: HighlightUnderlineLine;
}

export interface HighlightStrikeLayer {
  type: "strike";
  color: string;
  thickness: number;
}

export interface HighlightBoxLayer {
  type: "box";
  color: string;
  thickness: number;
  line: HighlightBoxLine;
  corners: HighlightBoxCorners;
}

export interface HighlightMarginBarLayer {
  type: "marginBar";
  color: string;
  thickness: number;
  side: HighlightMarginSide;
}

export interface HighlightSymbolLayer {
  type: "symbol";
  symbol: HighlightSymbol;
  color: string;
  scale: number;
  placement: HighlightSymbolPlacement;
}

export interface HighlightPatternLayer {
  type: "pattern";
  shape: HighlightPatternShape;
  color: string;
  thickness: number;
  position: HighlightPatternPosition;
}

/**
 * Colours the words themselves. Readers apply it to the text (the web reader uses the CSS Custom
 * Highlight API), never by changing the book; the SVG composer skips it.
 */
export interface HighlightTextLayer {
  type: "text";
  color: string;
  /** A subtle faux bold. True bold or italic would change the page's layout and move positions. */
  emphasis: boolean;
}

export type HighlightLayer =
  | HighlightFillLayer
  | HighlightUnderlineLayer
  | HighlightStrikeLayer
  | HighlightBoxLayer
  | HighlightMarginBarLayer
  | HighlightSymbolLayer
  | HighlightPatternLayer
  | HighlightTextLayer;

export interface HighlightStyleDefinition {
  schemaVersion: HighlightStyleSchemaVersion;
  layers: HighlightLayer[];
}

/** The five drawers devices and the classic renderer understand. Mirrors the server's ANNOTATION_STYLES. */
export type HighlightFallbackStyle = "highlight" | "underline" | "strikethrough" | "squiggly" | "invert";

export interface HighlightStyleFallback {
  color: string;
  style: HighlightFallbackStyle;
}

export interface HighlightPalette {
  id: number;
  clientId: string;
  name: string;
  sortPosition: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface HighlightStyle {
  id: number;
  clientId: string;
  paletteId: number;
  name: string;
  definition: HighlightStyleDefinition;
  fallbackColor: string;
  fallbackStyle: HighlightFallbackStyle;
  isFavorite: boolean;
  /** 1 to 9 when the style has a number-key shortcut. */
  shortcut: number | null;
  sortPosition: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type HighlightStyleValidation = { ok: true; definition: HighlightStyleDefinition } | { ok: false; errors: string[] };

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function roundTo(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function readColor(layer: Record<string, unknown>, at: string, errors: string[]): string {
  const color = layer.color;
  if (typeof color !== "string" || !HEX_COLOR.test(color)) {
    errors.push(`${at}.color must be a 6-digit hex colour such as #E5B563`);
    return "#000000";
  }
  return color.toUpperCase();
}

function readNumber(layer: Record<string, unknown>, key: string, min: number, max: number, at: string, errors: string[], places = 2): number {
  const value = layer[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    errors.push(`${at}.${key} must be a number from ${min} to ${max}`);
    return min;
  }
  return roundTo(value, places);
}

function readChoice<T extends string>(layer: Record<string, unknown>, key: string, choices: readonly T[], at: string, errors: string[]): T {
  const value = layer[key];
  if (typeof value !== "string" || !(choices as readonly string[]).includes(value)) {
    errors.push(`${at}.${key} must be one of: ${choices.join(", ")}`);
    return choices[0];
  }
  return value as T;
}

function readBoolean(layer: Record<string, unknown>, key: string, at: string, errors: string[]): boolean {
  const value = layer[key];
  if (value === undefined) return false;
  if (typeof value !== "boolean") {
    errors.push(`${at}.${key} must be true or false`);
    return false;
  }
  return value;
}

function readLayer(raw: unknown, index: number, errors: string[]): HighlightLayer | null {
  const at = `layers[${index}]`;
  if (!isRecord(raw)) {
    errors.push(`${at} must be an object`);
    return null;
  }
  switch (raw.type) {
    case "fill":
      return {
        type: "fill",
        color: readColor(raw, at, errors),
        opacity: readNumber(raw, "opacity", HIGHLIGHT_OPACITY_MIN, HIGHLIGHT_OPACITY_MAX, at, errors),
      };
    case "underline":
      return {
        type: "underline",
        color: readColor(raw, at, errors),
        thickness: readNumber(raw, "thickness", HIGHLIGHT_THICKNESS_MIN, HIGHLIGHT_THICKNESS_MAX, at, errors, 1),
        line: readChoice(raw, "line", HIGHLIGHT_UNDERLINE_LINES, at, errors),
      };
    case "strike":
      return {
        type: "strike",
        color: readColor(raw, at, errors),
        thickness: readNumber(raw, "thickness", HIGHLIGHT_THICKNESS_MIN, HIGHLIGHT_THICKNESS_MAX, at, errors, 1),
      };
    case "box":
      return {
        type: "box",
        color: readColor(raw, at, errors),
        thickness: readNumber(raw, "thickness", HIGHLIGHT_THICKNESS_MIN, HIGHLIGHT_THICKNESS_MAX, at, errors, 1),
        line: readChoice(raw, "line", HIGHLIGHT_BOX_LINES, at, errors),
        corners: readChoice(raw, "corners", HIGHLIGHT_BOX_CORNERS, at, errors),
      };
    case "marginBar":
      return {
        type: "marginBar",
        color: readColor(raw, at, errors),
        thickness: readNumber(raw, "thickness", HIGHLIGHT_THICKNESS_MIN, HIGHLIGHT_THICKNESS_MAX, at, errors, 1),
        side: readChoice(raw, "side", HIGHLIGHT_MARGIN_SIDES, at, errors),
      };
    case "symbol":
      return {
        type: "symbol",
        symbol: readChoice(raw, "symbol", HIGHLIGHT_SYMBOLS, at, errors),
        color: readColor(raw, at, errors),
        scale: readNumber(raw, "scale", HIGHLIGHT_SYMBOL_SCALE_MIN, HIGHLIGHT_SYMBOL_SCALE_MAX, at, errors),
        placement: readChoice(raw, "placement", HIGHLIGHT_SYMBOL_PLACEMENTS, at, errors),
      };
    case "pattern":
      return {
        type: "pattern",
        shape: readChoice(raw, "shape", HIGHLIGHT_PATTERN_SHAPES, at, errors),
        color: readColor(raw, at, errors),
        thickness: readNumber(raw, "thickness", HIGHLIGHT_THICKNESS_MIN, HIGHLIGHT_THICKNESS_MAX, at, errors, 1),
        position: readChoice(raw, "position", HIGHLIGHT_PATTERN_POSITIONS, at, errors),
      };
    case "text":
      return { type: "text", color: readColor(raw, at, errors), emphasis: readBoolean(raw, "emphasis", at, errors) };
    default:
      errors.push(`${at}.type must be one of: ${HIGHLIGHT_LAYER_TYPES.join(", ")}`);
      return null;
  }
}

/**
 * Strict check for a definition someone wants to store. Returns a normalised copy (upper-case hex,
 * rounded numbers, unknown keys dropped) or every problem found.
 */
export function validateHighlightStyleDefinition(value: unknown): HighlightStyleValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ["definition must be an object"] };
  if (!(HIGHLIGHT_STYLE_SCHEMA_VERSIONS as readonly unknown[]).includes(value.schemaVersion)) {
    errors.push(`schemaVersion must be one of: ${HIGHLIGHT_STYLE_SCHEMA_VERSIONS.join(", ")}`);
  }
  if (!Array.isArray(value.layers) || value.layers.length === 0) {
    errors.push("layers must be a non-empty list");
    return { ok: false, errors };
  }
  if (value.layers.length > HIGHLIGHT_STYLE_MAX_LAYERS) errors.push(`a style can have at most ${HIGHLIGHT_STYLE_MAX_LAYERS} layers`);

  const layers = value.layers.slice(0, HIGHLIGHT_STYLE_MAX_LAYERS).map((layer, index) => readLayer(layer, index, errors));
  if (layers.filter((layer) => layer?.type === "text").length > 1) errors.push("a style can have only one text colour layer");
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, definition: { schemaVersion: HIGHLIGHT_STYLE_SCHEMA_VERSION, layers: layers as HighlightLayer[] } };
}

/**
 * Lenient read for drawing stored data: keeps every layer it understands and skips the rest, so a
 * definition written by a newer version still draws what it can instead of disappearing.
 */
export function readDrawableHighlightLayers(value: unknown): HighlightLayer[] {
  if (!isRecord(value) || !Array.isArray(value.layers)) return [];
  const drawable: HighlightLayer[] = [];
  value.layers.slice(0, HIGHLIGHT_STYLE_MAX_LAYERS).forEach((raw, index) => {
    const errors: string[] = [];
    const layer = readLayer(raw, index, errors);
    if (layer && errors.length === 0) drawable.push(layer);
  });
  return drawable;
}

/** The text layer of a style, if any: readers colour the words with it. */
export function highlightTextEffect(layers: readonly HighlightLayer[]): HighlightTextLayer | null {
  return layers.find((layer): layer is HighlightTextLayer => layer.type === "text") ?? null;
}

/**
 * The plain colour and drawer a device shows for a style: the first fill wins, otherwise the most
 * visible line. Wavy underlines become KOReader's squiggly drawer.
 */
export function deriveHighlightStyleFallback(definition: HighlightStyleDefinition): HighlightStyleFallback {
  const fill = definition.layers.find((layer): layer is HighlightFillLayer => layer.type === "fill");
  if (fill) return { color: fill.color, style: "highlight" };
  const underline = definition.layers.find((layer): layer is HighlightUnderlineLayer => layer.type === "underline");
  if (underline) return { color: underline.color, style: underline.line === "wavy" ? "squiggly" : "underline" };
  const strike = definition.layers.find((layer): layer is HighlightStrikeLayer => layer.type === "strike");
  if (strike) return { color: strike.color, style: "strikethrough" };
  const pattern = definition.layers.find((layer): layer is HighlightPatternLayer => layer.type === "pattern" && layer.position === "under");
  if (pattern) return { color: pattern.color, style: pattern.shape === "wave" ? "squiggly" : "underline" };
  // Devices cannot colour words, so coloured text shows as an underline in that colour.
  const text = definition.layers.find((layer): layer is HighlightTextLayer => layer.type === "text");
  if (text) return { color: text.color, style: "underline" };
  const first = definition.layers[0];
  return { color: first ? first.color : "#FACC15", style: "highlight" };
}
