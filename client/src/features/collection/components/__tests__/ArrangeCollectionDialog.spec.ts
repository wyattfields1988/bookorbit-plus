import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Collection } from '@bookorbit/types'
import type { api } from '@/lib/api'
import ArrangeCollectionDialog from '../ArrangeCollectionDialog.vue'

const mockState = vi.hoisted(() => ({
  api: vi.fn<typeof api>(),
  moveBookInCollection: vi.fn<(collectionId: number, bookId: number, beforeBookId: number | null) => Promise<void>>(),
  notifyCollectionBooksChanged: vi.fn<(collectionId: number) => void>(),
}))

vi.mock('@/lib/api', () => ({ api: mockState.api }))
vi.mock('../../composables/useCollections', () => ({
  useCollections: () => ({
    moveBookInCollection: mockState.moveBookInCollection,
    notifyCollectionBooksChanged: mockState.notifyCollectionBooksChanged,
  }),
}))

function makeCollection(): Collection {
  return {
    id: 4,
    userId: 7,
    name: 'Classic Science Fiction',
    icon: 'Rocket',
    description: null,
    isPublic: false,
    coverAspectRatio: '2/3',
    isOwner: true,
    syncToKobo: false,
    displayOrder: 0,
    bookCount: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function page(ids: number[], total = ids.length) {
  return new Response(JSON.stringify({ items: ids.map((id) => ({ id, title: `Book ${id}`, authors: ['Author'] })), total, page: 0, size: 100 }), {
    status: 200,
  })
}

async function openDialog() {
  const wrapper = mount(ArrangeCollectionDialog, {
    props: { open: true, collection: makeCollection() },
    global: { stubs: { Teleport: true } },
  })
  await flushPromises()
  return wrapper
}

function titles(wrapper: Awaited<ReturnType<typeof openDialog>>): string[] {
  return wrapper.findAll('[data-testid="arrange-item"]').map((item) => item.find('p').text())
}

describe('ArrangeCollectionDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockState.moveBookInCollection.mockResolvedValue(undefined)
  })

  it('lists the collection in collection order', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))

    const wrapper = await openDialog()

    expect(mockState.api).toHaveBeenCalledWith('/api/v1/collections/4/books?page=0&size=100')
    expect(titles(wrapper)).toEqual(['Book 3', 'Book 1', 'Book 2'])
  })

  it('moves a book up by placing it before its predecessor', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))
    const wrapper = await openDialog()

    await wrapper.findAll('[data-testid="arrange-move-up"]')[2]!.trigger('click')
    await flushPromises()

    expect(mockState.moveBookInCollection).toHaveBeenCalledWith(4, 2, 1)
    expect(titles(wrapper)).toEqual(['Book 3', 'Book 2', 'Book 1'])
  })

  it('moves a book down by moving its successor up', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))
    const wrapper = await openDialog()

    await wrapper.findAll('[data-testid="arrange-move-down"]')[0]!.trigger('click')
    await flushPromises()

    expect(mockState.moveBookInCollection).toHaveBeenCalledWith(4, 1, 3)
    expect(titles(wrapper)).toEqual(['Book 1', 'Book 3', 'Book 2'])
  })

  it('disables moving the first book up and the last book down', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))
    const wrapper = await openDialog()

    expect(wrapper.findAll('[data-testid="arrange-move-up"]')[0]!.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('[data-testid="arrange-move-down"]')[2]!.attributes('disabled')).toBeDefined()
  })

  it('keeps the list unchanged and says so when a move fails', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))
    mockState.moveBookInCollection.mockRejectedValue(new Error('network'))
    const wrapper = await openDialog()

    await wrapper.findAll('[data-testid="arrange-move-up"]')[1]!.trigger('click')
    await flushPromises()

    expect(titles(wrapper)).toEqual(['Book 3', 'Book 1', 'Book 2'])
    expect(wrapper.find('[role="status"]').text()).not.toBe('')
  })

  it('tells the collection views to reload on close only after a change', async () => {
    mockState.api.mockImplementation(async () => page([3, 1, 2]))
    const untouched = await openDialog()
    await untouched
      .findAll('button')
      .find((button) => button.text() === 'Done')!
      .trigger('click')
    expect(mockState.notifyCollectionBooksChanged).not.toHaveBeenCalled()
    expect(untouched.emitted('close')).toHaveLength(1)

    const edited = await openDialog()
    await edited.findAll('[data-testid="arrange-move-up"]')[1]!.trigger('click')
    await flushPromises()
    await edited
      .findAll('button')
      .find((button) => button.text() === 'Done')!
      .trigger('click')
    expect(mockState.notifyCollectionBooksChanged).toHaveBeenCalledWith(4)
  })
})
