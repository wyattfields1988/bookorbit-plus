import { onMounted, onUnmounted } from 'vue'

const COVER = 'viewport-fit=cover'

export function withViewportFitCover(content: string): string {
  if (content.includes('viewport-fit=')) return content.replace(/viewport-fit=[^,\s]*/, COVER)
  return content ? `${content}, ${COVER}` : COVER
}

// While a book is open the page extends under the phone's status bar, cut-out and gesture bar so
// the reader can reserve exactly those safe areas itself; every other page keeps the default.
export function useSafeAreaViewport() {
  let previous: string | null = null
  let meta: HTMLMetaElement | null = null

  onMounted(() => {
    meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (!meta) return
    previous = meta.getAttribute('content') ?? ''
    meta.setAttribute('content', withViewportFitCover(previous))
  })

  onUnmounted(() => {
    if (meta && previous !== null) meta.setAttribute('content', previous)
  })
}
