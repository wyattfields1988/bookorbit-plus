import { describe, expect, it } from 'vitest'
import {
  HIGHLIGHT_MARGIN_GAP,
  HIGHLIGHT_PATTERN_SHAPES,
  HIGHLIGHT_SYMBOLS,
  HIGHLIGHT_SYMBOL_PATHS,
  highlightTextEffect,
  composeHighlightSvg,
  deriveHighlightStyleFallback,
  readDrawableHighlightLayers,
  validateHighlightStyleDefinition,
  type HighlightLayer,
  type HighlightSvgNode,
} from '@bookorbit/types'

const PLOT_CLUE = {
  schemaVersion: 1,
  layers: [
    { type: 'fill', color: '#f4a340', opacity: 0.3 },
    { type: 'underline', color: '#A76539', thickness: 2, line: 'wavy' },
  ],
}

const TWO_LINES = [
  { left: 10, top: 20, width: 200, height: 18 },
  { left: 10, top: 40, width: 120, height: 18 },
]

function shapes(node: HighlightSvgNode | null): HighlightSvgNode[] {
  if (!node) return []
  return node.children?.flatMap((child) => (child.children ? [child, ...shapes(child)] : [child])) ?? []
}

describe('validateHighlightStyleDefinition', () => {
  it('accepts a layered style and normalises it', () => {
    const result = validateHighlightStyleDefinition({ ...PLOT_CLUE, extra: 'dropped' })

    expect(result).toEqual({
      ok: true,
      definition: {
        schemaVersion: 2,
        layers: [
          { type: 'fill', color: '#F4A340', opacity: 0.3 },
          { type: 'underline', color: '#A76539', thickness: 2, line: 'wavy' },
        ],
      },
    })
  })

  it.each([
    ['not an object', 'fill'],
    ['no layers', { schemaVersion: 1, layers: [] }],
    ['wrong schema version', { schemaVersion: 3, layers: [{ type: 'fill', color: '#FFFFFF', opacity: 0.3 }] }],
    ['unknown layer type', { schemaVersion: 1, layers: [{ type: 'sparkles', color: '#FFFFFF' }] }],
    ['a colour that is not hex', { schemaVersion: 1, layers: [{ type: 'fill', color: 'red', opacity: 0.3 }] }],
    ['opacity out of range', { schemaVersion: 1, layers: [{ type: 'fill', color: '#FFFFFF', opacity: 2 }] }],
    ['thickness out of range', { schemaVersion: 1, layers: [{ type: 'strike', color: '#FFFFFF', thickness: 40 }] }],
    ['an unknown underline', { schemaVersion: 1, layers: [{ type: 'underline', color: '#FFFFFF', thickness: 2, line: 'zigzag' }] }],
    ['too many layers', { schemaVersion: 1, layers: Array.from({ length: 7 }, () => ({ type: 'fill', color: '#FFFFFF', opacity: 0.3 })) }],
  ])('rejects %s', (_label, definition) => {
    const result = validateHighlightStyleDefinition(definition)

    expect(result).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.any(String)]) })
  })
})

describe('readDrawableHighlightLayers', () => {
  it('keeps the layers it understands and skips unknown or broken ones, so a highlight still draws', () => {
    const layers = readDrawableHighlightLayers({
      schemaVersion: 2,
      layers: [
        { type: 'flames', color: '#FF0000' },
        { type: 'fill', color: '#E5B563', opacity: 0.4 },
        { type: 'box', color: 'nope' },
      ],
    })

    expect(layers).toEqual([{ type: 'fill', color: '#E5B563', opacity: 0.4 }])
  })

  it('returns nothing for data that is not a definition', () => {
    expect(readDrawableHighlightLayers(null)).toEqual([])
    expect(readDrawableHighlightLayers({ layers: 'fill' })).toEqual([])
  })
})

describe('deriveHighlightStyleFallback', () => {
  it.each([
    ['the first fill', PLOT_CLUE.layers, { color: '#f4a340', style: 'highlight' }],
    ['a wavy underline as squiggly', [{ type: 'underline', color: '#A76539', thickness: 2, line: 'wavy' }], { color: '#A76539', style: 'squiggly' }],
    ['a straight underline', [{ type: 'underline', color: '#A76539', thickness: 2, line: 'dashed' }], { color: '#A76539', style: 'underline' }],
    ['a strike', [{ type: 'strike', color: '#B7A99A', thickness: 2 }], { color: '#B7A99A', style: 'strikethrough' }],
    [
      'a box as a highlight in its colour',
      [{ type: 'box', color: '#E5B563', thickness: 2, line: 'solid', corners: 'rounded' }],
      { color: '#E5B563', style: 'highlight' },
    ],
  ] as const)('uses %s', (_label, layers, expected) => {
    expect(deriveHighlightStyleFallback({ schemaVersion: 1, layers: layers as unknown as HighlightLayer[] })).toEqual(expected)
  })
})

