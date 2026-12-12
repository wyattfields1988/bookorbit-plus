import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { EPUB_READER_DEFAULTS, type ReaderSettings } from '@bookorbit/types'

const forcedColors = ref(false)
vi.mock('@vueuse/core', () => ({ useMediaQuery: () => forcedColors }))

import { useReaderMode } from '../useReaderMode'

function setup(overrides: Partial<typeof EPUB_READER_DEFAULTS> = {}) {
  const effective = ref({ ...EPUB_READER_DEFAULTS, ...overrides } as ReaderSettings)
  const updateDefaultSettings = vi.fn<(patch: Partial<ReaderSettings>) => void>((patch) => {
    effective.value = { ...effective.value, ...patch } as ReaderSettings
  })
  const onModeChange = vi.fn<(mode: 'reading' | 'annotation') => void>()
  const onSimpleHighlightsChange = vi.fn<(on: boolean) => void>()
  const mode = useReaderMode({ effective, updateDefaultSettings }, { onModeChange, onSimpleHighlightsChange })
  return { mode, effective, updateDefaultSettings, onModeChange, onSimpleHighlightsChange }
}

describe('useReaderMode', () => {
  it('starts in Reading mode and reports it straight away', () => {
    forcedColors.value = false
    const { mode, onModeChange, onSimpleHighlightsChange } = setup()
    expect(mode.mode.value).toBe('reading')
    expect(mode.isAnnotationMode.value).toBe(false)
    expect(onModeChange).toHaveBeenCalledWith('reading', undefined, expect.anything())
    expect(onSimpleHighlightsChange).toHaveBeenCalledWith(false, undefined, expect.anything())
  })

  it('saves a mode switch as a default for every book', async () => {
    const { mode, updateDefaultSettings, onModeChange } = setup()
    mode.toggleMode()
    await nextTick()
    expect(updateDefaultSettings).toHaveBeenCalledWith({ readerMode: 'annotation' })
    expect(mode.isAnnotationMode.value).toBe(true)
    expect(onModeChange).toHaveBeenLastCalledWith('annotation', 'reading', expect.anything())
  })

  it('does not save when the mode is already the one asked for', () => {
    const { mode, updateDefaultSettings } = setup({ readerMode: 'annotation' })
    mode.setMode('annotation')
    expect(updateDefaultSettings).not.toHaveBeenCalled()
  })

  it('turns Simple highlights on from the setting or the system high-contrast mode', async () => {
    forcedColors.value = false
    const { mode, updateDefaultSettings } = setup()
    mode.setSimpleHighlights(true)
    expect(updateDefaultSettings).toHaveBeenCalledWith({ simpleHighlights: true })
    expect(mode.simpleHighlights.value).toBe(true)

    mode.setSimpleHighlights(false)
    expect(mode.simpleHighlights.value).toBe(false)
    forcedColors.value = true
    await nextTick()
    expect(mode.simpleHighlights.value).toBe(true)
    expect(mode.simpleHighlightsSetting.value).toBe(false)
    forcedColors.value = false
  })
})
