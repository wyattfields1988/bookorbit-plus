<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import NoteMarkdown from '@/features/notes/components/NoteMarkdown.vue'
import NoteOrganizer from '@/features/notes/components/NoteOrganizer.vue'
import { clearNoteDraft, readNoteDraft, useNoteAutosave, writeNoteDraft } from '@/features/notes/composables/useNoteAutosave'
import { useNoteLibrary, type NoteLinkDraft } from '@/features/notes/composables/useNoteLibrary'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    selectedText: string
    modelValue: string
    saving?: boolean
    /** the highlight this note belongs to, once it exists. Turns on autosave and live filing. */
    annotationId?: number | null
    /** Saves the note text of an existing highlight; resolves false when it failed. */
    autosave?: ((note: string) => Promise<boolean>) | null
    /** Where unsaved text is kept in this browser until it is saved. */
    draftKey?: string | null
    /** Whether notebooks and tags can be chosen before the highlight exists (applied after saving). */
    linksForNew?: boolean
  }>(),
  { annotationId: null, autosave: null, draftKey: null, linksForNew: true },
)
const emit = defineEmits<{
  save: [note: string, links: NoteLinkDraft | null]
  cancel: []
  'update:modelValue': [value: string]
}>()

const library = useNoteLibrary()
const links = ref<NoteLinkDraft>({ notebookIds: [], tags: [] })
const linksTouched = ref(false)
const linkStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const restoredDraft = ref(false)
const previewing = ref(false)
let finished = false

const isExisting = computed(() => props.annotationId !== null)
const autosaver = useNoteAutosave(async (text) => {
  if (!props.autosave) return false
  const ok = await props.autosave(text)
  if (ok && props.draftKey) clearNoteDraft(props.draftKey)
  return ok
})
const autosaveOn = computed(() => isExisting.value && props.autosave !== null)
const showOrganizer = computed(() => isExisting.value || props.linksForNew)

const statusText = computed(() => {
  if (linkStatus.value === 'error') return t('notes.status.linksFailed')
  if (autosaveOn.value) {
    switch (autosaver.status.value) {
      case 'pending':
      case 'saving':
        return t('notes.status.saving')
      case 'saved':
        return t('notes.status.saved')
      case 'error':
        return t('notes.status.failed')
      default:
        return ''
    }
  }
  return restoredDraft.value ? t('notes.status.restored') : props.modelValue && props.draftKey ? t('notes.status.keptLocally') : ''
})
const statusIsError = computed(() => linkStatus.value === 'error' || (autosaveOn.value && autosaver.status.value === 'error'))

onMounted(async () => {
  if (props.draftKey && !props.modelValue) {
    const draft = readNoteDraft(props.draftKey)
    if (draft) {
      restoredDraft.value = true
      emit('update:modelValue', draft)
      if (autosaveOn.value) autosaver.schedule(draft)
    }
  }
  if (props.annotationId !== null) {
    try {
      const current = await library.getLinks({ annotationId: props.annotationId })
      if (!linksTouched.value) links.value = { notebookIds: current.notebookIds, tags: current.tags.map((tag) => tag.name) }
    } catch {
      linkStatus.value = 'error'
    }
  }
})

onBeforeUnmount(() => {
  // Saved or deliberately cancelled: forget the local copy. Otherwise (tab closed, page left) keep it.
  if (finished && props.draftKey) clearNoteDraft(props.draftKey)
})

function handleOpenChange(open: boolean) {
  if (!open && !props.saving) handleCancel()
}

function handleDismissWhileSaving(event: Event) {
  if (props.saving) event.preventDefault()
}

function handleInput(value: string) {
  restoredDraft.value = false
  emit('update:modelValue', value)
  if (props.draftKey) writeNoteDraft(props.draftKey, value)
  if (autosaveOn.value) autosaver.schedule(value)
}

