import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { i18n } from '@/i18n'
import type { Annotation } from '../../composables/useAnnotations'

const feedMock = vi.hoisted(() => vi.fn<(query: Record<string, unknown>) => Promise<unknown>>())
vi.mock('@/features/notes/composables/useNoteLibrary', () => ({
  useNoteLibrary: () => ({
    feed: feedMock,
    ensureLoaded: () => Promise.resolve(),
    liveNotebooks: ref([
      { id: 1, name: 'Science Fiction Ideas' },
      { id: 2, name: 'Quotes' },
    ]),
  }),
}))
vi.mock('@/features/highlight-styles/composables/useHighlightStyles', () => ({
  useHighlightStyles: () => ({
    styleById: computed(() => new Map([[5, { id: 5, name: 'Quotation', fallbackColor: '#2563EB' }]])),
    ensureLoaded: () => Promise.resolve(),
  }),
}))

import ReaderNotesPanel from '../ReaderNotesPanel.vue'

function annotation(id: number, chapterIndex: number, overrides: Partial<Annotation> = {}): Annotation {
  return {
    id,
    bookId: 3,
    cfi: `epubcfi(/6/${chapterIndex * 2 + 2}!/4/2/${id}:0)`,
    jumpFileId: 3,
    pageno: null,
    text: `Passage ${id}`,
    color: '#FACC15',
    style: 'highlight',
    note: null,
    chapterTitle: null,
    origin: 'web',
    positionStatus: null,
    chapterIndex,
    highlightedAt: '2026-11-27T00:00:00Z',
    createdAt: '2026-11-27T00:00:00Z',
    ...overrides,
  }
}

const annotations = [annotation(1, 2, { styleId: 5, note: 'A thought about this' }), annotation(2, 2), annotation(3, 4, { text: 'Later passage' })]

function mountPanel(props: Record<string, unknown> = {}) {
  return mount(ReaderNotesPanel, {
    props: {
      annotations,
      bookId: 3,
      currentChapterIndex: 2,
      focusedAnnotationId: null,
      canApplyStyle: false,
      collapsed: false,
      ...props,
    },
    global: { stubs: { HighlightStyleChips: { template: '<div data-test="chips"><button>Quotation</button></div>' } } },
  })
}

function rowTexts(wrapper: ReturnType<typeof mountPanel>) {
  return wrapper.findAll('[data-note-row]').map((row) => row.text())
}

describe('ReaderNotesPanel', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    feedMock.mockReset()
    feedMock.mockResolvedValue({
      items: [{ kind: 'highlight', key: 'h1', tags: [], notebooks: [{ id: 1, name: 'Science Fiction Ideas' }], annotation: { id: 1 } }],
      total: 1,
      page: 1,
      pageSize: 50,
    })
  })

  it('names each highlight by its style, not by colour alone, and shows its note', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    const first = rowTexts(wrapper)[0]!
    expect(first).toContain('Quotation')
    expect(first).toContain('Passage 1')
    expect(first).toContain('A thought about this')
    expect(rowTexts(wrapper)[1]).toContain('Highlight')
  })

  it('shows this chapter by default and the whole book on request', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(rowTexts(wrapper)).toHaveLength(2)

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Whole book')!
      .trigger('click')
    expect(rowTexts(wrapper)).toHaveLength(3)
  })

  it('places highlights saved without a chapter number by their position in the book', async () => {
    const wrapper = mountPanel({ annotations: [annotation(7, 2, { chapterIndex: null }), annotation(8, 4, { chapterIndex: null })] })
    await flushPromises()
    expect(rowTexts(wrapper)).toHaveLength(1)
    expect(rowTexts(wrapper)[0]).toContain('Passage 7')
  })

  it('shows where each note is filed and filters by notebook', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    expect(feedMock).toHaveBeenCalledWith(expect.objectContaining({ bookId: 3, kind: 'highlight', page: 1 }))
    expect(rowTexts(wrapper)[0]).toContain('Science Fiction Ideas')

    await wrapper.find('select').setValue(1)
    expect(rowTexts(wrapper)).toHaveLength(1)
    await wrapper.find('select').setValue(2)
    expect(rowTexts(wrapper)).toHaveLength(0)
  })

  it('jumps to a highlight and opens its note', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    const row = wrapper.find('[data-note-row="2"]')
    await row.find('button').trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual([annotations[1]!.cfi])

    await row
      .findAll('button')
      .find((b) => b.text().includes('Add note'))!
      .trigger('click')
    expect(wrapper.emitted('editNote')?.[0]).toEqual([annotations[1]])
  })

  it('does not jump while navigation is locked', async () => {
    const wrapper = mountPanel({ navigationLocked: true })
    await flushPromises()
    await wrapper.find('[data-note-row="1"] button').trigger('click')
    expect(wrapper.emitted('navigate')).toBeUndefined()
  })

  it('brings a highlight selected in the text into view, widening the scope if needed', async () => {
    const wrapper = mountPanel()
    await flushPromises()
    await wrapper.setProps({ focusedAnnotationId: 3 })
    await flushPromises()
    expect(wrapper.find('[data-note-row="3"]').exists()).toBe(true)
    expect(wrapper.find('[data-note-row="3"]').classes()).toContain('bg-primary/10')
  })

  it('offers the style chips only while text is selected', async () => {
    const wrapper = mountPanel()
    expect(wrapper.find('fieldset').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Select text in the book to apply a style.')
    await wrapper.setProps({ canApplyStyle: true })
    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
  })

  it('collapses to a thin rail that can be expanded again', async () => {
    const wrapper = mountPanel({ collapsed: true })
    expect(wrapper.find('[data-note-row]').exists()).toBe(false)
    const expand = wrapper.find('button[aria-label="Expand notes panel"]')
    expect(expand.attributes('aria-expanded')).toBe('false')
    await expand.trigger('click')
    expect(wrapper.emitted('toggleCollapsed')).toHaveLength(1)
  })

  it('drops the collapse control inside the phone drawer and ignores the collapsed state there', async () => {
    const wrapper = mountPanel({ variant: 'sheet', collapsed: true })
    await flushPromises()
    expect(wrapper.find('button[aria-label="Collapse notes panel"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Expand notes panel"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-note-row]')).toHaveLength(2)
  })
})
