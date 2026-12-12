import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { StudyNoteFeedItem } from '@bookorbit/types'
import { resetHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import { resetNoteLibrary } from '../composables/useNoteLibrary'
import NotesView from '../views/NotesView.vue'

const apiMock = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit) => Promise<Response>>())

vi.mock('@/lib/api', () => ({ api: apiMock }))

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

const highlightItem: StudyNoteFeedItem = {
  kind: 'highlight',
  key: 'h12',
  tags: [{ id: 9, name: 'Foreshadowing' }],
  notebooks: [{ id: 4, name: 'Science Fiction Ideas' }],
  annotation: {
    id: 12,
    bookId: 3,
    text: 'The sky burned red.',
    note: 'This **matters** later.',
    color: '#FACC15',
    style: 'highlight',
    cfi: 'epubcfi(/6/4!/4/2)',
    positionStatus: 'failed',
    chapterTitle: 'Chapter One',
    bookTitle: 'The Time Machine',
    author: 'H. G. Wells',
    jumpFileId: 8,
    jumpFileFormat: 'epub',
  } as never,
}

const noteItem: StudyNoteFeedItem = {
  kind: 'note',
  key: 'n5',
  tags: [],
  notebooks: [],
  note: {
    id: 5,
    clientId: 'c',
    title: 'Rules',
    body: '- one',
    bookId: null,
    bookTitle: null,
    version: 1,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  },
}

function feedCalls(): URLSearchParams[] {
  return apiMock.mock.calls.filter(([path]) => path.startsWith('/api/v1/notes/feed?')).map(([path]) => new URLSearchParams(path.split('?')[1]))
}

describe('NotesView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    resetNoteLibrary()
    resetHighlightStyles()
    apiMock.mockReset()
    apiMock.mockImplementation((path) => {
      if (path.startsWith('/api/v1/notes/feed/facets'))
        return json({ books: [{ id: 3, title: 'The Time Machine' }], authors: [{ id: 2, name: 'H. G. Wells' }] })
      if (path.startsWith('/api/v1/notes/feed')) return json({ items: [highlightItem, noteItem], total: 2, page: 1, pageSize: 30 })
      if (path.startsWith('/api/v1/notebooks'))
        return json([
          {
            id: 4,
            clientId: 'n',
            name: 'Science Fiction Ideas',
            description: '',
            sortPosition: 0,
            version: 1,
            entryCount: 1,
            createdAt: '',
            updatedAt: '',
            deletedAt: null,
          },
        ])
      if (path.startsWith('/api/v1/note-tags')) return json([{ id: 9, name: 'Foreshadowing', usageCount: 1 }])
      return json([])
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function mountView(path = '/notes') {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/notes', name: 'notes', component: NotesView },
        { path: '/notes/:noteId', name: 'note-editor', component: { render: () => null } },
        { path: '/reader/:bookId/:fileId', name: 'reader', component: { render: () => null } },
      ],
    })
    await router.push(path)
    const wrapper = mount(NotesView, { global: { plugins: [router] } })
    await flushPromises()
    return { wrapper, router }
  }

  it('lists passage notes and standalone notes with their notebooks, tags and formatting', async () => {
    const { wrapper } = await mountView()

    const items = wrapper.findAll('[data-testid="notes-item"]')
    expect(items).toHaveLength(2)
    expect(items[0]!.text()).toContain('The sky burned red.')
    expect(items[0]!.html()).toContain('<strong>matters</strong>')
    expect(items[0]!.text()).toContain('Science Fiction Ideas')
    expect(items[0]!.text()).toContain('Foreshadowing')
    expect(items[0]!.find('[data-testid="passage-not-found"]').exists()).toBe(true)
    expect(items[0]!.find('[data-testid="notes-open-passage"]').exists()).toBe(true)
    expect(items[1]!.text()).toContain('Rules')
    expect(wrapper.get('[data-testid="notes-count"]').text()).toBe('2 notes')
  })

  it('sends the chosen filters and keeps them in the address', async () => {
    const { wrapper, router } = await mountView()

    await wrapper.get('[data-testid="filter-notebook"]').setValue('4')
    await wrapper.get('[data-testid="filter-author"]').setValue('2')
    await wrapper.get('[data-testid="filter-passage-not-found"]').setValue(true)
    await flushPromises()

    const last = feedCalls().at(-1)!
    expect(Object.fromEntries(last)).toEqual({ notebookId: '4', authorId: '2', passageNotFound: 'true', page: '1' })
    expect(router.currentRoute.value.query).toEqual({ notebookId: '4', authorId: '2', passageNotFound: 'true' })
  })

  it('searches after typing pauses', async () => {
    const { wrapper } = await mountView()
    const before = feedCalls().length

    await wrapper.get('[data-testid="notes-search"]').setValue('morlock')
    await vi.advanceTimersByTimeAsync(350)
    await flushPromises()

    expect(feedCalls()).toHaveLength(before + 1)
    expect(feedCalls().at(-1)!.get('search')).toBe('morlock')
  })

  it('restores filters from the address', async () => {
    await mountView('/notes?tagId=9&kind=note')

    expect(Object.fromEntries(feedCalls()[0]!)).toEqual({ tagId: '9', kind: 'note', page: '1' })
  })
})
