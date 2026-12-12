<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronsLeft, ChevronsRight, FileText, Pencil } from '@lucide/vue'
import type { StudyNotebookRef } from '@bookorbit/types'
import type { Annotation } from '../composables/useAnnotations'
import { getCfiSortKey } from '../utils'
import HighlightStyleChips from '@/features/highlight-styles/components/HighlightStyleChips.vue'
import { useHighlightStyles, type HighlightStyleWithCount } from '@/features/highlight-styles/composables/useHighlightStyles'
import { useNoteLibrary } from '@/features/notes/composables/useNoteLibrary'

const FEED_PAGE_LIMIT = 20

const props = withDefaults(
  defineProps<{
    annotations: Annotation[]
    bookId: number
    currentChapterIndex: number | null
    focusedAnnotationId: number | null
    canApplyStyle: boolean
    collapsed: boolean
    /** Bumped by the reader after a note or highlight changes, so filing info is reloaded. */
    refreshKey?: number
    navigationLocked?: boolean
    /** docked beside the text on wide screens, or inside the phone drawer (no collapse control). */
    variant?: 'docked' | 'sheet'
  }>(),
  { refreshKey: 0, navigationLocked: false, variant: 'docked' },
)

const emit = defineEmits<{
  navigate: [cfi: string]
  editNote: [annotation: Annotation]
  applyStyle: [style: HighlightStyleWithCount]
  toggleCollapsed: []
}>()

const { t } = useI18n()
const highlightStyles = useHighlightStyles()
const noteLibrary = useNoteLibrary()

type Scope = 'chapter' | 'book'
const scope = ref<Scope>('chapter')
const notebookFilter = ref<number | 'all'>('all')
const notebooksByAnnotation = ref(new Map<number, StudyNotebookRef[]>())
const listEl = ref<HTMLElement | null>(null)

