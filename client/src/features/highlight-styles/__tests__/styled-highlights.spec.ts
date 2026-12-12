import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import type { HighlightStyle } from '@bookorbit/types'
import { useFoliateAnnotations } from '@/features/reader/epub/composables/useFoliateAnnotations'
import { useReaderAnnotationActions } from '@/features/reader/epub/composables/useReaderAnnotationActions'
import { useReaderMarksRefresh } from '@/features/reader/epub/composables/useReaderMarksRefresh'
import type { Annotation } from '@/features/reader/epub/composables/useAnnotations'
import { resetHighlightStyles, useHighlightStyles } from '../composables/useHighlightStyles'

vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }))

const PLOT_CLUE: HighlightStyle = {
  id: 7,
  clientId: '00000000-0000-4000-8000-000000000007',
  paletteId: 3,
  name: 'Plot clue',
  definition: {
    schemaVersion: 1,
    layers: [
      { type: 'fill', color: '#F4A340', opacity: 0.3 },
      { type: 'underline', color: '#A76539', thickness: 2, line: 'wavy' },
    ],
  },
  fallbackColor: '#F4A340',
  fallbackStyle: 'highlight',
  isFavorite: false,
  shortcut: null,
  sortPosition: 0,
  version: 1,
  createdAt: '2026-11-22T00:00:00Z',
  updatedAt: '2026-11-22T00:00:00Z',
  deletedAt: null,
}

function annotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: 42,
    bookId: 9,
    cfi: 'epubcfi(/6/4)',
    jumpFileId: 33,
    pageno: null,
    text: 'Selected text',
    color: '#F4A340',
    style: 'highlight',
    note: null,
    chapterTitle: 'Intro',
    origin: 'web',
    positionStatus: 'exact',
    chapterIndex: 0,
    highlightedAt: '2026-11-22T00:00:00Z',
    createdAt: '2026-11-22T00:00:00Z',
    styleId: null,
    ...overrides,
  }
}

function drawEvent(cfi: string, draw: (...args: unknown[]) => void) {
  return new CustomEvent('draw-annotation', { detail: { draw, annotation: { value: cfi } } })
}

const RECTS = [{ left: 10, top: 20, width: 100, height: 16 }] as unknown as DOMRectList

afterEach(() => {
  resetHighlightStyles()
})

describe('drawing styled highlights', () => {
  it('draws a highlight that wears a style with all of its layers', () => {
    useHighlightStyles().styles.value = [PLOT_CLUE]
    const anns = useFoliateAnnotations()
    const draw = vi.fn<(drawer: (rects: DOMRectList) => SVGElement, options: object) => void>()

    anns.addAnnotation({}, 'epubcfi(/6/4)', '#F4A340', 'highlight', 7)
    anns.handleDrawAnnotationEvent(drawEvent('epubcfi(/6/4)', draw as never))

    const [drawer, options] = draw.mock.calls[0]!
    expect(options).toEqual({})
    const svg = drawer(RECTS)
    expect(svg.getAttribute('data-highlight-style')).toBe('1')
    expect(svg.children).toHaveLength(2)
    expect(svg.querySelector('path')?.getAttribute('stroke')).toBe('#A76539')
  })

  it('falls back to the classic drawer and colour when the style is unknown', () => {
    const anns = useFoliateAnnotations()
    const draw = vi.fn<(drawer: unknown, options: object) => void>()

    anns.addAnnotation({}, 'epubcfi(/6/4)', '#F4A340', 'highlight', 99)
    anns.handleDrawAnnotationEvent(drawEvent('epubcfi(/6/4)', draw as never))

    expect(draw).toHaveBeenCalledWith(expect.any(Function), { color: '#F4A340' })
  })

  it('keeps drawing a deleted style with its full look', () => {
    useHighlightStyles().styles.value = [{ ...PLOT_CLUE, deletedAt: '2026-11-22T01:00:00Z' }]

    expect(useHighlightStyles().layersFor(7)).toHaveLength(2)
    expect(useHighlightStyles().applicableStyles.value).toEqual([])
  })

  it('redraws only styled highlights when asked', () => {
    const view = { addAnnotation: vi.fn<(arg: { value: string }) => void>(), deleteAnnotation: vi.fn<(arg: { value: string }) => void>() }
    const anns = useFoliateAnnotations()
    anns.addAnnotations(view, [
      { cfi: 'styled', color: '#F4A340', style: 'highlight', styleId: 7 },
      { cfi: 'plain', color: '#FACC15', style: 'highlight' },
    ])
    view.addAnnotation.mockClear()

    anns.redrawStyled(view)

    expect(view.deleteAnnotation.mock.calls).toEqual([[{ value: 'styled' }]])
    expect(view.addAnnotation.mock.calls).toEqual([[{ value: 'styled' }]])
  })
})

