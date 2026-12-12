import type {
  HighlightBoxLayer,
  HighlightFillLayer,
  HighlightLayer,
  HighlightMarginBarLayer,
  HighlightPatternLayer,
  HighlightPatternShape,
  HighlightStrikeLayer,
  HighlightSymbolLayer,
  HighlightUnderlineLayer,
} from "./highlight-style";
import { HIGHLIGHT_SYMBOL_GRID, HIGHLIGHT_SYMBOL_PATHS } from "./highlight-symbols";

/**
 * Turns highlight layers plus the line boxes of a selection into SVG shape descriptions. Renderers
 * (the web reader's foliate overlay, the future mobile app) only have to create the elements; the
 * geometry lives here once, so a style draws identically everywhere.
 */

/** One line box of the selection, in overlay coordinates (as DOMRect gives them). */
export interface HighlightLineRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface HighlightSvgNode {
  tag: "g" | "rect" | "path";
  attrs: Record<string, string | number>;
  children?: HighlightSvgNode[];
}

/** Space between the text and a margin bar, in px. */
export const HIGHLIGHT_MARGIN_GAP = 6;

function n(value: number): number {
  return Math.round(value * 100) / 100;
}

function visible(rects: readonly HighlightLineRect[]): HighlightLineRect[] {
  return rects.filter((rect) => rect.width > 0 && rect.height > 0);
}

function fillNode(layer: HighlightFillLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  return {
    tag: "g",
    attrs: { fill: layer.color, "fill-opacity": layer.opacity, style: "mix-blend-mode: multiply" },
    children: rects.map((rect) => ({ tag: "rect", attrs: { x: n(rect.left), y: n(rect.top), width: n(rect.width), height: n(rect.height) } })),
  };
}

function wavyPath(left: number, y: number, width: number, thickness: number): string {
  const amplitude = Math.max(1.5, thickness * 1.25);
  const step = Math.max(3, thickness * 2.5);
  const segments = Math.max(1, Math.round(width / step));
  const run = width / segments;
  let d = `M${n(left)} ${n(y)}`;
  for (let index = 0; index < segments; index += 1) d += ` l${n(run)} ${n(index % 2 ? amplitude : -amplitude)}`;
  return d;
}

function underlineNode(layer: HighlightUnderlineLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const t = layer.thickness;
  const children: HighlightSvgNode[] = [];
  for (const rect of rects) {
    const baseline = rect.top + rect.height - t / 2;
    if (layer.line === "wavy") {
      children.push({
        tag: "path",
        attrs: { d: wavyPath(rect.left, baseline - t, rect.width, t), fill: "none", stroke: layer.color, "stroke-width": t },
      });
    } else if (layer.line === "double") {
      for (const y of [baseline, baseline - t - Math.max(1.5, t)]) {
        children.push({ tag: "rect", attrs: { x: n(rect.left), y: n(y - t / 2), width: n(rect.width), height: t, fill: layer.color } });
      }
    } else if (layer.line === "dotted" || layer.line === "dashed") {
      const dash = layer.line === "dotted" ? `0 ${n(t * 2.2)}` : `${n(t * 3)} ${n(t * 2)}`;
      children.push({
        tag: "path",
        attrs: {
          d: `M${n(rect.left)} ${n(baseline)} h${n(rect.width)}`,
          fill: "none",
          stroke: layer.color,
          "stroke-width": t,
          "stroke-dasharray": dash,
          "stroke-linecap": layer.line === "dotted" ? "round" : "butt",
        },
      });
    } else {
      children.push({ tag: "rect", attrs: { x: n(rect.left), y: n(baseline - t / 2), width: n(rect.width), height: t, fill: layer.color } });
    }
  }
  return { tag: "g", attrs: {}, children };
}

function strikeNode(layer: HighlightStrikeLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const t = layer.thickness;
  return {
    tag: "g",
    attrs: { fill: layer.color },
    children: rects.map((rect) => ({
      tag: "rect",
      attrs: { x: n(rect.left), y: n(rect.top + rect.height / 2 - t / 2), width: n(rect.width), height: t },
    })),
  };
}

