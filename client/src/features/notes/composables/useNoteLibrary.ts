import { computed, ref } from 'vue'

import type {
  StudyNote,
  StudyNoteFeedFacets,
  StudyNoteFeedKind,
  StudyNoteFeedResponse,
  StudyNoteLinks,
  StudyNotebookExportFormat,
  StudyNoteTag,
  StudyNoteTarget,
  StudyNotebook,
  StudyNotebookEntriesResponse,
} from '@bookorbit/types'
import { api } from '@/lib/api'
import { fileNameFromContentDisposition } from '@/lib/download'
import { createUuid } from '@/lib/uuid'

/** Filters of the Notes page; empty ones are left out of the request. */
export interface NoteFeedQuery {
  search?: string
  notebookId?: number | null
  tagId?: number | null
  bookId?: number | null
  authorId?: number | null
  styleId?: number | null
  kind?: StudyNoteFeedKind | null
  passageNotFound?: boolean
  page?: number
}

export function noteFeedSearchParams(query: NoteFeedQuery): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '' || value === false) continue
    params.set(key, String(value))
  }
  return params
}

/** What the note box collects before a new highlight exists: notebook ids and tag names. */
export interface NoteLinkDraft {
  notebookIds: number[]
  tags: string[]
}

export class NoteRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await api(path, init)
  if (!res.ok) {
    let body: unknown = null
    let message = `HTTP ${res.status}`
    try {
      body = await res.json()
      const text = (body as { message?: unknown }).message
      if (typeof text === 'string') message = text
    } catch {
      // Keep the status text.
    }
    throw new NoteRequestError(message, res.status, body)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }
}

function targetQuery(target: StudyNoteTarget): string {
  return target.annotationId !== undefined ? `annotationId=${target.annotationId}` : `noteId=${target.noteId}`
}

// Module-level so the reader's note box, the notebooks pages and the note editor share one copy.
const notebooks = ref<StudyNotebook[]>([])
const tags = ref<StudyNoteTag[]>([])
const loaded = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)
let inFlight: Promise<void> | null = null

