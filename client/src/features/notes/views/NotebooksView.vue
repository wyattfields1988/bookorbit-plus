<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ArrowDown, ArrowUp, BookMarked, FilePlus2, Merge, Plus, RotateCcw, StickyNote, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import { STUDY_NOTEBOOK_NAME_MAX_LENGTH, STUDY_NOTE_TAG_MAX_LENGTH, type StudyNote, type StudyNoteTag, type StudyNotebook } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useNoteLibrary } from '../composables/useNoteLibrary'

const { t } = useI18n()
const router = useRouter()
const library = useNoteLibrary()
const { liveNotebooks, deletedNotebooks, tags, loaded, error } = library

const newNotebookName = ref('')
const busy = ref(false)
const looseNotes = ref<StudyNote[]>([])
const notebookToDelete = ref<StudyNotebook | null>(null)

onMounted(async () => {
  await library.refresh()
  await loadLooseNotes()
})

async function loadLooseNotes() {
  try {
    looseNotes.value = (await library.listNotes(1)).items
  } catch {
    looseNotes.value = []
  }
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

function handleRetry() {
  void library.refresh()
}

function createNotebook() {
  const name = newNotebookName.value.trim()
  if (!name) return
  void run(async () => {
    await library.createNotebook(name)
    newNotebookName.value = ''
  })
}

function createNote() {
  void run(async () => {
    const note = await library.createNote({})
    await router.push({ name: 'note-editor', params: { noteId: note.id } })
  })
}

function openNotebook(notebook: StudyNotebook) {
  void router.push({ name: 'notebook-detail', params: { notebookId: notebook.id } })
}

function openNote(note: StudyNote) {
  void router.push({ name: 'note-editor', params: { noteId: note.id } })
}

function moveNotebook(notebook: StudyNotebook, delta: -1 | 1) {
  const ids = liveNotebooks.value.map((candidate) => candidate.id)
  const index = ids.indexOf(notebook.id)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ids.length) return
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  void run(() => library.reorderNotebooks(ids))
}

function moveNotebookUp(notebook: StudyNotebook) {
  moveNotebook(notebook, -1)
}

function moveNotebookDown(notebook: StudyNotebook) {
  moveNotebook(notebook, 1)
}

function requestDeleteNotebook(notebook: StudyNotebook) {
  notebookToDelete.value = notebook
}

function cancelDeleteNotebook() {
  notebookToDelete.value = null
}

function confirmDeleteNotebook() {
  const notebook = notebookToDelete.value
  notebookToDelete.value = null
  if (notebook) void run(() => library.setNotebookDeleted(notebook.id, true))
}

function restoreNotebook(notebook: StudyNotebook) {
  void run(() => library.setNotebookDeleted(notebook.id, false))
}

function renameTag(tag: StudyNoteTag, event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (!name || name === tag.name) {
    input.value = tag.name
    return
  }
  void run(async () => {
    try {
      await library.renameTag(tag.id, name)
    } catch (e) {
      input.value = tag.name
      throw e
    }
  })
}

function mergeTag(tag: StudyNoteTag, event: Event) {
  const select = event.target as HTMLSelectElement
  const intoId = Number(select.value)
  select.value = ''
  if (intoId) void run(() => library.mergeTag(tag.id, intoId))
}

function deleteTag(tag: StudyNoteTag) {
  void run(() => library.deleteTag(tag.id))
}

function otherTags(tag: StudyNoteTag) {
  return tags.value.filter((candidate) => candidate.id !== tag.id)
}

function noteTitle(note: StudyNote): string {
  return note.title || note.body.split('\n')[0]?.slice(0, 80) || t('notes.untitled')
}

const hasLooseNotes = computed(() => looseNotes.value.length > 0)

const iconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const outlineButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const fieldClass =
  'h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6" data-testid="notebooks-view">
    <header class="flex flex-col gap-1.5">
      <h1 class="font-serif text-2xl font-semibold text-foreground">{{ t('notes.notebooks.title') }}</h1>
      <p class="max-w-3xl text-sm text-muted-foreground">{{ t('notes.notebooks.description') }}</p>
    </header>

    <div v-if="error && !loaded" class="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
      <span class="text-destructive">{{ t('notes.loadFailed') }}</span>
      <button type="button" :class="outlineButtonClass" @click="handleRetry">{{ t('notes.retry') }}</button>
    </div>

    <form class="flex flex-wrap items-center gap-2" @submit.prevent="createNotebook">
      <input
        v-model="newNotebookName"
        type="text"
        :maxlength="STUDY_NOTEBOOK_NAME_MAX_LENGTH"
        :placeholder="t('notes.notebooks.newPlaceholder')"
        :aria-label="t('notes.notebooks.newPlaceholder')"
        :class="[fieldClass, 'min-w-0 flex-1 sm:max-w-xs']"
        data-testid="new-notebook-name"
      />
      <button type="submit" :class="outlineButtonClass" :disabled="busy || !newNotebookName.trim()" data-testid="create-notebook">
        <Plus :size="14" />
        {{ t('notes.notebooks.create') }}
      </button>
      <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="new-note" @click="createNote">
        <FilePlus2 :size="14" />
        {{ t('notes.newNote') }}
      </button>
    </form>

    <div
      v-if="loaded && liveNotebooks.length === 0"
      class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center"
    >
      <BookMarked :size="28" class="text-muted-foreground" />
      <p class="text-sm font-medium text-foreground">{{ t('notes.notebooks.emptyTitle') }}</p>
      <p class="max-w-md text-xs text-muted-foreground">{{ t('notes.notebooks.emptyBody') }}</p>
    </div>

    <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <li
        v-for="(notebook, index) in liveNotebooks"
        :key="notebook.id"
        class="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
        data-testid="notebook-card"
      >
        <button
          type="button"
          class="flex flex-col items-start gap-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="openNotebook(notebook)"
        >
          <span class="font-serif text-lg font-semibold text-foreground">{{ notebook.name }}</span>
          <span v-if="notebook.description" class="line-clamp-2 text-xs text-muted-foreground">{{ notebook.description }}</span>
          <span class="text-xs text-muted-foreground">{{
            t('notes.notebooks.entryCount', { count: notebook.entryCount }, notebook.entryCount)
          }}</span>
        </button>
        <div class="mt-auto flex items-center justify-end">
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy || index === 0"
            :aria-label="t('notes.notebooks.moveUp', { name: notebook.name })"
            @click="moveNotebookUp(notebook)"
          >
            <ArrowUp :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy || index === liveNotebooks.length - 1"
            :aria-label="t('notes.notebooks.moveDown', { name: notebook.name })"
            @click="moveNotebookDown(notebook)"
          >
            <ArrowDown :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy"
            :aria-label="t('notes.notebooks.delete', { name: notebook.name })"
            @click="requestDeleteNotebook(notebook)"
          >
            <Trash2 :size="15" />
          </button>
        </div>
      </li>
    </ul>

    <section class="flex flex-col gap-2" data-testid="loose-notes">
      <h2 class="flex items-center gap-2 text-sm font-semibold text-foreground">
        <StickyNote :size="15" aria-hidden="true" />
        {{ t('notes.recentNotes') }}
      </h2>
      <p v-if="!hasLooseNotes" class="text-xs text-muted-foreground">{{ t('notes.noNotes') }}</p>
      <ul v-else class="flex flex-col divide-y divide-border/60 rounded-lg border border-border bg-card">
        <li v-for="note in looseNotes" :key="note.id">
          <button type="button" class="flex w-full flex-col items-start gap-0.5 px-4 py-2.5 text-left hover:bg-muted/50" @click="openNote(note)">
            <span class="text-sm font-medium text-foreground">{{ noteTitle(note) }}</span>
            <span v-if="note.bookTitle" class="text-xs text-muted-foreground">{{ note.bookTitle }}</span>
          </button>
        </li>
      </ul>
    </section>

    <section v-if="tags.length > 0" class="flex flex-col gap-2" data-testid="tag-manager">
      <h2 class="text-sm font-semibold text-foreground">{{ t('notes.tags.title') }}</h2>
      <ul class="flex flex-col divide-y divide-border/60 rounded-lg border border-border bg-card">
        <li v-for="tag in tags" :key="tag.id" class="flex flex-wrap items-center gap-2 px-3 py-2">
          <input
            :value="tag.name"
            type="text"
            :maxlength="STUDY_NOTE_TAG_MAX_LENGTH"
            :aria-label="t('notes.tags.rename', { name: tag.name })"
            class="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm text-foreground hover:border-input focus:border-input focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @change="renameTag(tag, $event)"
          />
          <span class="text-xs text-muted-foreground">{{ t('notes.tags.usage', { count: tag.usageCount ?? 0 }, tag.usageCount ?? 0) }}</span>
          <label v-if="otherTags(tag).length > 0" class="flex items-center gap-1 text-xs text-muted-foreground">
            <Merge :size="13" aria-hidden="true" />
            <select
              :class="[fieldClass, 'h-8 text-xs']"
              :disabled="busy"
              :aria-label="t('notes.tags.mergeInto', { name: tag.name })"
              @change="mergeTag(tag, $event)"
            >
              <option value="">{{ t('notes.tags.mergePlaceholder') }}</option>
              <option v-for="other in otherTags(tag)" :key="other.id" :value="other.id">{{ other.name }}</option>
            </select>
          </label>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy"
            :aria-label="t('notes.tags.delete', { name: tag.name })"
            @click="deleteTag(tag)"
          >
            <Trash2 :size="15" />
          </button>
        </li>
      </ul>
    </section>

    <section v-if="deletedNotebooks.length > 0" class="flex flex-col gap-2 rounded-lg border border-border p-4" data-testid="deleted-notebooks">
      <h2 class="text-sm font-semibold text-foreground">{{ t('notes.notebooks.deleted') }}</h2>
      <ul class="flex flex-col divide-y divide-border/60">
        <li v-for="notebook in deletedNotebooks" :key="notebook.id" class="flex items-center gap-3 py-2 text-sm">
          <span class="min-w-0 flex-1 truncate text-foreground">{{ notebook.name }}</span>
          <button type="button" :class="outlineButtonClass" :disabled="busy" @click="restoreNotebook(notebook)">
            <RotateCcw :size="14" />
            {{ t('notes.restore') }}
          </button>
        </li>
      </ul>
    </section>

    <ConfirmDialog
      :open="notebookToDelete !== null"
      :title="t('notes.notebooks.deleteTitle')"
      :description="t('notes.notebooks.confirmDelete', { name: notebookToDelete?.name ?? '' })"
      :confirm-label="t('notes.notebooks.deleteTitle')"
      @confirm="confirmDeleteNotebook"
      @cancel="cancelDeleteNotebook"
    />
  </div>
</template>
