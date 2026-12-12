<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter, type LocationQuery } from 'vue-router'
import { BookOpen, FilePlus2, NotebookPen, Pencil, Search, X } from '@lucide/vue'
import { toast } from 'vue-sonner'

import type { StudyNoteFeedFacets, StudyNoteFeedItem, StudyNoteFeedKind } from '@bookorbit/types'
import { annotationReaderRoute } from '@/features/annotations/lib/annotation-reader-route'
import { useHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import NoteCard from '../components/NoteCard.vue'
import { useNoteLibrary, type NoteFeedQuery } from '../composables/useNoteLibrary'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const library = useNoteLibrary()
const highlightStyles = useHighlightStyles()
const { liveNotebooks, tags } = library
const { applicableStyles } = highlightStyles

type Filters = Required<Pick<NoteFeedQuery, 'notebookId' | 'tagId' | 'bookId' | 'authorId' | 'styleId' | 'kind'>> & {
  search: string
  passageNotFound: boolean
}

function numberParam(value: LocationQuery[string] | undefined): number | null {
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

/** Filters live in the address, so the back button and a bookmark bring the same view back. */
function filtersFromRoute(query: LocationQuery): Filters {
  const kind = query.kind === 'highlight' || query.kind === 'note' ? (query.kind as StudyNoteFeedKind) : null
  return {
    search: typeof query.search === 'string' ? query.search : '',
    notebookId: numberParam(query.notebookId),
    tagId: numberParam(query.tagId),
    bookId: numberParam(query.bookId),
    authorId: numberParam(query.authorId),
    styleId: numberParam(query.styleId),
    kind,
    passageNotFound: query.passageNotFound === 'true',
  }
}

const filters = ref<Filters>(filtersFromRoute(route.query))
const searchText = ref(filters.value.search)
const items = ref<StudyNoteFeedItem[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadFailed = ref(false)
const facets = ref<StudyNoteFeedFacets>({ books: [], authors: [] })
let searchTimer: ReturnType<typeof setTimeout> | null = null
let requestId = 0

const hasMore = computed(() => items.value.length < total.value)
const hasFilters = computed(
  () =>
    Boolean(filters.value.search) ||
    filters.value.passageNotFound ||
    [filters.value.notebookId, filters.value.tagId, filters.value.bookId, filters.value.authorId, filters.value.styleId, filters.value.kind].some(
      (value) => value !== null,
    ),
)

async function load(nextPage: number) {
  const current = ++requestId
  loading.value = true
  loadFailed.value = false
  try {
    const response = await library.feed({ ...filters.value, page: nextPage })
    if (current !== requestId) return
    items.value = nextPage === 1 ? response.items : [...items.value, ...response.items]
    total.value = response.total
    page.value = nextPage
  } catch {
    if (current === requestId) loadFailed.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}

function syncRoute() {
  const query: Record<string, string> = {}
  for (const [key, value] of Object.entries(filters.value)) {
    if (value === null || value === '' || value === false) continue
    query[key] = String(value)
  }
  void router.replace({ name: 'notes', query })
}

watch(
  filters,
  () => {
    syncRoute()
    void load(1)
  },
  { deep: true },
)

onMounted(async () => {
  void library.ensureLoaded()
  void highlightStyles.ensureLoaded()
  void load(1)
  try {
    facets.value = await library.feedFacets()
  } catch {
    // Filters by book and author are simply not offered.
  }
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

function handleSearchInput(event: Event) {
  searchText.value = (event.target as HTMLInputElement).value
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    filters.value = { ...filters.value, search: searchText.value.trim() }
  }, 300)
}

function setFilter(key: 'notebookId' | 'tagId' | 'bookId' | 'authorId' | 'styleId', event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  filters.value = { ...filters.value, [key]: value > 0 ? value : null }
}

function onNotebook(event: Event) {
  setFilter('notebookId', event)
}

function onTag(event: Event) {
  setFilter('tagId', event)
}

function onBook(event: Event) {
  setFilter('bookId', event)
}

function onAuthor(event: Event) {
  setFilter('authorId', event)
}

function onStyle(event: Event) {
  setFilter('styleId', event)
}

function onKind(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  filters.value = { ...filters.value, kind: value === 'highlight' || value === 'note' ? value : null }
}

function onPassageNotFound(event: Event) {
  filters.value = { ...filters.value, passageNotFound: (event.target as HTMLInputElement).checked }
}

function clearFilters() {
  searchText.value = ''
  filters.value = filtersFromRoute({})
}

function handleLoadMore() {
  void load(page.value + 1)
}

function handleRetry() {
  void load(1)
}

async function createNote() {
  try {
    const note = await library.createNote({})
    await router.push({ name: 'note-editor', params: { noteId: note.id } })
  } catch {
    toast.error(t('notes.saveFailed'))
  }
}

function handleNewNote() {
  void createNote()
}

function readerRoute(item: StudyNoteFeedItem) {
  return item.kind === 'highlight' ? annotationReaderRoute(item.annotation) : null
}

const selectClass =
  'h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const outlineButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6" data-testid="notes-view">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div class="flex flex-col gap-1.5">
        <h1 class="font-serif text-2xl font-semibold text-foreground">{{ t('notes.page.title') }}</h1>
        <p class="max-w-2xl text-sm text-muted-foreground">{{ t('notes.page.description') }}</p>
      </div>
      <button type="button" :class="outlineButtonClass" data-testid="notes-new-note" @click="handleNewNote">
        <FilePlus2 :size="14" />
        {{ t('notes.newNote') }}
      </button>
    </header>

    <section class="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" :aria-label="t('notes.page.filters')">
      <label class="relative block">
        <Search :size="15" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          :value="searchText"
          type="search"
          maxlength="200"
          :placeholder="t('notes.page.searchPlaceholder')"
          :aria-label="t('notes.page.searchPlaceholder')"
          class="h-10 w-full rounded-md border border-input bg-background pl-8 pr-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="notes-search"
          @input="handleSearchInput"
        />
      </label>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <select :value="filters.kind ?? ''" :class="selectClass" :aria-label="t('notes.page.kind')" data-testid="filter-kind" @change="onKind">
          <option value="">{{ t('notes.page.kinds.all') }}</option>
          <option value="highlight">{{ t('notes.page.kinds.highlight') }}</option>
          <option value="note">{{ t('notes.page.kinds.note') }}</option>
        </select>
        <select
          :value="filters.notebookId ?? ''"
          :class="selectClass"
          :aria-label="t('notes.page.notebook')"
          data-testid="filter-notebook"
          @change="onNotebook"
        >
          <option value="">{{ t('notes.page.anyNotebook') }}</option>
          <option v-for="notebook in liveNotebooks" :key="notebook.id" :value="notebook.id">{{ notebook.name }}</option>
        </select>
        <select :value="filters.tagId ?? ''" :class="selectClass" :aria-label="t('notes.page.tag')" data-testid="filter-tag" @change="onTag">
          <option value="">{{ t('notes.page.anyTag') }}</option>
          <option v-for="tag in tags" :key="tag.id" :value="tag.id">{{ tag.name }}</option>
        </select>
        <select :value="filters.bookId ?? ''" :class="selectClass" :aria-label="t('notes.page.book')" data-testid="filter-book" @change="onBook">
          <option value="">{{ t('notes.page.anyBook') }}</option>
          <option v-for="book in facets.books" :key="book.id" :value="book.id">{{ book.title || t('notes.bookPicker.unknown') }}</option>
        </select>
        <select
          :value="filters.authorId ?? ''"
          :class="selectClass"
          :aria-label="t('notes.page.author')"
          data-testid="filter-author"
          @change="onAuthor"
        >
          <option value="">{{ t('notes.page.anyAuthor') }}</option>
          <option v-for="author in facets.authors" :key="author.id" :value="author.id">{{ author.name }}</option>
        </select>
        <select :value="filters.styleId ?? ''" :class="selectClass" :aria-label="t('notes.page.style')" data-testid="filter-style" @change="onStyle">
          <option value="">{{ t('notes.page.anyStyle') }}</option>
          <option v-for="style in applicableStyles" :key="style.id" :value="style.id">{{ style.name }}</option>
        </select>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label class="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            :checked="filters.passageNotFound"
            class="size-4 accent-primary"
            data-testid="filter-passage-not-found"
            @change="onPassageNotFound"
          />
          {{ t('notes.page.passageNotFoundOnly') }}
        </label>
        <button
          v-if="hasFilters"
          type="button"
          class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          @click="clearFilters"
        >
          <X :size="14" aria-hidden="true" />
          {{ t('notes.page.clear') }}
        </button>
      </div>
    </section>

    <p class="text-xs text-muted-foreground" aria-live="polite" data-testid="notes-count">
      {{ t('notes.page.count', { count: total }, total) }}
    </p>

    <div v-if="loadFailed" class="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
      <span class="text-destructive">{{ t('notes.page.loadFailed') }}</span>
      <button type="button" :class="outlineButtonClass" @click="handleRetry">{{ t('notes.retry') }}</button>
    </div>

    <div
      v-else-if="!loading && items.length === 0"
      class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center"
    >
      <NotebookPen :size="28" class="text-muted-foreground" />
      <p class="text-sm font-medium text-foreground">{{ hasFilters ? t('notes.page.noMatches') : t('notes.page.emptyTitle') }}</p>
      <p v-if="!hasFilters" class="max-w-md text-xs text-muted-foreground">{{ t('notes.page.emptyBody') }}</p>
    </div>

    <ol class="flex flex-col gap-3">
      <li v-for="item in items" :key="item.key" class="flex flex-col gap-2 rounded-lg border border-border bg-card p-4" data-testid="notes-item">
        <NoteCard
          :annotation="item.kind === 'highlight' ? item.annotation : null"
          :note="item.kind === 'note' ? item.note : null"
          :tags="item.tags"
          :notebooks="item.notebooks"
        />
        <div class="flex flex-wrap justify-end gap-1">
          <RouterLink v-if="readerRoute(item)" :to="readerRoute(item)!" :class="outlineButtonClass" data-testid="notes-open-passage">
            <BookOpen :size="14" />
            {{ t('notes.openPassage') }}
          </RouterLink>
          <RouterLink v-if="item.kind === 'note'" :to="{ name: 'note-editor', params: { noteId: item.note.id } }" :class="outlineButtonClass">
            <Pencil :size="14" />
            {{ t('notes.edit') }}
          </RouterLink>
        </div>
      </li>
    </ol>

    <button v-if="hasMore" type="button" :class="[outlineButtonClass, 'self-center']" :disabled="loading" @click="handleLoadMore">
      {{ t('notes.loadMore') }}
    </button>
  </div>
</template>