function boxNode(layer: HighlightBoxLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const t = layer.thickness;
  const radius = layer.corners === "rounded" ? Math.min(6, 2 + t) : 0;
  const stroke: Record<string, string | number> = { fill: "none", stroke: layer.color, "stroke-width": t };
  if (layer.line === "dashed") stroke["stroke-dasharray"] = `${n(t * 3)} ${n(t * 2)}`;
  const children: HighlightSvgNode[] = [];
  for (const rect of rects) {
    // Drawn just outside the text so the stroke never covers glyphs.
    const outset = t / 2 + 1;
    children.push({
      tag: "rect",
      attrs: {
        x: n(rect.left - outset),
        y: n(rect.top - outset),
        width: n(rect.width + outset * 2),
        height: n(rect.height + outset * 2),
        rx: radius,
      },
    });
    if (layer.line === "double") {
      const inner = outset + t + 1.5;
      children.push({
        tag: "rect",
        attrs: { x: n(rect.left - inner), y: n(rect.top - inner), width: n(rect.width + inner * 2), height: n(rect.height + inner * 2), rx: radius },
      });
    }
  }
  return { tag: "g", attrs: stroke, children };
}

function marginBarNode(layer: HighlightMarginBarLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const top = Math.min(...rects.map((rect) => rect.top));
  const bottom = Math.max(...rects.map((rect) => rect.top + rect.height));
  const x =
    layer.side === "left"
      ? Math.min(...rects.map((rect) => rect.left)) - HIGHLIGHT_MARGIN_GAP - layer.thickness
      : Math.max(...rects.map((rect) => rect.left + rect.width)) + HIGHLIGHT_MARGIN_GAP;
  return {
    tag: "rect",
    attrs: { x: n(x), y: n(top), width: layer.thickness, height: n(bottom - top), fill: layer.color, rx: n(layer.thickness / 2) },
  };
}

/** Space between the text and a symbol placed before or after it, in px. */
export const HIGHLIGHT_SYMBOL_GAP = 1.5;

function symbolAt(layer: HighlightSymbolLayer, x: number, y: number, size: number): HighlightSvgNode {
  const children: HighlightSvgNode[] = HIGHLIGHT_SYMBOL_PATHS[layer.symbol].map((part) => ({
    tag: "path",
    attrs:
      part.mode === "fill"
        ? { d: part.d, fill: layer.color }
        : { d: part.d, fill: "none", stroke: layer.color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" },
  }));
  return { tag: "g", attrs: { transform: `translate(${n(x)} ${n(y)}) scale(${n(size / HIGHLIGHT_SYMBOL_GRID)})` }, children };
}

function symbolNode(layer: HighlightSymbolLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const first = rects[0]!;
  const last = rects[rects.length - 1]!;
  const sizeFor = (rect: HighlightLineRect) => rect.height * layer.scale;
  const middle = (rect: HighlightLineRect, size: number) => rect.top + (rect.height - size) / 2;
  const children: HighlightSvgNode[] = [];
  if (layer.placement === "start" || layer.placement === "both") {
    const size = sizeFor(first);
    children.push(symbolAt(layer, first.left - size - HIGHLIGHT_SYMBOL_GAP, middle(first, size), size));
  }
  if (layer.placement === "end" || layer.placement === "both") {
    const size = sizeFor(last);
    children.push(symbolAt(layer, last.left + last.width + HIGHLIGHT_SYMBOL_GAP, middle(last, size), size));
  }
  if (layer.placement === "marginLeft" || layer.placement === "marginRight") {
    const size = sizeFor(first);
    const x =
      layer.placement === "marginLeft"
        ? Math.min(...rects.map((rect) => rect.left)) - HIGHLIGHT_MARGIN_GAP - size
        : Math.max(...rects.map((rect) => rect.left + rect.width)) + HIGHLIGHT_MARGIN_GAP;
    children.push(symbolAt(layer, x, middle(first, size), size));
  }
  return { tag: "g", attrs: {}, children };
}

interface Point {
  x: number;
  y: number;
}

/**
 * One repeat of a pattern, as path commands in local units: u runs along the edge (0 to period),
 * v points away from it (0 to amplitude).
 */
function patternRepeat(shape: HighlightPatternShape, period: number, amplitude: number): Array<[string, ...Point[]]> {
  const p = period;
  const a = amplitude;
  switch (shape) {
    case "zigzag":
      return [
        ["L", { x: p / 2, y: a }],
        ["L", { x: p, y: 0 }],
      ];
    case "wave":
      return [
        ["Q", { x: p / 4, y: a }, { x: p / 2, y: 0 }],
        ["Q", { x: (p * 3) / 4, y: -a }, { x: p, y: 0 }],
      ];
    case "scallop":
      return [["Q", { x: p / 2, y: a * 2 }, { x: p, y: 0 }]];
    case "flame":
      return [
        ["C", { x: p * 0.15, y: a * 0.7 }, { x: p * 0.2, y: a * 1.3 }, { x: p * 0.62, y: a * 1.8 }],
        ["C", { x: p * 0.5, y: a * 1 }, { x: p * 0.85, y: a * 0.5 }, { x: p, y: 0 }],
      ];
  }
}

/** Path commands repeating a pattern from a to b, with its bumps on the side the normal points to. */
function patternAlong(shape: HighlightPatternShape, from: Point, to: Point, normal: Point, amplitude: number, period: number): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return "";
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const count = Math.max(1, Math.round(length / period));
  const step = length / count;
  const place = (start: number, point: Point) =>
    `${n(from.x + along.x * (start + point.x) + normal.x * point.y)} ${n(from.y + along.y * (start + point.x) + normal.y * point.y)}`;
  let d = "";
  for (let index = 0; index < count; index += 1) {
    for (const [command, ...points] of patternRepeat(shape, step, amplitude))
      d += ` ${command}${points.map((point) => place(index * step, point)).join(" ")}`;
  }
  return d;
}