describe('applying styles from the reader', () => {
  function harness(overlappingId: number | null = null) {
    const annotations = ref<Annotation[]>([annotation()])
    const create = vi.fn<(bookId: number, data: object) => Promise<Annotation | null>>()
    const update = vi.fn<(bookId: number, id: number, data: object) => Promise<Annotation | null>>()
    const addAnnotation = vi.fn<(cfi: string, color: string, style: string, styleId?: number | null) => void>()
    const redrawAnnotation = vi.fn<(cfi: string, color: string, style: string, styleId?: number | null) => void>()
    const actions = useReaderAnnotationActions({
      bookId: 9,
      fileId: 33,
      chapterTitle: ref('Intro'),
      annotations: { annotations, create, update, remove: vi.fn<() => Promise<boolean>>() },
      selection: {
        text: ref('Selected text'),
        cfi: ref<string | null>('epubcfi(/6/4)'),
        overlappingAnnotationId: ref<number | null>(overlappingId),
        showNoteDialog: ref(false),
        noteText: ref(''),
        dismiss: vi.fn<() => void>(),
        openNoteDialog: vi.fn<() => void>(),
      },
      addAnnotation,
      redrawAnnotation,
      deleteAnnotation: vi.fn<(cfi: string) => void>(),
    })
    return { actions, create, update, addAnnotation, redrawAnnotation }
  }

  it('creates a new highlight wearing the chosen style and draws it with that style', async () => {
    const { actions, create, addAnnotation } = harness()
    create.mockResolvedValue(annotation({ id: 50, styleId: 7 }))

    await actions.handleHighlight('#F4A340', 'highlight', 7)

    expect(create).toHaveBeenCalledWith(9, expect.objectContaining({ styleId: 7, color: '#F4A340', style: 'highlight' }))
    expect(addAnnotation).toHaveBeenCalledWith('epubcfi(/6/4)', '#F4A340', 'highlight', 7)
  })

  it('switches an existing highlight into a style by sending only the style', async () => {
    const { actions, update, redrawAnnotation } = harness(42)
    update.mockResolvedValue(annotation({ styleId: 7 }))

    await actions.handleHighlight('#F4A340', 'highlight', 7)

    expect(update).toHaveBeenCalledWith(9, 42, { styleId: 7 })
    expect(redrawAnnotation).toHaveBeenCalledWith('epubcfi(/6/4)', '#F4A340', 'highlight', 7)
  })
})

describe('refreshing marks from other devices', () => {
  it('redraws a highlight whose style changed even when its fallback colour did not', async () => {
    const annotations = ref<Annotation[]>([annotation({ styleId: null })])
    const redrawAnnotation = vi.fn<(cfi: string, color: string, style: string, styleId?: number | null) => void>()
    const { refreshMarks } = useReaderMarksRefresh({
      bookId: 9,
      fileId: 33,
      annotations: {
        annotations,
        loadError: ref(null),
        load: vi.fn<() => Promise<void>>(async () => {
          annotations.value = [annotation({ styleId: 7 })]
        }),
      },
      bookmarks: { load: vi.fn<() => Promise<void>>(async () => {}) },
      canRefresh: () => true,
      addAnnotation: vi.fn<() => void>(),
      redrawAnnotation,
      deleteAnnotation: vi.fn<() => void>(),
    })

    await refreshMarks(1_000_000)

    expect(redrawAnnotation).toHaveBeenCalledWith('epubcfi(/6/4)', '#F4A340', 'highlight', 7)
  })
})
