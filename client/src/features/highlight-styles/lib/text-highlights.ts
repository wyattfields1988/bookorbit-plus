import type { HighlightTextLayer } from '@bookorbit/types'

const STYLE_ELEMENT_ID = 'styled-text-highlights'

interface HighlightRegistry {
  get(name: string): { add(range: Range): void; delete(range: Range): boolean } | undefined
  set(name: string, highlight: unknown): void
}

interface HighlightWindow {
  CSS: { highlights: HighlightRegistry }
  Highlight: new () => { add(range: Range): void; delete(range: Range): boolean }
}

function highlightWindow(doc: Document): HighlightWindow | null {
  const win = doc.defaultView as unknown as Partial<HighlightWindow> | null
  return win?.CSS?.highlights && win.Highlight ? (win as HighlightWindow) : null
}

/** The colour is a validated #RRGGBB value, so the name is always a safe CSS identifier. */
export function textHighlightName(layer: HighlightTextLayer): string {
  return `styled-text-${layer.color.slice(1).toLowerCase()}${layer.emphasis ? '-bold' : ''}`
}

export function textHighlightRule(layer: HighlightTextLayer): string {
  const shadow = layer.emphasis ? ` text-shadow: 0.35px 0 0 ${layer.color}, -0.35px 0 0 ${layer.color};` : ''
  return `::highlight(${textHighlightName(layer)}) { color: ${layer.color};${shadow} }`
}

function ensureRule(doc: Document, layer: HighlightTextLayer) {
  let element = doc.getElementById(STYLE_ELEMENT_ID)
  if (!element) {
    element = doc.createElement('style')
    element.id = STYLE_ELEMENT_ID
    ;(doc.head ?? doc.documentElement).append(element)
  }
  const rule = textHighlightRule(layer)
  if (!element.textContent?.includes(rule)) element.textContent = `${element.textContent ?? ''}${rule}\n`
}

/**
 * Colours the words of styled highlights with the CSS Custom Highlight API: the book's page is never
 * changed, so positions and selection stay exactly as they were. Browsers without the API simply
 * show the style's other layers.
 */
export function createTextHighlightPainter() {
  const painted = new Map<string, { doc: Document; name: string; range: Range }>()

  function clear(key: string) {
    const entry = painted.get(key)
    if (!entry) return
    painted.delete(key)
    highlightWindow(entry.doc)?.CSS.highlights.get(entry.name)?.delete(entry.range)
  }

  function paint(key: string, doc: Document | null | undefined, range: Range | null | undefined, layer: HighlightTextLayer | null) {
    clear(key)
    if (!layer || !doc || !range) return
    const win = highlightWindow(doc)
    if (!win) return
    const name = textHighlightName(layer)
    ensureRule(doc, layer)
    let highlight = win.CSS.highlights.get(name)
    if (!highlight) {
      highlight = new win.Highlight()
      win.CSS.highlights.set(name, highlight)
    }
    highlight.add(range)
    painted.set(key, { doc, name, range })
  }

  return { paint, clear }
}
