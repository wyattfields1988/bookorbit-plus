import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import type { StudyNotebookEntry } from '@bookorbit/types'
import { resetNoteLibrary } from '../composables/useNoteLibrary'
import { useNoteAutosave } from '../composables/useNoteAutosave'
import NotebookDetailView from '../views/NotebookDetailView.vue'

const apiMock = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit) => Promise<Response>>())

vi.mock('@/lib/api', () => ({ api: apiMock }))

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

describe('useNoteAutosave', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function withAutosave(save: (text: string) => Promise<boolean>) {
    let api!: ReturnType<typeof useNoteAutosave>
    const Host = defineComponent({
      setup() {
        api = useNoteAutosave(save, 100)
        return () => h('div')
      },
    })
    const wrapper = mount(Host)
    return { api, wrapper }
  }

  it('waits for a pause in typing and saves only the latest text', async () => {
    vi.useFakeTimers()
    const save = vi.fn<(text: string) => Promise<boolean>>().mockResolvedValue(true)
    const { api } = withAutosave(save)

    api.schedule('a')
    api.schedule('ab')
    api.schedule('abc')
    await vi.advanceTimersByTimeAsync(150)

    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('abc')
    expect(api.status.value).toBe('saved')
  })

  it('saves text typed during a save right after it, so nothing is dropped', async () => {
    let finishFirst!: (ok: boolean) => void
    const save = vi
      .fn<(text: string) => Promise<boolean>>()
      .mockImplementationOnce(() => new Promise((resolve) => (finishFirst = resolve)))
      .mockResolvedValue(true)
    const { api } = withAutosave(save)

    api.schedule('first')
    const flushing = api.flush()
    await flushPromises()
    api.schedule('first and more')
    finishFirst(true)
    await flushing
    await api.flush()

    expect(save.mock.calls.map(([text]) => text)).toEqual(['first', 'first and more'])
    expect(api.status.value).toBe('saved')
  })

  it('keeps failed text for a retry', async () => {
    const save = vi.fn<(text: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { api } = withAutosave(save)

    api.schedule('keep me')
    expect(await api.flush()).toBe(false)
    expect(api.status.value).toBe('error')

    api.retry()
    await flushPromises()
    expect(save).toHaveBeenLastCalledWith('keep me')
    expect(api.status.value).toBe('saved')
  })
})

describe('NotebookDetailView', () => {
  const highlight: StudyNotebookEntry = {
    id: 31,
    kind: 'highlight',
    sortPosition: 0,
    addedAt: '2026-11-23T00:00:00Z',
    tags: [{ id: 9, name: 'Foreshadowing' }],
    annotation: {
      id: 12,
      bookId: 3,
      bookFileId: 8,
      text: 'The sky burned red over the city.',
      note: 'This comes back later.',
      color: '#FACC15',
      style: 'highlight',
      cfi: 'epubcfi(/6/4!/4/2)',
      chapterTitle: 'Chapter One',
      bookTitle: 'The Time Machine',
      author: 'H. G. Wells',
      jumpFileId: 8,
      jumpFileFormat: 'epub',
      deletedAt: null,
    } as never,
  }
  const note: StudyNotebookEntry = {
    id: 32,
    kind: 'note',
    sortPosition: 1,
    addedAt: '2026-11-23T00:00:00Z',
    tags: [],
    note: {
      id: 5,
      clientId: 'c',
      title: 'Time travel rules',
      body: 'Write them down.',
      bookId: null,
      bookTitle: null,
      version: 1,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
    },
  }

  beforeEach(() => {
    resetNoteLibrary()
    apiMock.mockReset()
    apiMock.mockImplementation((path, init) => {
      if (path.startsWith('/api/v1/notebooks/4/entries') && (!init?.method || init.method === 'GET'))
        return json({ items: [highlight, note], total: 2, page: 1, pageSize: 50 })
      if (path.startsWith('/api/v1/notebooks/4/entries/31') && init?.method === 'DELETE') return json(null, 204)
      if (path.startsWith('/api/v1/notebooks'))
        return json([
          {
            id: 4,
            clientId: 'n',
            name: 'Science Fiction Ideas',
            description: 'Ideas',
            sortPosition: 0,
            version: 1,
            entryCount: 2,
            createdAt: '',
            updatedAt: '',
            deletedAt: null,
          },
        ])
      if (path.startsWith('/api/v1/note-tags')) return json([])
      if (path.startsWith('/api/v1/highlight-')) return json([])
      return json({})
    })
  })

  async function mountView() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/notebooks', name: 'notebooks', component: { render: () => null } },
        { path: '/notebooks/:notebookId', name: 'notebook-detail', component: NotebookDetailView },
        { path: '/notes/:noteId', name: 'note-editor', component: { render: () => null } },
        { path: '/reader/:bookId/:fileId', name: 'reader', component: { render: () => null } },
      ],
    })
    await router.push('/notebooks/4')
    const wrapper = mount(NotebookDetailView, { global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it('shows highlights with their quote, note, book and tags, and links back to the passage', async () => {
    const wrapper = await mountView()

    const entries = wrapper.findAll('[data-testid="notebook-entry"]')
    expect(entries).toHaveLength(2)
    expect(entries[0]!.text()).toContain('The sky burned red over the city.')
    expect(entries[0]!.text()).toContain('This comes back later.')
    expect(entries[0]!.text()).toContain('The Time Machine')
    expect(entries[0]!.text()).toContain('Foreshadowing')
    expect(wrapper.get('[data-testid="open-in-reader"]').attributes('href')).toBe('/reader/3/8?format=epub&cfi=epubcfi(/6/4!/4/2)')
    expect(entries[1]!.text()).toContain('Time travel rules')
  })

  it('removes an entry from the notebook without deleting the highlight', async () => {
    const wrapper = await mountView()

    await wrapper.findAll('[data-testid="remove-entry"]')[0]!.trigger('click')
    await flushPromises()

    expect(apiMock).toHaveBeenCalledWith('/api/v1/notebooks/4/entries/31', expect.objectContaining({ method: 'DELETE' }))
    expect(apiMock.mock.calls.some(([path, init]) => path.startsWith('/api/v1/books/') && init?.method === 'DELETE')).toBe(false)
    expect(wrapper.findAll('[data-testid="notebook-entry"]')).toHaveLength(1)
  })
})
