<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, X } from '@lucide/vue'

import type { BookCard, GlobalSearchResponse } from '@bookorbit/types'
import { api } from '@/lib/api'

const props = defineProps<{
  bookId: number | null
  bookTitle: string | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  change: [bookId: number | null]
}>()

const { t } = useI18n()
const query = ref('')
const results = ref<BookCard[]>([])
const searching = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null

async function search(term: string) {
  controller?.abort()
  controller = new AbortController()
  searching.value = true
  try {
    const res = await api(`/api/v1/search?q=${encodeURIComponent(term)}&limit=8`, { signal: controller.signal })
    if (!res.ok) throw new Error(String(res.status))
    const body = (await res.json()) as GlobalSearchResponse
    results.value = body.books.items.map((hit) => hit.item)
  } catch {
    results.value = []
  } finally {
    searching.value = false
  }
}

function handleInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value
  if (timer) clearTimeout(timer)
  const term = query.value.trim()
  if (term.length < 2) {
    results.value = []
    return
  }
  timer = setTimeout(() => void search(term), 250)
}

function choose(book: BookCard) {
  emit('change', book.id)
  query.value = ''
  results.value = []
}

function clear() {
  emit('change', null)
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
  controller?.abort()
})
</script>

<template>
  <div class="flex flex-col gap-1.5" data-testid="note-book-picker">
    <p class="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <BookOpen :size="13" aria-hidden="true" />
      {{ t('notes.bookPicker.label') }}
    </p>
    <div v-if="props.bookId" class="flex items-center gap-2 text-sm text-foreground">
      <span class="min-w-0 truncate">{{ props.bookTitle || t('notes.bookPicker.unknown') }}</span>
      <button
        type="button"
        class="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
        :disabled="disabled"
        :aria-label="t('notes.bookPicker.remove')"
        data-testid="note-book-clear"
        @click="clear"
      >
        <X :size="14" />
      </button>
    </div>
    <div v-else class="relative">
      <input
        :value="query"
        type="search"
        :disabled="disabled"
        :placeholder="t('notes.bookPicker.placeholder')"
        :aria-label="t('notes.bookPicker.placeholder')"
        class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="note-book-search"
        @input="handleInput"
      />
      <ul
        v-if="results.length > 0"
        class="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-popover py-1 text-sm shadow-lg"
        role="listbox"
      >
        <li v-for="book in results" :key="book.id">
          <button type="button" class="flex w-full flex-col items-start px-3 py-1.5 text-left hover:bg-muted" role="option" @click="choose(book)">
            <span class="text-foreground">{{ book.title || t('notes.bookPicker.unknown') }}</span>
            <span v-if="book.authors.length > 0" class="text-xs text-muted-foreground">{{ book.authors.join(', ') }}</span>
          </button>
        </li>
      </ul>
      <p v-else-if="searching" class="mt-1 text-xs text-muted-foreground">{{ t('notes.bookPicker.searching') }}</p>
    </div>
  </div>
</template>
