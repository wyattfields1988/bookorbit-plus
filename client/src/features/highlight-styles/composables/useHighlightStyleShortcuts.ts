import { onBeforeUnmount, watch, type Ref } from 'vue'

import { useHighlightStyles, type HighlightStyleWithCount } from './useHighlightStyles'

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * While `active` is true (text is selected and its popup is open), the keys 1 to 9 apply the
 * favourite style with that shortcut. Ignored while typing and when a modifier key is held, so it
 * never steals ordinary input or browser shortcuts.
 */
export function useHighlightStyleShortcuts(active: Ref<boolean>, onApply: (style: HighlightStyleWithCount) => void) {
  const store = useHighlightStyles()

  function onKeydown(event: KeyboardEvent) {
    if (!active.value || event.defaultPrevented || event.repeat) return
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (!/^[1-9]$/.test(event.key)) return
    const target = (event.composedPath?.()[0] ?? event.target) as HTMLElement | null
    if (target && (TYPING_TAGS.has(target.tagName) || target.isContentEditable)) return
    const style = store.styleForShortcut(Number(event.key))
    if (!style) return
    event.preventDefault()
    event.stopPropagation()
    onApply(style)
  }

  watch(
    active,
    (isActive) => {
      if (isActive) void store.ensureLoaded()
    },
    { immediate: true },
  )

  document.addEventListener('keydown', onKeydown)
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
}
