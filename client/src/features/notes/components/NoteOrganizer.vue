<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookMarked, Plus, Tag, X } from '@lucide/vue'

import {
  STUDY_NOTE_LINKS_MAX,
  STUDY_NOTE_TAG_MAX_LENGTH,
  STUDY_NOTEBOOK_NAME_MAX_LENGTH,
  cleanNoteTagName,
  normalizeNoteTagName,
} from '@bookorbit/types'
import { createUuid } from '@/lib/uuid'
import { useNoteLibrary, type NoteLinkDraft } from '../composables/useNoteLibrary'

const props = defineProps<{
  modelValue: NoteLinkDraft
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: NoteLinkDraft]
}>()

const { t } = useI18n()
const library = useNoteLibrary()
const { liveNotebooks, tags } = library

const tagInput = ref('')
const newNotebookName = ref('')
const addingNotebook = ref(false)
const creating = ref(false)
const createError = ref<string | null>(null)
const suggestionsId = `note-tag-suggestions-${createUuid()}`

onMounted(() => {
  void library.ensureLoaded()
})

const selectedNotebooks = computed(() => new Set(props.modelValue.notebookIds))
const selectedTagKeys = computed(() => new Set(props.modelValue.tags.map(normalizeNoteTagName)))
const tagSuggestions = computed(() => tags.value.filter((tag) => !selectedTagKeys.value.has(normalizeNoteTagName(tag.name))))
const canAddTag = computed(() => props.modelValue.tags.length < STUDY_NOTE_LINKS_MAX)

function update(patch: Partial<NoteLinkDraft>) {
  emit('update:modelValue', { ...props.modelValue, ...patch })
}

function toggleNotebook(id: number) {
  const ids = selectedNotebooks.value.has(id)
    ? props.modelValue.notebookIds.filter((existing) => existing !== id)
    : [...props.modelValue.notebookIds, id]
  update({ notebookIds: ids })
}

function addTag(raw: string) {
  const name = cleanNoteTagName(raw)
  if (!name || !canAddTag.value || selectedTagKeys.value.has(normalizeNoteTagName(name))) return
  // Reuse the existing spelling so "foreshadowing" joins "Foreshadowing".
  const existing = tags.value.find((tag) => normalizeNoteTagName(tag.name) === normalizeNoteTagName(name))
  update({ tags: [...props.modelValue.tags, existing?.name ?? name] })
}

function removeTag(name: string) {
  update({ tags: props.modelValue.tags.filter((tag) => tag !== name) })
}

function handleTagKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault()
    commitTagInput()
  } else if (event.key === 'Backspace' && !tagInput.value && props.modelValue.tags.length > 0) {
    removeTag(props.modelValue.tags[props.modelValue.tags.length - 1]!)
  }
}

function commitTagInput() {
  for (const part of tagInput.value.split(',')) addTag(part)
  tagInput.value = ''
}

function startAddingNotebook() {
  addingNotebook.value = true
  createError.value = null
}

function cancelAddingNotebook() {
  addingNotebook.value = false
  newNotebookName.value = ''
}

async function createNotebook() {
  const name = newNotebookName.value.trim()
  if (!name || creating.value) return
  creating.value = true
  createError.value = null
  try {
    const notebook = await library.createNotebook(name)
    update({ notebookIds: [...props.modelValue.notebookIds, notebook.id] })
    cancelAddingNotebook()
  } catch {
    createError.value = t('notes.organizer.createFailed')
  } finally {
    creating.value = false
  }
}

function handleNotebookKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    void createNotebook()
  } else if (event.key === 'Escape') {
    event.stopPropagation()
    cancelAddingNotebook()
  }
}

const chipClass =
  'inline-flex min-h-8 items-center gap-1 rounded-full border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="note-organizer">
    <fieldset class="flex flex-col gap-1.5" :disabled="disabled">
      <legend class="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <BookMarked :size="13" aria-hidden="true" />
        {{ t('notes.organizer.notebooks') }}
      </legend>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="notebook in liveNotebooks"
          :key="notebook.id"
          type="button"
          :class="chipClass"
          :aria-pressed="selectedNotebooks.has(notebook.id)"
          data-testid="organizer-notebook"
          @click="toggleNotebook(notebook.id)"
        >
          {{ notebook.name }}
        </button>
        <button v-if="!addingNotebook" type="button" :class="chipClass" data-testid="organizer-new-notebook" @click="startAddingNotebook">
          <Plus :size="12" aria-hidden="true" />
          {{ t('notes.organizer.newNotebook') }}
        </button>
      </div>
      <div v-if="addingNotebook" class="flex items-center gap-1.5">
        <input
          v-model="newNotebookName"
          type="text"
          :maxlength="STUDY_NOTEBOOK_NAME_MAX_LENGTH"
          :placeholder="t('notes.organizer.notebookName')"
          :aria-label="t('notes.organizer.notebookName')"
          class="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="organizer-notebook-name"
          @keydown="handleNotebookKeydown"
        />
        <button
          type="button"
          class="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
          :disabled="creating || !newNotebookName.trim()"
          data-testid="organizer-create-notebook"
          @click="createNotebook"
        >
          {{ t('notes.organizer.create') }}
        </button>
        <button
          type="button"
          class="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          :aria-label="t('common.cancel')"
          @click="cancelAddingNotebook"
        >
          <X :size="14" />
        </button>
      </div>
      <p v-if="createError" class="text-xs text-destructive" role="alert">{{ createError }}</p>
    </fieldset>

    <fieldset class="flex flex-col gap-1.5" :disabled="disabled">
      <legend class="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Tag :size="13" aria-hidden="true" />
        {{ t('notes.organizer.tags') }}
      </legend>
      <div class="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background p-1.5">
        <span
          v-for="name in modelValue.tags"
          :key="name"
          class="inline-flex min-h-7 items-center gap-1 rounded-full bg-muted px-2 text-xs text-foreground"
          data-testid="organizer-tag"
        >
          {{ name }}
          <button
            type="button"
            class="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
            :aria-label="t('notes.organizer.removeTag', { name })"
            @click="removeTag(name)"
          >
            <X :size="11" />
          </button>
        </span>
        <input
          v-model="tagInput"
          type="text"
          :list="suggestionsId"
          :maxlength="STUDY_NOTE_TAG_MAX_LENGTH"
          :disabled="!canAddTag"
          :placeholder="t('notes.organizer.addTag')"
          :aria-label="t('notes.organizer.addTag')"
          class="h-7 min-w-[8rem] flex-1 bg-transparent px-1 text-sm text-foreground focus:outline-none"
          data-testid="organizer-tag-input"
          @keydown="handleTagKeydown"
          @blur="commitTagInput"
        />
        <datalist :id="suggestionsId">
          <option v-for="tag in tagSuggestions" :key="tag.id" :value="tag.name" />
        </datalist>
      </div>
    </fieldset>
  </div>
</template>