function patternNode(layer: HighlightPatternLayer, rects: HighlightLineRect[]): HighlightSvgNode {
  const t = layer.thickness;
  const amplitude = Math.max(2, t * 1.5);
  const period = Math.max(6, amplitude * 2.6);
  const children: HighlightSvgNode[] = [];
  for (const rect of rects) {
    let d: string;
    if (layer.position === "under") {
      const y = rect.top + rect.height + t / 2;
      d =
        `M${n(rect.left)} ${n(y)}` +
        patternAlong(layer.shape, { x: rect.left, y }, { x: rect.left + rect.width, y }, { x: 0, y: 1 }, amplitude, period);
    } else {
      // Clockwise around the line box, bumps pointing outwards, so the text stays clear.
      const outset = t / 2 + 1;
      const corners: Point[] = [
        { x: rect.left - outset, y: rect.top - outset },
        { x: rect.left + rect.width + outset, y: rect.top - outset },
        { x: rect.left + rect.width + outset, y: rect.top + rect.height + outset },
        { x: rect.left - outset, y: rect.top + rect.height + outset },
      ];
      d = `M${n(corners[0]!.x)} ${n(corners[0]!.y)}`;
      corners.forEach((from, index) => {
        const to = corners[(index + 1) % corners.length]!;
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
        const normal = { x: (to.y - from.y) / length, y: -(to.x - from.x) / length };
        d += patternAlong(layer.shape, from, to, normal, amplitude * 0.8, period);
      });
      d += " Z";
    }
    children.push({ tag: "path", attrs: { d: d.trim() } });
  }
  return {
    tag: "g",
    attrs: { fill: "none", stroke: layer.color, "stroke-width": t, "stroke-linejoin": "round", "stroke-linecap": "round" },
    children,
  };
}

function layerNode(layer: HighlightLayer, rects: HighlightLineRect[]): HighlightSvgNode | null {
  switch (layer.type) {
    case "fill":
      return fillNode(layer, rects);
    case "underline":
      return underlineNode(layer, rects);
    case "strike":
      return strikeNode(layer, rects);
    case "box":
      return boxNode(layer, rects);
    case "marginBar":
      return marginBarNode(layer, rects);
    case "symbol":
      return symbolNode(layer, rects);
    case "pattern":
      return patternNode(layer, rects);
    case "text":
      // Text colour is applied to the words by the reader, not drawn as a shape.
      return null;
  }
}

/** All layers of a style over one selection, bottom layer first. Returns null when there is nothing to draw. */
export function composeHighlightSvg(layers: readonly HighlightLayer[], rects: readonly HighlightLineRect[]): HighlightSvgNode | null {
  const lines = visible(rects);
  if (lines.length === 0 || layers.length === 0) return null;
  const children = layers.map((layer) => layerNode(layer, lines)).filter((node): node is HighlightSvgNode => node !== null);
  if (children.length === 0) return null;
  return { tag: "g", attrs: { "data-highlight-style": "1" }, children };
}
