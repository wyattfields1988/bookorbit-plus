import type { HighlightSymbol } from "./highlight-style";

/**
 * The app's own highlight symbols, drawn on a 24 x 24 grid. Each symbol is one or more parts that
 * are either filled or stroked (2 units wide) in the layer's colour.
 */
export interface HighlightSymbolPart {
  d: string;
  mode: "fill" | "stroke";
}

export const HIGHLIGHT_SYMBOL_GRID = 24;

function starPath(points: number, outer: number, inner: number, cx = 12, cy = 12.5): string {
  const corners: string[] = [];
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (Math.PI / points) * index - Math.PI / 2;
    corners.push(`${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${corners.join(" L")} Z`;
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 ${-r * 2} 0 Z`;

export const HIGHLIGHT_SYMBOL_PATHS: Record<HighlightSymbol, readonly HighlightSymbolPart[]> = {
  star: [{ d: starPath(5, 10.5, 4.4), mode: "fill" }],
  heart: [
    {
      d: "M12 21 C12 21 3 14.6 3 8.6 C3 5.5 5.4 3 8.3 3 C10 3 11.3 3.9 12 5.2 C12.7 3.9 14 3 15.7 3 C18.6 3 21 5.5 21 8.6 C21 14.6 12 21 12 21 Z",
      mode: "fill",
    },
  ],
  sparkle: [{ d: "M12 2 Q13.6 10.4 22 12 Q13.6 13.6 12 22 Q10.4 13.6 2 12 Q10.4 10.4 12 2 Z", mode: "fill" }],
  dot: [{ d: circle(12, 12, 5.5), mode: "fill" }],
  diamond: [{ d: "M12 2 L20 12 L12 22 L4 12 Z", mode: "fill" }],
  triangle: [{ d: "M12 3 L22 20.5 L2 20.5 Z", mode: "fill" }],
  arrowRight: [{ d: "M3 9.5 H13 V4.5 L21 12 L13 19.5 V14.5 H3 Z", mode: "fill" }],
  arrowLeft: [{ d: "M21 9.5 H11 V4.5 L3 12 L11 19.5 V14.5 H21 Z", mode: "fill" }],
  exclamation: [
    { d: "M9.8 2.5 H14.2 L13.3 15 H10.7 Z", mode: "fill" },
    { d: circle(12, 19.3, 2.2), mode: "fill" },
  ],
  question: [
    { d: "M8 8.6 C8 6 9.8 4 12.2 4 C14.6 4 16.4 5.7 16.4 7.9 C16.4 10.9 12.4 11.3 12.4 14.6", mode: "stroke" },
    { d: circle(12.4, 19.3, 2), mode: "fill" },
  ],
  check: [{ d: "M4 12.5 L9.5 18 L20 6.5", mode: "stroke" }],
  cross: [{ d: "M6 6 L18 18 M18 6 L6 18", mode: "stroke" }],
  flag: [
    { d: "M5 2.5 H7.2 V21.5 H5 Z", mode: "fill" },
    { d: "M7.2 3.5 H19 L15.8 8.5 L19 13.5 H7.2 Z", mode: "fill" },
  ],
  bookmark: [{ d: "M6 2.5 H18 V21.5 L12 16.8 L6 21.5 Z", mode: "fill" }],
  pin: [
    {
      d: "M12 2 C8.1 2 5 5.1 5 9 C5 14.2 12 22 12 22 C12 22 19 14.2 19 9 C19 5.1 15.9 2 12 2 Z M12 6.3 A2.7 2.7 0 1 0 12 11.7 A2.7 2.7 0 1 0 12 6.3 Z",
      mode: "fill",
    },
  ],
  key: [{ d: `${circle(8, 15.5, 4.2)} M11 12.5 L20 3.5 M17 6.5 L19.5 9 M14.5 9 L16.5 11`, mode: "stroke" }],
  lightbulb: [
    {
      d: "M12 3 C8.7 3 6 5.6 6 8.9 C6 11 7 12.6 8.4 13.7 C9.1 14.3 9.5 15 9.5 16 H14.5 C14.5 15 14.9 14.3 15.6 13.7 C17 12.6 18 11 18 8.9 C18 5.6 15.3 3 12 3 Z",
      mode: "stroke",
    },
    { d: "M9.5 18.8 H14.5 M10.5 21.5 H13.5", mode: "stroke" },
  ],
  eye: [
    { d: "M2 12 C2 12 5.6 5.5 12 5.5 C18.4 5.5 22 12 22 12 C22 12 18.4 18.5 12 18.5 C5.6 18.5 2 12 2 12 Z", mode: "stroke" },
    { d: circle(12, 12, 3), mode: "fill" },
  ],
};
