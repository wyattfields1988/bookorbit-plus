import { afterEach, describe, expect, it } from 'vitest'

import { createTextHighlightPainter, textHighlightName, textHighlightRule } from '../lib/text-highlights'

class FakeHighlight {
  ranges = new Set<Range>()
  add(range: Range) {
    this.ranges.add(range)
  }
  delete(range: Range) {
    return this.ranges.delete(range)
  }
}

const registry = new Map<string, FakeHighlight>()
const win = window as unknown as { CSS: { highlights?: unknown }; Highlight?: unknown }

function installHighlightApi() {
  win.CSS = { ...win.CSS, highlights: registry }
  win.Highlight = FakeHighlight
}

function rangeOver(text: string): Range {
  const paragraph = document.createElement('p')
  paragraph.textContent = text
  document.body.append(paragraph)
  const range = document.createRange()
  range.selectNodeContents(paragraph)
  return range
}

afterEach(() => {
  registry.clear()
  delete win.Highlight
  document.body.innerHTML = ''
  document.getElementById('styled-text-highlights')?.remove()
})

describe('text highlight painter', () => {
  const layer = { type: 'text' as const, color: '#B45309', emphasis: true }

  it('names and styles a highlight only from the validated colour', () => {
    expect(textHighlightName(layer)).toBe('styled-text-b45309-bold')
    expect(textHighlightRule(layer)).toBe(
      '::highlight(styled-text-b45309-bold) { color: #B45309; text-shadow: 0.35px 0 0 #B45309, -0.35px 0 0 #B45309; }',
    )
  })

  it('colours the words through the Custom Highlight API without touching the page', () => {
    installHighlightApi()
    const range = rangeOver('Someone had stood here before.')
    const before = document.body.innerHTML
    const painter = createTextHighlightPainter()

    painter.paint('cfi-1', document, range, layer)

    expect(registry.get('styled-text-b45309-bold')?.ranges.has(range)).toBe(true)
    expect(document.getElementById('styled-text-highlights')?.textContent).toContain('::highlight(styled-text-b45309-bold)')
    expect(document.body.innerHTML).toBe(before)
  })

  it('clears the old range when a highlight is redrawn or removed', () => {
    installHighlightApi()
    const painter = createTextHighlightPainter()
    const first = rangeOver('first')
    const second = rangeOver('second')

    painter.paint('cfi-1', document, first, layer)
    painter.paint('cfi-1', document, second, layer)
    expect([...registry.get('styled-text-b45309-bold')!.ranges]).toEqual([second])

    painter.clear('cfi-1')
    expect(registry.get('styled-text-b45309-bold')!.ranges.size).toBe(0)
  })

  it('does nothing in a browser without the API', () => {
    const painter = createTextHighlightPainter()

    expect(() => painter.paint('cfi-1', document, rangeOver('text'), layer)).not.toThrow()
    expect(document.getElementById('styled-text-highlights')).toBeNull()
  })
})
