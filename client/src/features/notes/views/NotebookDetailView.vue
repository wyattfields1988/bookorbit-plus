<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Download, FilePlus2, Pencil, X } from '@lucide/vue'
import { toast } from 'vue-sonner'

import {
  STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH,
  STUDY_NOTEBOOK_NAME_MAX_LENGTH,
  type StudyNotebookEntry,
  type StudyNotebookExportFormat,
} from '@bookorbit/types'
import { annotationReaderRoute } from '@/features/annotations/lib/annotation-reader-route'
import { useHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import { triggerBlobDownload } from '@/lib/download'
import NoteCard from '../components/NoteCard.vue'
import { useNoteLibrary } from '../composables/useNoteLibrary'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const library = useNoteLibrary()
const highlightStyles = useHighlightStyles()

const notebookId = computed(() => Number(route.params.notebookId))
const notebook = computed(() => library.notebooks.value.find((candidate) => candidate.id === notebookId.value) ?? null)
const entries = ref<StudyNotebookEntry[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadFailed = ref(false)
const busy = ref(false)

const hasMore = computed(() => entries.value.length < total.value)

async function loadPage(nextPage: number) {
  loading.value = true
  loadFailed.value = false
  try {
    const response = await library.notebookEntries(notebookId.value, nextPage)
    entries.value = nextPage === 1 ? response.items : [...entries.value, ...response.items]
    total.value = response.total
    page.value = nextPage
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void library.ensureLoaded()
  void highlightStyles.ensureLoaded()
})

watch(notebookId, () => void loadPage(1), { immediate: true })

function handleLoadMore() {
  void loadPage(page.value + 1)
}

function handleRetry() {
  void loadPage(1)
}

async function run(work: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try {
    await work()
  } catch {
    toast.error(t('notes.saveFailed'))
  } finally {
    busy.value = false
  }
}

function rename(event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (!notebook.value || !name || name === notebook.value.name) {
    input.value = notebook.value?.name ?? ''
    return
  }
  void run(() => library.updateNotebook(notebookId.value, { name }))
}

function describe(event: Event) {
  const description = (event.target as HTMLTextAreaElement).value.trim()
  if (description === (notebook.value?.description ?? '')) return
  void run(() => library.updateNotebook(notebookId.value, { description }))
}

function newNoteHere() {
  void run(async () => {
    const note = await library.createNote({})
    await library.addToNotebook(notebookId.value, { noteId: note.id })
    await router.push({ name: 'note-editor', params: { noteId: note.id } })
  })
}

function removeEntry(entry: StudyNotebookEntry) {
  void run(async () => {
    await library.removeFromNotebook(notebookId.value, entry.id)
    entries.value = entries.value.filter((candidate) => candidate.id !== entry.id)
    total.value = Math.max(0, total.value - 1)
    void library.refresh()
  })
}

function moveEntry(entry: StudyNotebookEntry, delta: -1 | 1) {
  const ordered = [...entries.value]
  const index = ordered.findIndex((candidate) => candidate.id === entry.id)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ordered.length) return
  ;[ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!]
  void run(async () => {
    // Only the loaded entries are renumbered; the rest keep their places after them.
    await library.reorderNotebookEntries(
      notebookId.value,
      ordered.map((candidate) => candidate.id),
    )
    entries.value = ordered
  })
}

function moveEntryUp(entry: StudyNotebookEntry) {
  moveEntry(entry, -1)
}

function moveEntryDown(entry: StudyNotebookEntry) {
  moveEntry(entry, 1)
}

function readerRoute(entry: StudyNotebookEntry) {
  return entry.kind === 'highlight' ? annotationReaderRoute(entry.annotation) : null
}

function exportAs(format: StudyNotebookExportFormat) {
  void run(async () => {
    const file = await library.exportNotebook(notebookId.value, format)
    triggerBlobDownload(file.blob, file.filename)
  })
}

function exportMarkdown() {
  exportAs('md')
}

function exportJson() {
  exportAs('json')
}

function entryKey(entry: StudyNotebookEntry) {
  return entry.id
}

const iconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const outlineButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6" data-testid="notebook-detail">
    <RouterLink :to="{ name: 'notebooks' }" class="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft :size="14" aria-hidden="true" />
      {{ t('notes.notebooks.back') }}
    </RouterLink>

    <template v-if="notebook">
      <header class="flex flex-col gap-2">
        <input
          :value="notebook.name"
          type="text"
          :maxlength="STUDY_NOTEBOOK_NAME_MAX_LENGTH"
          :aria-label="t('notes.notebooks.name')"
          class="rounded-md border border-transparent bg-transparent px-1 font-serif text-2xl font-semibold text-foreground hover:border-input focus:border-input focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="notebook-name"
          @change="rename"
        />
        <textarea
          :value="notebook.description"
          rows="2"
          :maxlength="STUDY_NOTEBOOK_DESCRIPTION_MAX_LENGTH"
          :placeholder="t('notes.notebooks.descriptionPlaceholder')"
          :aria-label="t('notes.notebooks.descriptionLabel')"
          class="resize-y rounded-md border border-transparent bg-transparent px-1 text-sm text-muted-foreground hover:border-input focus:border-input focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @change="describe"
        />
        <div class="flex flex-wrap gap-2">
          <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="new-note-here" @click="newNoteHere">
            <FilePlus2 :size="14" />
            {{ t('notes.notebooks.newNoteHere') }}
          </button>
          <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="export-markdown" @click="exportMarkdown">
            <Download :size="14" />
            {{ t('notes.notebooks.exportMarkdown') }}
          </button>
          <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="export-json" @click="exportJson">
            <Download :size="14" />
            {{ t('notes.notebooks.exportJson') }}
          </button>
        </div>
      </header>

      <div v-if="loadFailed" class="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
        <span class="text-destructive">{{ t('notes.loadFailed') }}</span>
        <button type="button" :class="outlineButtonClass" @click="handleRetry">{{ t('notes.retry') }}</button>
      </div>

      <p
        v-else-if="!loading && entries.length === 0"
        class="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground"
      >
        {{ t('notes.notebooks.emptyNotebook') }}
      </p>

      <ol class="flex flex-col gap-3">
        <li
          v-for="(entry, index) in entries"
          :key="entryKey(entry)"
          class="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
          data-testid="notebook-entry"
        >
          <NoteCard
            :annotation="entry.kind === 'highlight' ? entry.annotation : null"
            :note="entry.kind === 'note' ? entry.note : null"
            :tags="entry.tags"
          />

          <div class="flex flex-wrap items-center justify-end gap-1">
            <RouterLink v-if="readerRoute(entry)" :to="readerRoute(entry)!" :class="outlineButtonClass" data-testid="open-in-reader">
              <BookOpen :size="14" />
              {{ t('notes.openPassage') }}
            </RouterLink>
            <RouterLink v-if="entry.kind === 'note'" :to="{ name: 'note-editor', params: { noteId: entry.note.id } }" :class="outlineButtonClass">
              <Pencil :size="14" />
              {{ t('notes.edit') }}
            </RouterLink>
            <button
              type="button"
              :class="iconButtonClass"
              :disabled="busy || index === 0"
              :aria-label="t('notes.moveUp')"
              @click="moveEntryUp(entry)"
            >
              <ArrowUp :size="15" />
            </button>
            <button
              type="button"
              :class="iconButtonClass"
              :disabled="busy || index === entries.length - 1"
              :aria-label="t('notes.moveDown')"
              @click="moveEntryDown(entry)"
            >
              <ArrowDown :size="15" />
            </button>
            <button
              type="button"
              :class="iconButtonClass"
              :disabled="busy"
              :aria-label="t('notes.notebooks.removeEntry')"
              data-testid="remove-entry"
              @click="removeEntry(entry)"
            >
              <X :size="15" />
            </button>
          </div>
        </li>
      </ol>

      <button v-if="hasMore" type="button" :class="[outlineButtonClass, 'self-center']" :disabled="loading" @click="handleLoadMore">
        {{ t('notes.loadMore') }}
      </button>
    </template>

    <p v-else-if="library.loaded.value" class="text-sm text-muted-foreground">{{ t('notes.notebooks.notFound') }}</p>
  </div>
</template>
