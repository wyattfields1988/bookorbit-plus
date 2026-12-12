<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookMarked, MapPinOff } from '@lucide/vue'

import type { AnnotationHubItem, StudyNote, StudyNoteTag, StudyNotebookRef } from '@bookorbit/types'
import HighlightStylePreview from '@/features/highlight-styles/components/HighlightStylePreview'
import { useHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import NoteMarkdown from './NoteMarkdown.vue'

const props = defineProps<{
  annotation?: AnnotationHubItem | null
  note?: StudyNote | null
  tags: StudyNoteTag[]
  notebooks?: StudyNotebookRef[]
}>()

const { t } = useI18n()
const highlightStyles = useHighlightStyles()

const layers = computed(() => (props.annotation ? (highlightStyles.layersFor(props.annotation.styleId) ?? []) : []))
const passageMissing = computed(() => props.annotation?.positionStatus === 'failed')
const source = computed(() => {
  const annotation = props.annotation
  if (!annotation) return ''
  return [annotation.bookTitle, annotation.author, annotation.chapterTitle].filter(Boolean).join(' · ')
})
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="note-card">
    <template v-if="annotation">
      <div class="flex items-start gap-3">
        <span class="mt-0.5 shrink-0 rounded bg-white px-0.5 text-neutral-900">
          <HighlightStylePreview v-if="layers.length > 0" :layers="layers" :width="40" :height="24" />
          <span v-else class="block size-6 rounded-sm" :style="{ backgroundColor: annotation.color }" aria-hidden="true" />
        </span>
        <blockquote class="min-w-0 flex-1 border-l-2 border-border pl-3 font-serif text-sm italic text-foreground">
          {{ annotation.text }}
        </blockquote>
      </div>
      <p
        v-if="passageMissing"
        class="flex items-start gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-foreground"
        data-testid="passage-not-found"
      >
        <MapPinOff :size="13" class="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        {{ t('notes.passageNotFound') }}
      </p>
      <NoteMarkdown v-if="annotation.note" :source="annotation.note" />
      <p class="text-xs text-muted-foreground">{{ source }}</p>
    </template>
    <template v-else-if="note">
      <p class="text-sm font-semibold text-foreground">{{ note.title || t('notes.untitled') }}</p>
      <div class="line-clamp-6">
        <NoteMarkdown :source="note.body" />
      </div>
      <p v-if="note.bookTitle" class="text-xs text-muted-foreground">{{ t('notes.editor.aboutBook', { title: note.bookTitle }) }}</p>
    </template>

    <div v-if="tags.length > 0 || (notebooks && notebooks.length > 0)" class="flex flex-wrap gap-1">
      <span
        v-for="notebook in notebooks ?? []"
        :key="`nb-${notebook.id}`"
        class="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
      >
        <BookMarked :size="11" aria-hidden="true" />
        {{ notebook.name }}
      </span>
      <span v-for="tag in tags" :key="`t-${tag.id}`" class="rounded-full bg-muted px-2 py-0.5 text-xs text-foreground">{{ tag.name }}</span>
    </div>
  </div>
</template>
