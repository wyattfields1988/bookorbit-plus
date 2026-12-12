import { computed, ref } from 'vue'

import {
  HIGHLIGHT_RECENT_STYLES_LIMIT,
  readDrawableHighlightLayers,
  type HighlightPaletteFile,
  type HighlightPaletteImportResult,
  type HighlightLayer,
  type HighlightPalette,
  type HighlightStyle,
  type HighlightStyleDefinition,
} from '@bookorbit/types'
import { api } from '@/lib/api'
import { createUuid } from '@/lib/uuid'

export type HighlightStyleWithCount = HighlightStyle & { annotationCount?: number }

// Module-level so the reader, its selection popup and the settings page share one copy. Deleted
// styles are kept: highlights that wear one still draw with its full look.
const palettes = ref<HighlightPalette[]>([])
const styles = ref<HighlightStyleWithCount[]>([])
const loaded = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)
let inFlight: Promise<void> | null = null

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await api(path, init)
  if (!res.ok) {
    let message = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as { message?: unknown }
      if (typeof body.message === 'string') message = body.message
    } catch {
      // Keep the status message.
    }
    throw new Error(message)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }
}

async function fetchAll(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const [nextPalettes, nextStyles] = await Promise.all([
      request<HighlightPalette[]>('/api/v1/highlight-palettes?includeDeleted=true'),
      request<HighlightStyleWithCount[]>('/api/v1/highlight-styles?includeDeleted=true'),
    ])
    palettes.value = nextPalettes
    styles.value = nextStyles
    loaded.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to load highlight styles'
  } finally {
    loading.value = false
  }
}

function replaceStyle(next: HighlightStyleWithCount) {
  const exists = styles.value.some((style) => style.id === next.id)
  styles.value = exists ? styles.value.map((style) => (style.id === next.id ? { ...style, ...next } : style)) : [...styles.value, next]
}

function replacePalette(next: HighlightPalette) {
  const exists = palettes.value.some((palette) => palette.id === next.id)
  palettes.value = exists ? palettes.value.map((palette) => (palette.id === next.id ? next : palette)) : [...palettes.value, next]
}

/** Ids of recently applied styles, newest first; loaded from the server, then kept current locally. */
const recentStyleIds = ref<number[]>([])
let recentLoaded = false

export function resetHighlightStyles(): void {
  palettes.value = []
  styles.value = []
  recentStyleIds.value = []
  recentLoaded = false
  loaded.value = false
  error.value = null
  inFlight = null
}

