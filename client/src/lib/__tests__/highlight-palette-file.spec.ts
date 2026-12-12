import { describe, expect, it } from 'vitest'

import {
  HIGHLIGHT_PALETTE_FILE_KIND,
  HIGHLIGHT_PALETTE_FILE_MAX_STYLES,
  buildHighlightPaletteFile,
  readHighlightPaletteFile,
  type HighlightStyleDefinition,
} from '@bookorbit/types'

const PLOT_CLUE: HighlightStyleDefinition = {
  schemaVersion: 2,
  layers: [
    { type: 'fill', color: '#F4A340', opacity: 0.3 },
    { type: 'symbol', symbol: 'star', color: '#E5B563', scale: 0.8, placement: 'start' },
  ],
}

function fileWith(styles: unknown[], extra: Record<string, unknown> = {}) {
  return {
    kind: HIGHLIGHT_PALETTE_FILE_KIND,
    formatVersion: 1,
    exportedAt: '2026-11-23T00:00:00.000Z',
    palette: { name: 'Research', styles },
    ...extra,
  }
}

describe('palette files', () => {
  it('round-trips a palette: what is exported imports unchanged', () => {
    const file = buildHighlightPaletteFile('Research', [{ name: 'Plot clue', definition: PLOT_CLUE }], new Date('2026-11-23T00:00:00Z'))

    expect(file).toEqual(fileWith([{ name: 'Plot clue', definition: PLOT_CLUE }]))
    expect(readHighlightPaletteFile(JSON.parse(JSON.stringify(file)))).toEqual({
      ok: true,
      name: 'Research',
      styles: [{ name: 'Plot clue', definition: PLOT_CLUE }],
      skipped: [],
      trimmed: [],
    })
  })

  it('carries only names and definitions, nothing personal', () => {
    const file = buildHighlightPaletteFile('Research', [{ name: 'Plot clue', definition: PLOT_CLUE, id: 7, userId: 1 } as never])

    expect(Object.keys(file.palette.styles[0]!)).toEqual(['name', 'definition'])
  })

  it.each([
    ['something that is not a palette file', { hello: 'world' }],
    ['a file with no format version', { ...fileWith([]), formatVersion: 'one' }],
    ['a file with no styles list', { ...fileWith([]), palette: { name: 'Research' } }],
    ['a palette with no name', { ...fileWith([]), palette: { name: '  ', styles: [] } }],
    ['too many styles', fileWith(Array.from({ length: HIGHLIGHT_PALETTE_FILE_MAX_STYLES + 1 }, () => ({ name: 'x', definition: PLOT_CLUE })))],
  ])('rejects %s', (_label, raw) => {
    expect(readHighlightPaletteFile(raw).ok).toBe(false)
  })

  it('keeps what a newer version wrote that it can draw, and reports what it skipped', () => {
    const read = readHighlightPaletteFile(
      fileWith(
        [
          {
            name: 'Future style',
            definition: {
              schemaVersion: 9,
              layers: [
                { type: 'glitter', color: '#FFFFFF' },
                { type: 'fill', color: '#E5B563', opacity: 0.4 },
              ],
            },
          },
          { name: 'Nothing usable', definition: { schemaVersion: 9, layers: [{ type: 'glitter', color: '#FFFFFF' }] } },
          { definition: PLOT_CLUE },
          { name: 'Plot clue', definition: PLOT_CLUE },
        ],
        { formatVersion: 2 },
      ),
    )

    expect(read).toMatchObject({
      ok: true,
      styles: [
        { name: 'Future style', definition: { schemaVersion: 2, layers: [{ type: 'fill', color: '#E5B563', opacity: 0.4 }] } },
        { name: 'Plot clue' },
      ],
      trimmed: [{ position: 1, name: 'Future style' }],
      skipped: [
        { position: 2, name: 'Nothing usable' },
        { position: 3, name: '', reason: 'missing name' },
      ],
    })
  })
})
