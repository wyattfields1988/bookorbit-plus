<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowLeft, RotateCcw, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import { STUDY_NOTE_BODY_MAX_LENGTH, STUDY_NOTE_TITLE_MAX_LENGTH, type StudyNote } from '@bookorbit/types'
import NoteBookPicker from '../components/NoteBookPicker.vue'
import NoteMarkdown from '../components/NoteMarkdown.vue'
import NoteOrganizer from '../components/NoteOrganizer.vue'
import { clearNoteDraft, readNoteDraft, useNoteAutosave, writeNoteDraft } from '../composables/useNoteAutosave'
import { NoteRequestError, useNoteLibrary, type NoteLinkDraft } from '../composables/useNoteLibrary'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const library = useNoteLibrary()

const noteId = computed(() => Number(route.params.noteId))
const draftKey = computed(() => `bookorbit:note-draft:note:${noteId.value}`)
const note = ref<StudyNote | null>(null)
const title = ref('')
const body = ref('')
const loadFailed = ref(false)
const conflict = ref(false)
const links = ref<NoteLinkDraft>({ notebookIds: [], tags: [] })
const linkStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const restored = ref(false)
const previewing = ref(false)

function showWrite() {
  previewing.value = false
}

function showPreview() {
  previewing.value = true
}

async function changeBook(bookId: number | null) {
  try {
    // Waiting text is saved first, so the version this sends is current.
    await autosaver.flush()
    note.value = await library.updateNote(noteId.value, { bookId, baseVersion: note.value?.version })
  } catch {
    toast.error(t('notes.saveFailed'))
  }
}

function handleBookChange(bookId: number | null) {
  void changeBook(bookId)
}

const autosaver = useNoteAutosave(async (payload) => {
  const { title: nextTitle, body: nextBody } = JSON.parse(payload) as { title: string; body: string }
  try {
    const saved = await library.updateNote(noteId.value, { title: nextTitle, body: nextBody, baseVersion: note.value?.version })
    note.value = saved
    clearNoteDraft(draftKey.value)
    return true
  } catch (e) {
    // Edited on another device first: stop and say so instead of overwriting it.
    if (e instanceof NoteRequestError && e.status === 409) conflict.value = true
    return false
  }
})

const statusText = computed(() => {
  if (conflict.value) return t('notes.status.conflict')
  if (linkStatus.value === 'error') return t('notes.status.linksFailed')
  switch (autosaver.status.value) {
    case 'pending':
    case 'saving':
      return t('notes.status.saving')
    case 'saved':
      return t('notes.status.saved')
    case 'error':
      return t('notes.status.failed')
    default:
      return restored.value ? t('notes.status.restoredUnsaved') : ''
  }
})
const statusIsError = computed(() => conflict.value || linkStatus.value === 'error' || autosaver.status.value === 'error')

onMounted(async () => {
  void library.ensureLoaded()
  try {
    const [loadedNote, currentLinks] = await Promise.all([
      library.getNote(noteId.value),
      library.getLinks({ noteId: noteId.value }).catch(() => null),
    ])
    note.value = loadedNote
    title.value = loadedNote.title
    body.value = loadedNote.body
    if (currentLinks) links.value = { notebookIds: currentLinks.notebookIds, tags: currentLinks.tags.map((tag) => tag.name) }
    const draft = readNoteDraft(draftKey.value)
    if (draft) {
      const parsed = JSON.parse(draft) as { title: string; body: string }
      if (parsed.title !== loadedNote.title || parsed.body !== loadedNote.body) {
        title.value = parsed.title
        body.value = parsed.body
        restored.value = true
        autosaver.schedule(draft)
      } else {
        clearNoteDraft(draftKey.value)
      }
    }
  } catch {
    loadFailed.value = true
  }
})

function changed() {
  restored.value = false
  const payload = JSON.stringify({ title: title.value, body: body.value })
  writeNoteDraft(draftKey.value, payload)
  autosaver.schedule(payload)
}

function onTitle(event: Event) {
  title.value = (event.target as HTMLInputElement).value
  changed()
}

function onBody(event: Event) {
  body.value = (event.target as HTMLTextAreaElement).value
  changed()
}

async function handleLinks(next: NoteLinkDraft) {
  links.value = next
  linkStatus.value = 'saving'
  try {
    await library.setLinks({ noteId: noteId.value }, next)
    linkStatus.value = 'saved'
  } catch {
    linkStatus.value = 'error'
  }
}

function handleRetry() {
  if (linkStatus.value === 'error') void handleLinks(links.value)
  autosaver.retry()
}

async function reloadAfterConflict() {
  const fresh = await library.getNote(noteId.value)
  note.value = fresh
  title.value = fresh.title
  body.value = fresh.body
  clearNoteDraft(draftKey.value)
  conflict.value = false
}