// Highlights made in the web reader carry no chapter number; the CFI's spine step gives it
// (`/6/4!` is the second spine item, index 1).
function chapterOf(ann: Annotation & { cfi: string }): number | null {
  if (ann.chapterIndex !== null && ann.chapterIndex !== undefined) return ann.chapterIndex
  const match = /^epubcfi\(\/6\/(\d+)/.exec(ann.cfi)
  return match ? Number(match[1]) / 2 - 1 : null
}

const located = computed(() => props.annotations.filter((ann): ann is Annotation & { cfi: string } => !!ann.cfi))

const visible = computed(() => {
  const rows = located.value.filter((ann) => {
    if (scope.value === 'chapter' && props.currentChapterIndex !== null && chapterOf(ann) !== props.currentChapterIndex) return false
    if (notebookFilter.value !== 'all') {
      const filed = notebooksByAnnotation.value.get(ann.id) ?? []
      if (!filed.some((nb) => nb.id === notebookFilter.value)) return false
    }
    return true
  })
  return rows.sort((a, b) => {
    const ka = getCfiSortKey(a.cfi)
    const kb = getCfiSortKey(b.cfi)
    if (ka === null || kb === null) return 0
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
})

function styleLabel(ann: Annotation): string {
  const style = ann.styleId != null ? highlightStyles.styleById.value.get(ann.styleId) : undefined
  return style?.name ?? t('reader.notesPanel.plainHighlight')
}

function swatch(ann: Annotation): string {
  const style = ann.styleId != null ? highlightStyles.styleById.value.get(ann.styleId) : undefined
  return style?.fallbackColor ?? ann.color
}

function notebooksFor(ann: Annotation): StudyNotebookRef[] {
  return notebooksByAnnotation.value.get(ann.id) ?? []
}

async function loadFiling() {
  const next = new Map<number, StudyNotebookRef[]>()
  try {
    for (let page = 1; page <= FEED_PAGE_LIMIT; page++) {
      const res = await noteLibrary.feed({ bookId: props.bookId, kind: 'highlight', page })
      for (const item of res.items) {
        if (item.kind === 'highlight' && item.notebooks.length > 0) next.set(item.annotation.id, item.notebooks)
      }
      if (page * res.pageSize >= res.total) break
    }
  } catch {
    return
  }
  notebooksByAnnotation.value = next
}

function handleNavigate(ann: Annotation & { cfi: string }) {
  if (props.navigationLocked) return
  emit('navigate', ann.cfi)
}

function handleEdit(ann: Annotation) {
  emit('editNote', ann)
}

function handleApply(style: HighlightStyleWithCount) {
  emit('applyStyle', style)
}

function handleToggle() {
  emit('toggleCollapsed')
}

function setScope(next: Scope) {
  scope.value = next
}

function handleChapterScope() {
  setScope('chapter')
}

function handleBookScope() {
  setScope('book')
}

// Selecting a highlight in the text brings its note into view here.
watch(
  () => props.focusedAnnotationId,
  async (id) => {
    if (id === null) return
    if (!visible.value.some((ann) => ann.id === id)) {
      scope.value = 'book'
      notebookFilter.value = 'all'
    }
    await nextTick()
    listEl.value?.querySelector<HTMLElement>(`[data-note-row="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  },
)

watch(() => props.refreshKey, loadFiling)

onMounted(() => {
  void highlightStyles.ensureLoaded()
  void noteLibrary.ensureLoaded()
  void loadFiling()
})
</script>

<template>
  <aside
    data-reader-notes-panel
    class="flex h-full flex-col bg-card text-card-foreground"
    :class="variant === 'docked' ? 'border-l border-border' : ''"
    :aria-label="t('reader.notesPanel.title')"
  >
    <div v-if="collapsed && variant === 'docked'" class="flex h-full flex-col items-center gap-3 py-3">
      <button
        type="button"
        class="viewer-btn"
        :aria-label="t('reader.notesPanel.expand')"
        :title="t('reader.notesPanel.expand')"
        aria-expanded="false"
        @click="handleToggle"
      >
        <ChevronsLeft :size="16" />
      </button>
      <FileText :size="16" class="text-muted-foreground" aria-hidden="true" />
      <span class="text-xs tabular-nums text-muted-foreground">{{ visible.length }}</span>
    </div>

    <template v-else>
      <div class="flex items-center gap-2 border-b border-border px-3 py-2">
        <h2 class="flex-1 truncate text-sm font-semibold">{{ t('reader.notesPanel.title') }}</h2>
        <button
          v-if="variant === 'docked'"
          type="button"
          class="viewer-btn"
          :aria-label="t('reader.notesPanel.collapse')"
          :title="t('reader.notesPanel.collapse')"
          aria-expanded="true"
          @click="handleToggle"
        >
          <ChevronsRight :size="16" />
        </button>
      </div>

      <div class="space-y-2 border-b border-border px-3 py-2">
        <fieldset :disabled="!canApplyStyle" :class="canApplyStyle ? '' : 'opacity-60'">
          <legend class="sr-only">{{ t('reader.notesPanel.applyStyle') }}</legend>
          <HighlightStyleChips @apply="handleApply" />
        </fieldset>
        <p v-if="!canApplyStyle" class="text-[11px] text-muted-foreground">{{ t('reader.notesPanel.applyHint') }}</p>

        <div class="flex gap-1" role="group" :aria-label="t('reader.notesPanel.scope')">
          <button
            type="button"
            class="flex-1 rounded-md border px-2 py-1 text-xs"
            :class="scope === 'chapter' ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:bg-muted'"
            :aria-pressed="scope === 'chapter'"
            @click="handleChapterScope"
          >
            {{ t('reader.notesPanel.thisChapter') }}
          </button>
          <button
            type="button"
            class="flex-1 rounded-md border px-2 py-1 text-xs"
            :class="scope === 'book' ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:bg-muted'"
            :aria-pressed="scope === 'book'"
            @click="handleBookScope"
          >
            {{ t('reader.notesPanel.wholeBook') }}
          </button>
        </div>

        <select
          v-model="notebookFilter"
          class="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-muted-foreground outline-none focus:border-primary"
          :aria-label="t('reader.notesPanel.notebook')"
        >
          <option value="all">{{ t('reader.notesPanel.allNotebooks') }}</option>
          <option v-for="nb in noteLibrary.liveNotebooks.value" :key="nb.id" :value="nb.id">{{ nb.name }}</option>
        </select>
      </div>

      <div ref="listEl" class="flex-1 overflow-y-auto">
        <p v-if="visible.length === 0" class="px-4 py-8 text-center text-sm text-muted-foreground">
          {{ scope === 'chapter' ? t('reader.notesPanel.emptyChapter') : t('reader.notesPanel.empty') }}
        </p>
        <ul v-else class="divide-y divide-border">
          <li
            v-for="ann in visible"
            :key="ann.id"
            :data-note-row="ann.id"
            class="px-3 py-2.5"
            :class="ann.id === focusedAnnotationId ? 'bg-primary/10 ring-1 ring-inset ring-primary/30' : ''"
          >
            <button type="button" class="block w-full text-left" @click="handleNavigate(ann)">
              <span class="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: swatch(ann) }" aria-hidden="true" />
                <span class="truncate">{{ styleLabel(ann) }}</span>
              </span>
              <span class="mt-1 block text-[13px] leading-relaxed line-clamp-3 whitespace-pre-line">{{ ann.text }}</span>
              <span v-if="ann.note" class="mt-1 block text-xs text-muted-foreground line-clamp-4 whitespace-pre-line">{{ ann.note }}</span>
            </button>
            <div class="mt-1.5 flex flex-wrap items-center gap-1">
              <span
                v-for="nb in notebooksFor(ann)"
                :key="nb.id"
                class="rounded-full border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
                :title="t('reader.notesPanel.filedIn', { name: nb.name })"
              >
                {{ nb.name }}
              </span>
              <button
                type="button"
                class="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                @click="handleEdit(ann)"
              >
                <Pencil :size="11" aria-hidden="true" />
                {{ ann.note ? t('reader.notesPanel.editNote') : t('reader.notesPanel.addNote') }}
              </button>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </aside>
</template>
