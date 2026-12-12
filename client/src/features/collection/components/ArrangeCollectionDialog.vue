<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, X } from '@lucide/vue'

import type { BookCard, Collection } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useCollections } from '../composables/useCollections'

const props = defineProps<{ open: boolean; collection: Collection }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const { moveBookInCollection, notifyCollectionBooksChanged } = useCollections()

// The server caps a page at 100 books; longer collections load further pages on request.
const PAGE_SIZE = 100

type ArrangeBook = Pick<BookCard, 'id' | 'title' | 'authors'>

const books = ref<ArrangeBook[]>([])
const total = ref(0)
const nextPage = ref(0)
const loading = ref(false)
const loadError = ref(false)
const moveError = ref(false)
const movingBookId = ref<number | null>(null)
const changed = ref(false)

const hasMore = computed(() => books.value.length < total.value)
const busy = computed(() => movingBookId.value !== null)

async function loadPage() {
  loading.value = true
  loadError.value = false
  try {
    const res = await api(`/api/v1/collections/${props.collection.id}/books?page=${nextPage.value}&size=${PAGE_SIZE}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const page: { items: BookCard[]; total: number } = await res.json()
    const known = new Set(books.value.map((book) => book.id))
    books.value = [...books.value, ...page.items.filter((book) => !known.has(book.id)).map(({ id, title, authors }) => ({ id, title, authors }))]
    total.value = page.total
    nextPage.value += 1
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function resetList() {
  books.value = []
  total.value = 0
  nextPage.value = 0
}

async function reloadLoadedPages() {
  const pagesShown = nextPage.value
  resetList()
  for (let page = 0; page < pagesShown && !loadError.value; page += 1) await loadPage()
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    resetList()
    moveError.value = false
    changed.value = false
    void loadPage()
  },
  { immediate: true },
)

function bookTitle(book: ArrangeBook): string {
  return book.title?.trim() || t('collection.arrangeDialog.untitled')
}

function bookAuthors(book: ArrangeBook): string {
  return book.authors.join(', ')
}

/** Moves `bookId` before `beforeBookId` (null: to the end) on the server, then mirrors it locally. */
async function move(bookId: number, beforeBookId: number | null) {
  if (busy.value) return
  movingBookId.value = bookId
  moveError.value = false
  try {
    await moveBookInCollection(props.collection.id, bookId, beforeBookId)
    changed.value = true
    const moving = books.value.find((book) => book.id === bookId)
    const rest = books.value.filter((book) => book.id !== bookId)
    if (!moving) return
    if (beforeBookId === null) {
      if (!hasMore.value) {
        books.value = [...rest, moving]
        return
      }
      // The book left the loaded window, which shifts every later page by one; reload what was
      // shown so a further "load more" neither skips nor repeats a book.
      await reloadLoadedPages()
      return
    }
    const targetIndex = rest.findIndex((book) => book.id === beforeBookId)
    rest.splice(targetIndex === -1 ? rest.length : targetIndex, 0, moving)
    books.value = rest
  } catch {
    moveError.value = true
  } finally {
    movingBookId.value = null
  }
}

function moveUp(index: number) {
  const book = books.value[index]
  const previous = books.value[index - 1]
  if (book && previous) void move(book.id, previous.id)
}

// Moving a book down is the same as moving its neighbour up, which works even when the book
// after the neighbour has not been loaded yet.
function moveDown(index: number) {
  const book = books.value[index]
  const next = books.value[index + 1]
  if (book && next) void move(next.id, book.id)
}

function moveToTop(index: number) {
  const book = books.value[index]
  const first = books.value[0]
  if (book && first && index > 0) void move(book.id, first.id)
}

function moveToBottom(index: number) {
  const book = books.value[index]
  if (book) void move(book.id, null)
}

function isLast(index: number): boolean {
  return index === books.value.length - 1 && !hasMore.value
}

function handleLoadMore() {
  void loadPage()
}

function handleClose() {
  if (changed.value) notifyCollectionBooksChanged(props.collection.id)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center">
      <div class="absolute inset-0 bg-scrim" @click="handleClose" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="arrange-collection-title"
        class="relative z-10 mx-4 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-lg border border-border bg-card shadow-2xl"
        @keydown.esc="handleClose"
      >
        <div class="flex items-start justify-between gap-3 border-b border-border p-5">
          <div class="min-w-0">
            <h2 id="arrange-collection-title" class="text-base font-semibold text-foreground">{{ t('collection.arrangeDialog.title') }}</h2>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('collection.arrangeDialog.description', { name: collection.name }) }}</p>
          </div>
          <button
            type="button"
            class="text-muted-foreground transition-colors hover:text-foreground"
            :aria-label="t('common.close')"
            @click="handleClose"
          >
            <X :size="18" />
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-2">
          <p v-if="loadError" class="px-3 py-6 text-center text-sm text-destructive">{{ t('collection.arrangeDialog.loadFailed') }}</p>
          <p v-else-if="!loading && books.length === 0" class="px-3 py-6 text-center text-sm text-muted-foreground">
            {{ t('collection.arrangeDialog.empty') }}
          </p>

          <ol v-else class="flex flex-col" data-testid="arrange-list">
            <li
              v-for="(book, index) in books"
              :key="book.id"
              class="flex items-center gap-3 rounded-md px-3 py-2 transition-colors hover:bg-muted/50"
              :class="movingBookId === book.id ? 'opacity-60' : ''"
              data-testid="arrange-item"
            >
              <span class="w-7 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{{ index + 1 }}</span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-foreground">{{ bookTitle(book) }}</p>
                <p v-if="book.authors.length > 0" class="truncate text-xs text-muted-foreground">{{ bookAuthors(book) }}</p>
              </div>
              <div class="flex shrink-0 items-center">
                <button
                  type="button"
                  class="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  :disabled="busy || index === 0"
                  :aria-label="t('collection.arrangeDialog.moveTop', { title: bookTitle(book) })"
                  :title="t('collection.arrangeDialog.moveTop', { title: bookTitle(book) })"
                  @click="moveToTop(index)"
                >
                  <ArrowUpToLine :size="15" />
                </button>
                <button
                  type="button"
                  class="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  :disabled="busy || index === 0"
                  :aria-label="t('collection.arrangeDialog.moveUp', { title: bookTitle(book) })"
                  :title="t('collection.arrangeDialog.moveUp', { title: bookTitle(book) })"
                  data-testid="arrange-move-up"
                  @click="moveUp(index)"
                >
                  <ArrowUp :size="15" />
                </button>
                <button
                  type="button"
                  class="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  :disabled="busy || index === books.length - 1"
                  :aria-label="t('collection.arrangeDialog.moveDown', { title: bookTitle(book) })"
                  :title="t('collection.arrangeDialog.moveDown', { title: bookTitle(book) })"
                  data-testid="arrange-move-down"
                  @click="moveDown(index)"
                >
                  <ArrowDown :size="15" />
                </button>
                <button
                  type="button"
                  class="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                  :disabled="busy || isLast(index)"
                  :aria-label="t('collection.arrangeDialog.moveBottom', { title: bookTitle(book) })"
                  :title="t('collection.arrangeDialog.moveBottom', { title: bookTitle(book) })"
                  @click="moveToBottom(index)"
                >
                  <ArrowDownToLine :size="15" />
                </button>
              </div>
            </li>
          </ol>

          <div v-if="hasMore && !loadError" class="flex justify-center p-2">
            <button
              type="button"
              class="h-9 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              :disabled="loading"
              @click="handleLoadMore"
            >
              {{ t('collection.arrangeDialog.loadMore', { shown: books.length, total }) }}
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-border p-4">
          <p class="text-sm text-destructive" role="status">{{ moveError ? t('collection.arrangeDialog.moveFailed') : '' }}</p>
          <button
            type="button"
            class="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            @click="handleClose"
          >
            {{ t('collection.arrangeDialog.done') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