function handleReload() {
  void reloadAfterConflict()
}

async function trash() {
  try {
    await autosaver.flush()
    note.value = await library.setNoteDeleted(noteId.value, true)
    toast.success(t('notes.editor.trashed'))
    await router.push({ name: 'notebooks' })
  } catch {
    toast.error(t('notes.saveFailed'))
  }
}

function handleTrash() {
  void trash()
}

async function restore() {
  try {
    note.value = await library.setNoteDeleted(noteId.value, false)
  } catch {
    toast.error(t('notes.saveFailed'))
  }
}

function handleRestore() {
  void restore()
}

const outlineButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6" data-testid="note-editor">
    <RouterLink :to="{ name: 'notebooks' }" class="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft :size="14" aria-hidden="true" />
      {{ t('notes.notebooks.back') }}
    </RouterLink>

    <p v-if="loadFailed" class="text-sm text-destructive">{{ t('notes.editor.notFound') }}</p>

    <template v-else-if="note">
      <div v-if="note.deletedAt" class="flex items-center gap-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">
        <span class="flex-1 text-foreground">{{ t('notes.editor.inTrash') }}</span>
        <button type="button" :class="outlineButtonClass" @click="handleRestore">
          <RotateCcw :size="14" />
          {{ t('notes.restore') }}
        </button>
      </div>

      <input
        :value="title"
        type="text"
        :maxlength="STUDY_NOTE_TITLE_MAX_LENGTH"
        :disabled="Boolean(note.deletedAt)"
        :placeholder="t('notes.editor.titlePlaceholder')"
        :aria-label="t('notes.editor.title')"
        class="rounded-md border border-transparent bg-transparent px-1 font-serif text-2xl font-semibold text-foreground hover:border-input focus:border-input focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="note-title"
        @input="onTitle"
      />
      <div class="flex items-center justify-between gap-2">
        <div class="flex gap-1" role="tablist" :aria-label="t('notes.editor.mode')">
          <button
            type="button"
            role="tab"
            :aria-selected="!previewing"
            class="h-8 rounded-md px-3 text-sm text-muted-foreground aria-selected:bg-muted aria-selected:text-foreground"
            @click="showWrite"
          >
            {{ t('notes.editor.write') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="previewing"
            class="h-8 rounded-md px-3 text-sm text-muted-foreground aria-selected:bg-muted aria-selected:text-foreground"
            data-testid="note-preview-tab"
            @click="showPreview"
          >
            {{ t('notes.editor.preview') }}
          </button>
        </div>
        <p class="hidden text-xs text-muted-foreground sm:block">{{ t('notes.editor.formattingHint') }}</p>
      </div>
      <div v-if="previewing" class="min-h-[16rem] rounded-md border border-input bg-background p-3" data-testid="note-preview">
        <NoteMarkdown v-if="body.trim()" :source="body" />
        <p v-else class="text-sm text-muted-foreground">{{ t('notes.editor.nothingToPreview') }}</p>
      </div>
      <textarea
        v-show="!previewing"
        :value="body"
        rows="14"
        :maxlength="STUDY_NOTE_BODY_MAX_LENGTH"
        :disabled="Boolean(note.deletedAt)"
        :placeholder="t('notes.editor.bodyPlaceholder')"
        :aria-label="t('notes.editor.body')"
        class="min-h-[16rem] resize-y rounded-md border border-input bg-background p-3 text-sm leading-relaxed text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="note-body"
        @input="onBody"
      />
      <div class="flex min-h-5 flex-wrap items-center gap-2 text-xs" aria-live="polite" data-testid="note-status">
        <span :class="statusIsError ? 'text-destructive' : 'text-muted-foreground'">{{ statusText }}</span>
        <button v-if="conflict" type="button" class="font-medium text-primary underline-offset-2 hover:underline" @click="handleReload">
          {{ t('notes.status.reload') }}
        </button>
        <button v-else-if="statusIsError" type="button" class="font-medium text-primary underline-offset-2 hover:underline" @click="handleRetry">
          {{ t('notes.status.retry') }}
        </button>
      </div>

      <NoteBookPicker v-if="!note.deletedAt" :bookId="note.bookId" :bookTitle="note.bookTitle" @change="handleBookChange" />
      <NoteOrganizer v-if="!note.deletedAt" :modelValue="links" @update:modelValue="handleLinks" />

      <div v-if="!note.deletedAt" class="flex justify-end">
        <button type="button" :class="outlineButtonClass" data-testid="trash-note" @click="handleTrash">
          <Trash2 :size="14" />
          {{ t('notes.editor.trash') }}
        </button>
      </div>
    </template>
  </div>
</template>