export function useHighlightStyles() {
  /** Loads once per session; concurrent callers share the request. */
  function ensureLoaded(): Promise<void> {
    if (loaded.value) return Promise.resolve()
    inFlight ??= fetchAll().finally(() => {
      inFlight = null
    })
    return inFlight
  }

  function refresh(): Promise<void> {
    return fetchAll()
  }

  const livePalettes = computed(() =>
    palettes.value.filter((palette) => !palette.deletedAt).sort((a, b) => a.sortPosition - b.sortPosition || a.id - b.id),
  )

  /** Styles a reader can apply now: live styles in live palettes, in palette then style order. */
  const applicableStyles = computed(() => {
    const paletteOrder = new Map(livePalettes.value.map((palette, index) => [palette.id, index]))
    return styles.value
      .filter((style) => !style.deletedAt && paletteOrder.has(style.paletteId))
      .sort((a, b) => paletteOrder.get(a.paletteId)! - paletteOrder.get(b.paletteId)! || a.sortPosition - b.sortPosition || a.id - b.id)
  })

  const styleById = computed(() => new Map(styles.value.map((style) => [style.id, style])))

  /** Favourite styles a reader can apply now: numbered ones first (1 to 9), then the rest in order. */
  const favoriteStyles = computed(() =>
    applicableStyles.value.filter((style) => style.isFavorite).sort((a, b) => (a.shortcut ?? 99) - (b.shortcut ?? 99)),
  )

  const recentStyles = computed(() => {
    const live = new Map(applicableStyles.value.map((style) => [style.id, style]))
    return recentStyleIds.value.map((id) => live.get(id)).filter((style): style is HighlightStyleWithCount => style !== undefined)
  })

  function styleForShortcut(key: number): HighlightStyleWithCount | null {
    return applicableStyles.value.find((style) => style.shortcut === key) ?? null
  }

  async function loadRecent(): Promise<void> {
    if (recentLoaded) return
    recentLoaded = true
    try {
      recentStyleIds.value = await request<number[]>('/api/v1/highlight-styles/recent')
    } catch {
      recentLoaded = false
    }
  }

  /** Moves a style to the front of the recent list after it is applied. */
  function markUsed(id: number): void {
    recentStyleIds.value = [id, ...recentStyleIds.value.filter((existing) => existing !== id)].slice(0, HIGHLIGHT_RECENT_STYLES_LIMIT)
  }

  async function setFavorite(id: number, isFavorite: boolean): Promise<void> {
    await updateStyle(id, { isFavorite })
  }

  /** Gives a style a number key; the server takes the key away from any other style, so reload. */
  async function setShortcut(id: number, shortcut: number | null): Promise<void> {
    await updateStyle(id, { shortcut })
    if (shortcut !== null) await fetchAll()
  }

  function exportPalette(id: number): Promise<HighlightPaletteFile> {
    return request<HighlightPaletteFile>(`/api/v1/highlight-palettes/${id}/export`)
  }

  async function importPalette(file: unknown): Promise<HighlightPaletteImportResult> {
    const result = await request<HighlightPaletteImportResult>(
      '/api/v1/highlight-palettes/import',
      jsonInit('POST', { file, clientId: createUuid() }),
    )
    await fetchAll()
    return result
  }

  /** The drawable layers for a highlight's style, or null to draw it the classic way. */
  function layersFor(styleId: number | null | undefined): HighlightLayer[] | null {
    if (styleId == null) return null
    const style = styleById.value.get(styleId)
    if (!style) return null
    const layers = readDrawableHighlightLayers(style.definition)
    return layers.length > 0 ? layers : null
  }

  async function createStarterPalette(): Promise<void> {
    await request('/api/v1/highlight-palettes/starter', jsonInit('POST'))
    await fetchAll()
  }

  async function createPalette(name: string): Promise<HighlightPalette> {
    const created = await request<HighlightPalette>('/api/v1/highlight-palettes', jsonInit('POST', { name, clientId: createUuid() }))
    replacePalette(created)
    return created
  }

  async function renamePalette(id: number, name: string): Promise<void> {
    replacePalette(await request<HighlightPalette>(`/api/v1/highlight-palettes/${id}`, jsonInit('PATCH', { name })))
  }

  async function setPaletteDeleted(id: number, deleted: boolean): Promise<void> {
    await request(`/api/v1/highlight-palettes/${id}${deleted ? '' : '/restore'}`, jsonInit(deleted ? 'DELETE' : 'POST'))
    // Its styles were deleted or restored with it.
    await fetchAll()
  }

  async function createStyle(paletteId: number, name: string, definition: HighlightStyleDefinition): Promise<HighlightStyle> {
    const created = await request<HighlightStyle>(
      '/api/v1/highlight-styles',
      jsonInit('POST', { paletteId, name, definition, clientId: createUuid() }),
    )
    replaceStyle({ ...created, annotationCount: 0 })
    return created
  }

  async function updateStyle(
    id: number,
    patch: { name?: string; definition?: HighlightStyleDefinition; paletteId?: number; isFavorite?: boolean; shortcut?: number | null },
  ): Promise<HighlightStyle> {
    const updated = await request<HighlightStyle>(`/api/v1/highlight-styles/${id}`, jsonInit('PATCH', patch))
    replaceStyle(updated)
    return updated
  }

  async function setStyleDeleted(id: number, deleted: boolean): Promise<void> {
    replaceStyle(await request<HighlightStyle>(`/api/v1/highlight-styles/${id}${deleted ? '' : '/restore'}`, jsonInit(deleted ? 'DELETE' : 'POST')))
  }

  async function reorderStyles(paletteId: number, styleIds: number[]): Promise<void> {
    await request('/api/v1/highlight-styles/reorder', jsonInit('POST', { paletteId, styleIds }))
    const position = new Map(styleIds.map((id, index) => [id, index]))
    styles.value = styles.value.map((style) => (position.has(style.id) ? { ...style, sortPosition: position.get(style.id)! } : style))
  }

  async function duplicateStyle(id: number, name: string): Promise<HighlightStyle> {
    const created = await request<HighlightStyle>(`/api/v1/highlight-styles/${id}/duplicate`, jsonInit('POST', { name, clientId: createUuid() }))
    replaceStyle({ ...created, annotationCount: 0 })
    return created
  }

  async function duplicatePalette(id: number, name: string): Promise<void> {
    await request(`/api/v1/highlight-palettes/${id}/duplicate`, jsonInit('POST', { name, clientId: createUuid() }))
    await fetchAll()
  }

  async function reorderPalettes(paletteIds: number[]): Promise<void> {
    await request('/api/v1/highlight-palettes/reorder', jsonInit('POST', { paletteIds }))
    const position = new Map(paletteIds.map((id, index) => [id, index]))
    palettes.value = palettes.value.map((palette) => (position.has(palette.id) ? { ...palette, sortPosition: position.get(palette.id)! } : palette))
  }

  return {
    palettes,
    styles,
    loaded,
    loading,
    error,
    livePalettes,
    applicableStyles,
    styleById,
    ensureLoaded,
    refresh,
    layersFor,
    createStarterPalette,
    createPalette,
    renamePalette,
    setPaletteDeleted,
    createStyle,
    updateStyle,
    setStyleDeleted,
    reorderStyles,
    duplicateStyle,
    duplicatePalette,
    reorderPalettes,
    favoriteStyles,
    recentStyles,
    styleForShortcut,
    loadRecent,
    markUsed,
    setFavorite,
    setShortcut,
    exportPalette,
    importPalette,
  }
}