async function fetchAll(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const [nextNotebooks, nextTags] = await Promise.all([
      request<StudyNotebook[]>('/api/v1/notebooks?includeDeleted=true'),
      request<StudyNoteTag[]>('/api/v1/note-tags'),
    ])
    notebooks.value = nextNotebooks
    tags.value = nextTags
    loaded.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

function replaceNotebook(next: StudyNotebook) {
  const exists = notebooks.value.some((notebook) => notebook.id === next.id)
  notebooks.value = exists ? notebooks.value.map((notebook) => (notebook.id === next.id ? next : notebook)) : [...notebooks.value, next]
}

export function resetNoteLibrary(): void {
  notebooks.value = []
  tags.value = []
  loaded.value = false
  error.value = null
  inFlight = null
}

export function useNoteLibrary() {
  function ensureLoaded(): Promise<void> {
    if (loaded.value) return Promise.resolve()
    inFlight ??= fetchAll().finally(() => {
      inFlight = null
    })
    return inFlight
  }

  const liveNotebooks = computed(() =>
    notebooks.value.filter((notebook) => !notebook.deletedAt).sort((a, b) => a.sortPosition - b.sortPosition || a.id - b.id),
  )
  const deletedNotebooks = computed(() => notebooks.value.filter((notebook) => notebook.deletedAt))

  // ── Notebooks ─────────────────────────────────────────────

  async function createNotebook(name: string, description = ''): Promise<StudyNotebook> {
    const created = await request<StudyNotebook>('/api/v1/notebooks', jsonInit('POST', { name, description, clientId: createUuid() }))
    replaceNotebook(created)
    return created
  }

  async function updateNotebook(id: number, patch: { name?: string; description?: string }): Promise<void> {
    replaceNotebook(await request<StudyNotebook>(`/api/v1/notebooks/${id}`, jsonInit('PATCH', patch)))
  }

  async function setNotebookDeleted(id: number, deleted: boolean): Promise<void> {
    replaceNotebook(await request<StudyNotebook>(`/api/v1/notebooks/${id}${deleted ? '' : '/restore'}`, jsonInit(deleted ? 'DELETE' : 'POST')))
  }

  async function reorderNotebooks(ids: number[]): Promise<void> {
    await request('/api/v1/notebooks/reorder', jsonInit('POST', { ids }))
    const position = new Map(ids.map((id, index) => [id, index]))
    notebooks.value = notebooks.value.map((notebook) =>
      position.has(notebook.id) ? { ...notebook, sortPosition: position.get(notebook.id)! } : notebook,
    )
  }

  function notebookEntries(id: number, page = 1): Promise<StudyNotebookEntriesResponse> {
    return request<StudyNotebookEntriesResponse>(`/api/v1/notebooks/${id}/entries?page=${page}`)
  }

  async function addToNotebook(id: number, target: StudyNoteTarget): Promise<void> {
    await request(`/api/v1/notebooks/${id}/entries`, jsonInit('POST', target))
  }

  async function removeFromNotebook(id: number, entryId: number): Promise<void> {
    await request(`/api/v1/notebooks/${id}/entries/${entryId}`, jsonInit('DELETE'))
  }

  async function reorderNotebookEntries(id: number, entryIds: number[]): Promise<void> {
    await request(`/api/v1/notebooks/${id}/entries/reorder`, jsonInit('POST', { ids: entryIds }))
  }

  /** Refreshes counts after entries changed somewhere. */
  function refresh(): Promise<void> {
    return fetchAll()
  }

  // ── Tags ──────────────────────────────────────────────────

  async function renameTag(id: number, name: string): Promise<void> {
    const renamed = await request<StudyNoteTag>(`/api/v1/note-tags/${id}`, jsonInit('PATCH', { name }))
    tags.value = tags.value.map((tag) => (tag.id === id ? { ...tag, name: renamed.name } : tag))
  }

  async function deleteTag(id: number): Promise<void> {
    await request(`/api/v1/note-tags/${id}`, jsonInit('DELETE'))
    tags.value = tags.value.filter((tag) => tag.id !== id)
  }

  async function mergeTag(id: number, intoTagId: number): Promise<void> {
    await request(`/api/v1/note-tags/${id}/merge`, jsonInit('POST', { intoTagId }))
    await fetchAll()
  }

  // ── Links of one item ─────────────────────────────────────

  function getLinks(target: StudyNoteTarget): Promise<StudyNoteLinks> {
    return request<StudyNoteLinks>(`/api/v1/note-links?${targetQuery(target)}`)
  }

  async function setLinks(target: StudyNoteTarget, links: Partial<NoteLinkDraft>): Promise<StudyNoteLinks> {
    const saved = await request<StudyNoteLinks>('/api/v1/note-links', jsonInit('PUT', { ...target, ...links }))
    // New tags may have been created; counts changed.
    void fetchAll()
    return saved
  }

  // ── Standalone notes ──────────────────────────────────────

  function listNotes(page = 1): Promise<{ items: StudyNote[]; total: number; page: number; pageSize: number }> {
    return request(`/api/v1/notes?page=${page}`)
  }

  function getNote(id: number): Promise<StudyNote> {
    return request<StudyNote>(`/api/v1/notes/${id}`)
  }

  function createNote(input: { title?: string; body?: string; bookId?: number }): Promise<StudyNote> {
    return request<StudyNote>('/api/v1/notes', jsonInit('POST', { ...input, clientId: createUuid() }))
  }

  function updateNote(id: number, patch: { title?: string; body?: string; bookId?: number | null; baseVersion?: number }): Promise<StudyNote> {
    return request<StudyNote>(`/api/v1/notes/${id}`, jsonInit('PATCH', patch))
  }

  function setNoteDeleted(id: number, deleted: boolean): Promise<StudyNote> {
    return request<StudyNote>(`/api/v1/notes/${id}${deleted ? '' : '/restore'}`, jsonInit(deleted ? 'DELETE' : 'POST'))
  }

  // ── Notes page and export ─────────────────────────────────

  function feed(query: NoteFeedQuery): Promise<StudyNoteFeedResponse> {
    return request<StudyNoteFeedResponse>(`/api/v1/notes/feed?${noteFeedSearchParams(query).toString()}`)
  }

  function feedFacets(): Promise<StudyNoteFeedFacets> {
    return request<StudyNoteFeedFacets>('/api/v1/notes/feed/facets')
  }

  async function exportNotebook(id: number, format: StudyNotebookExportFormat): Promise<{ blob: Blob; filename: string }> {
    const res = await api(`/api/v1/notebooks/${id}/export?format=${format}`)
    if (!res.ok) throw new NoteRequestError(`HTTP ${res.status}`, res.status, null)
    const fallback = `notebook.${format === 'json' ? 'json' : 'md'}`
    return { blob: await res.blob(), filename: fileNameFromContentDisposition(res.headers.get('Content-Disposition'), fallback) }
  }

  return {
    feed,
    feedFacets,
    exportNotebook,
    notebooks,
    tags,
    loaded,
    loading,
    error,
    liveNotebooks,
    deletedNotebooks,
    ensureLoaded,
    refresh,
    createNotebook,
    updateNotebook,
    setNotebookDeleted,
    reorderNotebooks,
    notebookEntries,
    addToNotebook,
    removeFromNotebook,
    reorderNotebookEntries,
    renameTag,
    deleteTag,
    mergeTag,
    getLinks,
    setLinks,
    listNotes,
    getNote,
    createNote,
    updateNote,
    setNoteDeleted,
  }
}