async function handleLinksChange(next: NoteLinkDraft) {
  links.value = next
  linksTouched.value = true
  if (props.annotationId === null) return
  // An existing highlight is filed straight away.
  linkStatus.value = 'saving'
  try {
    await library.setLinks({ annotationId: props.annotationId }, next)
    linkStatus.value = 'saved'
  } catch {
    linkStatus.value = 'error'
  }
}

function togglePreview() {
  previewing.value = !previewing.value
}

function handleRetry() {
  if (linkStatus.value === 'error' && props.annotationId !== null) void handleLinksChange(links.value)
  autosaver.retry()
}

function handleCancel() {
  if (props.saving) return
  // With autosave, closing saves whatever is still waiting. Without, cancelling discards the draft.
  if (autosaveOn.value) {
    void handleDone()
    return
  }
  finished = true
  emit('cancel')
}

async function handleDone() {
  if (props.saving) return
  if (!(await autosaver.flush())) return
  finished = true
  emit('cancel')
}

function handleSave() {
  if (props.saving) return
  finished = true
  const pending = !isExisting.value && linksTouched.value ? links.value : null
  emit('save', props.modelValue, pending)
}
</script>

<template>
  <DialogRoot :open="true" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-scrim" data-testid="note-dialog-overlay" />
      <DialogContent
        aria-modal="true"
        class="fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-lg bg-card p-4 text-card-foreground shadow-2xl focus-visible:outline-none"
        @escape-key-down="handleDismissWhileSaving"
        @pointer-down-outside="handleDismissWhileSaving"
        @interact-outside="handleDismissWhileSaving"
      >
        <DialogTitle class="text-sm font-medium">{{ t('reader.note.title') }}</DialogTitle>
        <DialogDescription class="line-clamp-2 text-xs italic text-muted-foreground">"{{ selectedText }}"</DialogDescription>
        <div
          v-if="previewing"
          class="max-h-60 min-h-[7.5rem] overflow-y-auto rounded-md border border-input bg-background p-3"
          data-testid="note-dialog-preview"
        >
          <NoteMarkdown v-if="modelValue.trim()" :source="modelValue" />
          <p v-else class="text-sm text-muted-foreground">{{ t('notes.editor.nothingToPreview') }}</p>
        </div>
        <Textarea
          v-show="!previewing"
          :modelValue="modelValue"
          :disabled="props.saving"
          :aria-label="t('reader.note.title')"
          :placeholder="t('reader.note.placeholder')"
          class="resize-y"
          rows="5"
          @update:modelValue="handleInput"
        />
        <div class="flex min-h-5 items-center gap-2 text-xs" aria-live="polite" data-testid="note-status">
          <span :class="statusIsError ? 'text-destructive' : 'text-muted-foreground'">{{ statusText }}</span>
          <button
            type="button"
            class="ms-auto font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            :aria-pressed="previewing"
            data-testid="note-dialog-preview-toggle"
            @click="togglePreview"
          >
            {{ previewing ? t('notes.editor.write') : t('notes.editor.preview') }}
          </button>
          <button v-if="statusIsError" type="button" class="font-medium text-primary underline-offset-2 hover:underline" @click="handleRetry">
            {{ t('notes.status.retry') }}
          </button>
        </div>

        <NoteOrganizer v-if="showOrganizer" :modelValue="links" :disabled="props.saving" @update:modelValue="handleLinksChange" />
        <p v-else class="text-xs text-muted-foreground">{{ t('notes.organizer.afterSave') }}</p>

        <div class="flex justify-end gap-2">
          <template v-if="autosaveOn">
            <Button size="sm" :disabled="props.saving" data-testid="note-done" @click="handleDone">
              {{ t('notes.done') }}
            </Button>
          </template>
          <template v-else>
            <Button variant="ghost" size="sm" :disabled="props.saving" @click="handleCancel">
              {{ t('common.cancel') }}
            </Button>
            <Button size="sm" :disabled="props.saving" data-testid="note-save" @click="handleSave">
              {{ t('common.save') }}
            </Button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
