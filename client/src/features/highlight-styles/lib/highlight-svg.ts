import { composeHighlightSvg, type HighlightLayer, type HighlightLineRect, type HighlightSvgNode } from '@bookorbit/types'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Builds real SVG elements from the shared composer's shape descriptions. */
export function buildSvgElement(node: HighlightSvgNode, doc: Document = document): SVGElement {
  const element = doc.createElementNS(SVG_NS, node.tag) as SVGElement
  for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, String(value))
  for (const child of node.children ?? []) element.append(buildSvgElement(child, doc))
  return element
}

/** A foliate draw function for a styled highlight: same signature as the classic per-style drawers. */
export function styledDrawFunction(layers: readonly HighlightLayer[]) {
  return (rects: DOMRectList | readonly HighlightLineRect[]): SVGElement => {
    const node = composeHighlightSvg(layers, Array.from(rects as ArrayLike<HighlightLineRect>))
    return node ? buildSvgElement(node) : (document.createElementNS(SVG_NS, 'g') as SVGElement)
  }
}

/** Sample line boxes for previews: a word-sized run on one line and a longer run on the next. */
export const PREVIEW_RECTS: readonly HighlightLineRect[] = [
  { left: 8, top: 6, width: 132, height: 16 },
  { left: 8, top: 28, width: 84, height: 16 },
]
