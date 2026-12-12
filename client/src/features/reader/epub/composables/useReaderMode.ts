import { computed, watch, type Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import type { EpubReaderSettings, ReaderMode, ReaderSettings } from '@bookorbit/types'

interface ModeSettingsSource {
  effective: Ref<ReaderSettings>
  updateDefaultSettings: (patch: Partial<ReaderSettings>) => void
}

interface ReaderModeHooks {
  onModeChange: (mode: ReaderMode) => void
  onSimpleHighlightsChange: (on: boolean) => void
}

// The mode and Simple highlights are saved as reader defaults, so they apply to every book and,
// with "Sync reader preferences" on, follow the account to other devices.
export function useReaderMode(settings: ModeSettingsSource, hooks: ReaderModeHooks) {
  const forcedColors = useMediaQuery('(forced-colors: active)')

  const mode = computed<ReaderMode>(() => (settings.effective.value as EpubReaderSettings).readerMode ?? 'reading')
  const isAnnotationMode = computed(() => mode.value === 'annotation')
  const simpleHighlightsSetting = computed(() => (settings.effective.value as EpubReaderSettings).simpleHighlights === true)
  /** High-contrast mode always gets plain marks, whatever the setting says. */
  const simpleHighlights = computed(() => simpleHighlightsSetting.value || forcedColors.value)

  function setMode(next: ReaderMode) {
    if (next === mode.value) return
    settings.updateDefaultSettings({ readerMode: next } as Partial<ReaderSettings>)
  }

  function toggleMode() {
    setMode(isAnnotationMode.value ? 'reading' : 'annotation')
  }

  function setSimpleHighlights(on: boolean) {
    settings.updateDefaultSettings({ simpleHighlights: on } as Partial<ReaderSettings>)
  }

  watch(mode, hooks.onModeChange, { immediate: true })
  watch(simpleHighlights, hooks.onSimpleHighlightsChange, { immediate: true })

  return { mode, isAnnotationMode, simpleHighlights, simpleHighlightsSetting, forcedColors, setMode, toggleMode, setSimpleHighlights }
}
