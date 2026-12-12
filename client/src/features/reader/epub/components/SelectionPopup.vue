<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { clampToViewport, placeVertically } from '../../shared/lib/clamp-to-viewport'
import { useI18n } from 'vue-i18n'
import { BookA, Check, Copy, FileText, Headphones, Highlighter, Languages, Search, Trash2 } from '@lucide/vue'
import { ANNOTATION_HIGHLIGHT_COLORS } from '@bookorbit/types'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { copyToClipboard } from '@/lib/clipboard'
import HighlightStyleChips from '@/features/highlight-styles/components/HighlightStyleChips.vue'
import { useHighlightStyles, type HighlightStyleWithCount } from '@/features/highlight-styles/composables/useHighlightStyles'
import { useHighlightStyleShortcuts } from '@/features/highlight-styles/composables/useHighlightStyleShortcuts'

const { t } = useI18n()

const props = defineProps<{
  visible: boolean
  /** anchorTop/anchorBottom are the selection's edges; with them the toolbar picks a side that fits. */
  position: { x: number; y: number; anchorTop?: number; anchorBottom?: number }
  showBelow: boolean
  selectedText: string
  overlappingAnnotationId: number | null
  isTtsAvailable: boolean
  /** Annotation mode: open with the style chips already showing. */
  stylesOpen?: boolean
}>()

const emit = defineEmits<{
  copy: []
  highlight: [color: string, style: string, styleId?: number]
  search: []
  translate: []
  define: []
  note: []
  deleteAnnotation: [id: number]
  dismiss: []
  readFromHere: []
}>()

const showColorPicker = ref(false)

// The toolbar is centred on the selection but slides inward near the screen edges, so it is never
// cut off. Its width is capped to the screen in the template, and its buttons wrap if they must.
const popupEl = ref<HTMLElement | null>(null)
const { width: popupWidth, height: popupHeight } = useElementSize(popupEl, undefined, { box: 'border-box' })
const popupLeft = computed(() => clampToViewport(props.position.x, popupWidth.value, window.innerWidth))

// Above or below is decided from the toolbar's real height, so a tall toolbar (style chips open, or
// two rows of buttons on a phone) never runs off the top or bottom of the screen.
const popupStyle = computed(() => {
  const { anchorTop, anchorBottom, y } = props.position
  // Measured out of sight first, so it never flashes in the wrong place.
  if (anchorTop !== undefined && anchorBottom !== undefined && popupHeight.value === 0) {
    return { left: `${popupLeft.value}px`, top: '0px', transform: 'translateX(-50%)', visibility: 'hidden' as const }
  }
  if (anchorTop === undefined || anchorBottom === undefined) {
    return { left: `${popupLeft.value}px`, top: `${y}px`, transform: props.showBelow ? 'translateX(-50%)' : 'translateX(-50%) translateY(-100%)' }
  }
  const top = placeVertically(anchorTop, anchorBottom, popupHeight.value, window.innerHeight)
  return { left: `${popupLeft.value}px`, top: `${top}px`, transform: 'translateX(-50%)' }
})

watch(
  () => props.visible,
  (visible) => {
    if (visible) showColorPicker.value = props.stylesOpen === true
  },
)
const copied = ref(false)

const colors = ANNOTATION_HIGHLIGHT_COLORS

// the user's reusable styles, offered first. Their fallback colour and style travel with
// them so the highlight still has a valid plain look for devices.
// Keys 1 to 9 apply the matching favourite while the popup is open.
const highlightStyles = useHighlightStyles()

function applyStyle(style: HighlightStyleWithCount) {
  emit('highlight', style.fallbackColor, style.fallbackStyle, style.id)
  highlightStyles.markUsed(style.id)
  showColorPicker.value = false
}

useHighlightStyleShortcuts(
  computed(() => props.visible),
  applyStyle,
)

const styles = [
  { id: 'highlight', label: 'H', nameKey: 'reader.selection.styles.highlight' },
  { id: 'underline', label: 'U', nameKey: 'reader.selection.styles.underline' },
  { id: 'strikethrough', label: 'S', nameKey: 'reader.selection.styles.strikethrough' },
  { id: 'squiggly', label: '~', nameKey: 'reader.selection.styles.squiggly' },
]

const selectedColor = ref('#FACC15')
const selectedStyle = ref('highlight')

function onHighlightClick() {
  if (showColorPicker.value) {
    emit('highlight', selectedColor.value, selectedStyle.value)
    showColorPicker.value = false
  } else {
    showColorPicker.value = true
  }
}

