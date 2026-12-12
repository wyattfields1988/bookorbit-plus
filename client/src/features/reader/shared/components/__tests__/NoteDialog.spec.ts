import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetNoteLibrary } from '@/features/notes/composables/useNoteLibrary'
import NoteDialog from '../NoteDialog.vue'

const apiMock = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit) => Promise<Response>>())

vi.mock('@/lib/api', () => ({ api: apiMock }))

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

function mountDialog(props: Record<string, unknown> = {}) {
  return mount(NoteDialog, {
    props: {
      selectedText: 'Selected quote',
      modelValue: 'initial note',
      ...props,
    },
    attachTo: document.body,
  })
}

function button(testId: string) {
  return document.body.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!
}

function buttonNamed(name: string) {
  return [...document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((candidate) => candidate.textContent?.trim() === name)!
}

function type(text: string) {
  const textarea = document.body.querySelector('textarea')!
  textarea.value = text
  textarea.dispatchEvent(new Event('input'))
}

function status() {
  return document.body.querySelector('[data-testid="note-status"] span')?.textContent?.trim() ?? ''
}

describe('NoteDialog', () => {
  beforeEach(() => {
    resetNoteLibrary()
    localStorage.clear()
    apiMock.mockReset()
    apiMock.mockImplementation((path) => {
      if (path.startsWith('/api/v1/notebooks'))
        return json([
          {
            id: 4,
            clientId: 'n',
            name: 'Science Fiction Ideas',
            description: '',
            sortPosition: 0,
            version: 1,
            entryCount: 0,
            createdAt: '',
            updatedAt: '',
            deletedAt: null,
          },
        ])
      if (path.startsWith('/api/v1/note-tags')) return json([{ id: 9, name: 'Foreshadowing', usageCount: 1 }])
      if (path.startsWith('/api/v1/note-links')) return json({ notebookIds: [4], tags: [{ id: 9, name: 'Foreshadowing' }] })
      return json({})
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('is a labelled modal dialog', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.getAttribute('aria-modal')).toBe('true')
    const title = document.getElementById(dialog!.getAttribute('aria-labelledby') ?? '')
    expect(title?.textContent).toBe('Add note')
    expect(dialog!.querySelector('textarea')?.getAttribute('aria-label')).toBe('Add note')
    wrapper.unmount()
  })

  it('emits note updates, save, and cancel actions', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    type('updated note')
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['updated note'])

    buttonNamed('Cancel').click()
    button('note-save').click()

    expect(wrapper.emitted('cancel')?.length).toBe(1)
    expect(wrapper.emitted('save')?.[0]).toEqual(['initial note', null])
    wrapper.unmount()
  })

  it('cancels on Escape', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    document.body.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('cancel')?.length).toBe(1)
    wrapper.unmount()
  })

  it('stays open and sends nothing while saving', async () => {
    const wrapper = mountDialog({ saving: true })
    await flushPromises()

    document.body.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    button('note-save').click()
    await flushPromises()

    expect(wrapper.emitted('cancel')).toBeUndefined()
    expect(wrapper.emitted('save')).toBeUndefined()
    wrapper.unmount()
  })

  it('hands notebooks and tags chosen for a new note to the save', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    button('organizer-notebook').click()
    await flushPromises()
    const tagInput = document.body.querySelector<HTMLInputElement>('[data-testid="organizer-tag-input"]')!
    tagInput.value = 'foreshadowing'
    tagInput.dispatchEvent(new Event('input'))
    tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    button('note-save').click()

    // The existing spelling of the tag is reused.
    expect(wrapper.emitted('save')?.[0]).toEqual(['initial note', { notebookIds: [4], tags: ['Foreshadowing'] }])
    wrapper.unmount()
  })

  it('keeps unsaved text on this device and restores it next time', async () => {
    const first = mountDialog({ modelValue: '', draftKey: 'draft:test' })
    await flushPromises()
    type('half a thought')
    await flushPromises()
    first.unmount()

    expect(localStorage.getItem('draft:test')).toBe('half a thought')

    const second = mountDialog({ modelValue: '', draftKey: 'draft:test' })
    await flushPromises()
    expect(second.emitted('update:modelValue')?.[0]).toEqual(['half a thought'])
    expect(status()).toContain('Restored')

    // Saving forgets the local copy once the dialog closes.
    button('note-save').click()
    second.unmount()
    expect(localStorage.getItem('draft:test')).toBeNull()
  })

  it('autosaves the note of an existing highlight and shows when it is saved', async () => {
    vi.useFakeTimers()
    const autosave = vi.fn<(note: string) => Promise<boolean>>().mockResolvedValue(true)
    const wrapper = mountDialog({ annotationId: 12, autosave })
    await flushPromises()

    expect(document.body.querySelectorAll('[data-testid="organizer-notebook"][aria-pressed="true"]')).toHaveLength(1)

    type('first')
    type('first draft')
    await flushPromises()
    expect(status()).toBe('Saving…')
    await vi.advanceTimersByTimeAsync(1300)
    await flushPromises()

    expect(autosave).toHaveBeenCalledTimes(1)
    expect(autosave).toHaveBeenCalledWith('first draft')
    expect(status()).toBe('Saved')
    wrapper.unmount()
  })

  it('says when an autosave failed and retries on request', async () => {
    vi.useFakeTimers()
    const autosave = vi.fn<(note: string) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const wrapper = mountDialog({ annotationId: 12, autosave })
    await flushPromises()

    type('important')
    await vi.advanceTimersByTimeAsync(1300)
    await flushPromises()
    expect(status()).toContain('Not saved.')

    buttonNamed('Retry').click()
    await flushPromises()
    expect(autosave).toHaveBeenLastCalledWith('important')
    expect(status()).toBe('Saved')
    wrapper.unmount()
  })

  it('files an existing highlight straight away when a notebook is toggled', async () => {
    const wrapper = mountDialog({ annotationId: 12, autosave: vi.fn<(note: string) => Promise<boolean>>().mockResolvedValue(true) })
    await flushPromises()

    button('organizer-notebook').click()
    await flushPromises()

    const put = apiMock.mock.calls.find(([path, init]) => path === '/api/v1/note-links' && init?.method === 'PUT')
    expect(JSON.parse(String(put![1]!.body))).toEqual({ annotationId: 12, notebookIds: [], tags: ['Foreshadowing'] })
    wrapper.unmount()
  })
})
