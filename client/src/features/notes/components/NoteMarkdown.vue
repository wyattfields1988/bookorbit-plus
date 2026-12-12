<script setup lang="ts">
import { computed } from 'vue'

import { renderNoteMarkdown } from '../lib/note-markdown'

const props = defineProps<{ source: string | null | undefined }>()

const html = computed(() => renderNoteMarkdown(props.source))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- escaped, then sanitized by renderNoteMarkdown (DOMPurify) -->
  <div class="note-markdown text-sm leading-relaxed text-foreground" data-testid="note-markdown" v-html="html" />
</template>

<style scoped>
.note-markdown :deep(p),
.note-markdown :deep(ul),
.note-markdown :deep(ol),
.note-markdown :deep(blockquote) {
  margin: 0 0 0.6em;
}
.note-markdown :deep(:last-child) {
  margin-bottom: 0;
}
.note-markdown :deep(h1),
.note-markdown :deep(h2),
.note-markdown :deep(h3) {
  margin: 0.4em 0;
  font-family: var(--app-font-serif);
  font-weight: 600;
}
.note-markdown :deep(h1) {
  font-size: 1.25em;
}
.note-markdown :deep(h2) {
  font-size: 1.12em;
}
.note-markdown :deep(ul) {
  list-style: disc;
  padding-left: 1.4em;
}
.note-markdown :deep(ol) {
  list-style: decimal;
  padding-left: 1.4em;
}
.note-markdown :deep(blockquote) {
  border-left: 2px solid var(--border);
  padding-left: 0.75em;
  font-style: italic;
  color: var(--muted-foreground);
}
.note-markdown :deep(code) {
  border-radius: 0.25rem;
  background: var(--muted);
  padding: 0 0.25em;
  font-size: 0.9em;
}
.note-markdown :deep(a) {
  color: var(--primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.note-markdown :deep(hr) {
  margin: 0.8em 0;
  border-color: var(--border);
}
</style>