function applyHighlight(color: string, style: string) {
  selectedColor.value = color
  selectedStyle.value = style
  emit('highlight', color, style)
  showColorPicker.value = false
}

async function onCopy() {
  const didCopy = await copyToClipboard(props.selectedText)
  if (!didCopy) return

  copied.value = true
  await new Promise((resolve) => setTimeout(resolve, 1500))
  copied.value = false
  emit('copy')
}
</script>

<template>
  <Teleport to="body">
    <template v-if="visible">
      <div class="fixed inset-0 z-[59]" @click="emit('dismiss')" />
      <div ref="popupEl" class="fixed z-[60] w-max max-w-[calc(100vw-1rem)] select-none" data-reader-touch :style="popupStyle" @mousedown.stop>
        <div
          class="bg-card text-card-foreground rounded-lg shadow-xl border border-border p-1.5 flex flex-col gap-1 max-h-[calc(100dvh-1rem)] overflow-y-auto"
        >
          <div class="flex flex-wrap justify-center gap-1">
            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors"
                  :class="copied ? 'text-green-500' : 'text-muted-foreground hover:text-foreground'"
                  :aria-label="copied ? t('reader.selection.copied') : t('reader.selection.copy')"
                  @click="onCopy"
                >
                  <Check v-if="copied" :size="15" />
                  <Copy v-else :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ copied ? t('reader.selection.copied') : t('reader.selection.copy') }}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors"
                  :class="showColorPicker ? 'bg-yellow-100 text-yellow-600' : 'text-muted-foreground hover:text-foreground'"
                  :aria-label="t('reader.selection.highlight')"
                  @click="onHighlightClick"
                >
                  <Highlighter :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.selection.highlight') }}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                  :aria-label="t('common.search')"
                  @click="emit('search')"
                >
                  <Search :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('common.search') }}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                  :aria-label="t('reader.selection.translate')"
                  @click="emit('translate')"
                >
                  <Languages :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.selection.translate') }}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                  :aria-label="t('reader.selection.define')"
                  @click="emit('define')"
                >
                  <BookA :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.selection.define') }}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                  :aria-label="t('reader.note.title')"
                  @click="emit('note')"
                >
                  <FileText :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.note.title') }}</TooltipContent>
            </Tooltip>

            <Tooltip v-if="overlappingAnnotationId !== null">
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-destructive hover:text-destructive"
                  :aria-label="t('reader.selection.deleteAnnotation')"
                  @click="emit('deleteAnnotation', overlappingAnnotationId!)"
                >
                  <Trash2 :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.selection.deleteAnnotation') }}</TooltipContent>
            </Tooltip>

            <Tooltip v-if="isTtsAvailable">
              <TooltipTrigger as-child>
                <button
                  class="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                  :aria-label="t('reader.selection.readFromHere')"
                  @click="emit('readFromHere')"
                >
                  <Headphones :size="15" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{{ t('reader.selection.readFromHere') }}</TooltipContent>
            </Tooltip>
          </div>

          <div v-if="showColorPicker" class="border-t border-border pt-1.5 space-y-1.5">
            <HighlightStyleChips @apply="applyStyle" />
            <div class="flex gap-1 px-0.5">
              <button
                v-for="c in colors"
                :key="c.hex"
                class="w-6 h-6 rounded-full border-2 transition-all hover:scale-110"
                :class="selectedColor === c.hex ? 'border-foreground scale-110' : 'border-transparent'"
                :style="{ background: c.hex }"
                :title="c.label"
                @click="selectedColor = c.hex"
              >
                <span class="sr-only">{{ c.label }}</span>
              </button>
            </div>
            <div class="flex gap-1 px-0.5">
              <button
                v-for="s in styles"
                :key="s.id"
                class="w-6 h-6 rounded-xs text-xs font-bold transition-colors border"
                :class="
                  selectedStyle === s.id ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted text-muted-foreground'
                "
                :aria-label="t('reader.selection.style', { style: t(s.nameKey) })"
                :aria-pressed="selectedStyle === s.id"
                @click="selectedStyle = s.id"
              >
                {{ s.label }}
              </button>
              <button
                class="flex-1 ml-1 px-2 py-0.5 rounded-xs text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                @click="applyHighlight(selectedColor, selectedStyle)"
              >
                {{ t('reader.selection.apply') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </Teleport>
</template>