describe('composeHighlightSvg', () => {
  it('draws layers bottom to top, one shape per line for fills', () => {
    const node = composeHighlightSvg(PLOT_CLUE.layers as HighlightLayer[], TWO_LINES)

    expect(node?.children).toHaveLength(2)
    const fill = node!.children![0]!
    expect(fill.attrs).toMatchObject({ fill: '#f4a340', 'fill-opacity': 0.3 })
    expect(fill.children).toEqual([
      { tag: 'rect', attrs: { x: 10, y: 20, width: 200, height: 18 } },
      { tag: 'rect', attrs: { x: 10, y: 40, width: 120, height: 18 } },
    ])
    const wave = node!.children![1]!.children!
    expect(wave).toHaveLength(2)
    expect(wave[0]!.tag).toBe('path')
    expect(String(wave[0]!.attrs.d)).toMatch(/^M10 /)
  })

  it.each(['solid', 'double', 'dotted', 'dashed', 'wavy'] as const)('draws a %s underline on every line', (line) => {
    const node = composeHighlightSvg([{ type: 'underline', color: '#A76539', thickness: 2, line }], TWO_LINES)
    const perLine = line === 'double' ? 2 : 1

    expect(node!.children![0]!.children).toHaveLength(TWO_LINES.length * perLine)
  })

  it('places a strike through the middle of each line', () => {
    const node = composeHighlightSvg([{ type: 'strike', color: '#B7A99A', thickness: 2 }], [TWO_LINES[0]!])

    expect(node!.children![0]!.children![0]!.attrs).toEqual({ x: 10, y: 28, width: 200, height: 2 })
  })

  it('draws boxes just outside the text, with a second outline when double', () => {
    const single = composeHighlightSvg([{ type: 'box', color: '#E5B563', thickness: 2, line: 'solid', corners: 'square' }], [TWO_LINES[0]!])
    const double = composeHighlightSvg([{ type: 'box', color: '#E5B563', thickness: 2, line: 'double', corners: 'rounded' }], [TWO_LINES[0]!])

    expect(single!.children![0]!.children![0]!.attrs).toEqual({ x: 8, y: 18, width: 204, height: 22, rx: 0 })
    expect(double!.children![0]!.children).toHaveLength(2)
    expect(double!.children![0]!.children![0]!.attrs.rx).toBe(4)
  })

  it('draws one margin bar spanning every line, beside the text', () => {
    const left = composeHighlightSvg([{ type: 'marginBar', color: '#A76539', thickness: 3, side: 'left' }], TWO_LINES)
    const right = composeHighlightSvg([{ type: 'marginBar', color: '#A76539', thickness: 3, side: 'right' }], TWO_LINES)

    expect(left!.children![0]!.attrs).toMatchObject({ x: 10 - HIGHLIGHT_MARGIN_GAP - 3, y: 20, height: 38, width: 3 })
    expect(right!.children![0]!.attrs).toMatchObject({ x: 210 + HIGHLIGHT_MARGIN_GAP, y: 20, height: 38 })
  })

  it('draws nothing for an empty selection or no layers', () => {
    expect(composeHighlightSvg(PLOT_CLUE.layers as HighlightLayer[], [{ left: 0, top: 0, width: 0, height: 10 }])).toBeNull()
    expect(composeHighlightSvg([], TWO_LINES)).toBeNull()
  })

  it('produces only plain, serialisable shapes', () => {
    const node = composeHighlightSvg(PLOT_CLUE.layers as HighlightLayer[], TWO_LINES)

    expect(JSON.parse(JSON.stringify(node))).toEqual(node)
    expect(shapes(node).every((shape) => ['g', 'rect', 'path'].includes(shape.tag))).toBe(true)
  })
})

describe('version 2 layers', () => {
  it('accepts symbol, pattern and text layers and keeps version 1 styles valid', () => {
    const result = validateHighlightStyleDefinition({
      schemaVersion: 1,
      layers: [
        { type: 'symbol', symbol: 'star', color: '#e5b563', scale: 0.8, placement: 'both' },
        { type: 'pattern', shape: 'scallop', color: '#A76539', thickness: 2, position: 'around' },
        { type: 'text', color: '#b45309', emphasis: true },
      ],
    })

    expect(result).toMatchObject({ ok: true, definition: { schemaVersion: 2 } })
  })

  it.each([
    ['an unknown symbol', { type: 'symbol', symbol: 'dragon', color: '#FFFFFF', scale: 1, placement: 'start' }],
    ['a symbol that is too big', { type: 'symbol', symbol: 'star', color: '#FFFFFF', scale: 4, placement: 'start' }],
    ['an unknown pattern', { type: 'pattern', shape: 'stars', color: '#FFFFFF', thickness: 2, position: 'under' }],
    ['a text layer with a non-boolean emphasis', { type: 'text', color: '#FFFFFF', emphasis: 'yes' }],
  ])('rejects %s', (_label, layer) => {
    expect(validateHighlightStyleDefinition({ schemaVersion: 2, layers: [layer] }).ok).toBe(false)
  })

  it('allows only one text colour layer', () => {
    const text = { type: 'text', color: '#B45309', emphasis: false }

    expect(validateHighlightStyleDefinition({ schemaVersion: 2, layers: [text, text] }).ok).toBe(false)
  })

  it('has artwork for every symbol', () => {
    for (const symbol of HIGHLIGHT_SYMBOLS) expect(HIGHLIGHT_SYMBOL_PATHS[symbol].length).toBeGreaterThan(0)
  })

  it('places symbols before the first line and after the last', () => {
    const node = composeHighlightSvg([{ type: 'symbol', symbol: 'star', color: '#E5B563', scale: 1, placement: 'both' }], TWO_LINES)
    const [before, after] = node!.children![0]!.children!

    expect(before!.attrs.transform).toBe('translate(-9.5 20) scale(0.75)')
    expect(after!.attrs.transform).toBe('translate(131.5 40) scale(0.75)')
  })

  it('puts a margin symbol beside the text column', () => {
    const node = composeHighlightSvg([{ type: 'symbol', symbol: 'flag', color: '#E5B563', scale: 1, placement: 'marginRight' }], TWO_LINES)

    expect(node!.children![0]!.children![0]!.attrs.transform).toBe(`translate(${210 + HIGHLIGHT_MARGIN_GAP} 20) scale(0.75)`)
  })

  it.each(HIGHLIGHT_PATTERN_SHAPES)('draws a %s pattern under and around every line', (shape) => {
    for (const position of ['under', 'around'] as const) {
      const node = composeHighlightSvg([{ type: 'pattern', shape, color: '#A76539', thickness: 2, position }], TWO_LINES)
      const paths = node!.children![0]!.children!

      expect(paths).toHaveLength(2)
      expect(String(paths[0]!.attrs.d)).toMatch(/^M\S+ \S+ [LQC]/)
      expect(String(paths[0]!.attrs.d).endsWith('Z')).toBe(position === 'around')
    }
  })

  it('leaves text colour to the reader: no shape, but the effect is found', () => {
    const layers: HighlightLayer[] = [{ type: 'text', color: '#B45309', emphasis: true }]

    expect(composeHighlightSvg(layers, TWO_LINES)).toBeNull()
    expect(highlightTextEffect(layers)).toEqual({ type: 'text', color: '#B45309', emphasis: true })
  })

  it.each([
    [
      'a wave pattern as squiggly',
      [{ type: 'pattern', shape: 'wave', color: '#A76539', thickness: 2, position: 'under' }],
      { color: '#A76539', style: 'squiggly' },
    ],
    ['a text colour as an underline', [{ type: 'text', color: '#B45309', emphasis: false }], { color: '#B45309', style: 'underline' }],
    [
      'a symbol as a highlight',
      [{ type: 'symbol', symbol: 'star', color: '#E5B563', scale: 1, placement: 'start' }],
      { color: '#E5B563', style: 'highlight' },
    ],
  ] as const)('falls back to %s on devices', (_label, layers, expected) => {
    expect(deriveHighlightStyleFallback({ schemaVersion: 2, layers: layers as unknown as HighlightLayer[] })).toEqual(expected)
  })
})
