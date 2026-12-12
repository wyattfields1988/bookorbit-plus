<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, Star } from '@lucide/vue'

import HighlightStylePreview from './HighlightStylePreview'
import { useHighlightStyles, type HighlightStyleWithCount } from '../composables/useHighlightStyles'

const emit = defineEmits<{
  apply: [style: HighlightStyleWithCount]
}>()

const { t } = useI18n()
const store = useHighlightStyles()
const { favoriteStyles, recentStyles, applicableStyles } = store
const showAll = ref(false)

onMounted(() => {
  void store.ensureLoaded()
  void store.loadRecent()
})

/** Favourites first, then recently used, then everything else behind "All styles". */
const quick = computed(() => {
  const seen = new Set(favoriteStyles.value.map((style) => style.id))
  const recent = recentStyles.value.filter((style) => !seen.has(style.id)).slice(0, 4)
  return { favorites: favoriteStyles.value, recent }
})
const quickIds = computed(() => new Set([...quick.value.favorites, ...quick.value.recent].map((style) => style.id)))
const others = computed(() => applicableStyles.value.filter((style) => !quickIds.value.has(style.id)))
const hasQuick = computed(() => quickIds.value.size > 0)
const shownOthers = computed(() => (!hasQuick.value || showAll.value ? others.value : []))

function previewLayers(style: HighlightStyleWithCount) {
  return store.layersFor(style.id) ?? []
}

function apply(style: HighlightStyleWithCount) {
  emit('apply', style)
}

function toggleAll() {
  showAll.value = !showAll.value
}

function chipTitle(style: HighlightStyleWithCount): string {
  return style.shortcut ? t('reader.selection.styleWithShortcut', { name: style.name, key: style.shortcut }) : style.name
}

const chipClass =
  'relative flex min-h-9 items-center gap-1.5 rounded-md border border-border px-1.5 text-xs text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div v-if="applicableStyles.length > 0" class="flex max-w-[20rem] flex-col gap-1 px-0.5" data-testid="selection-styles">
    <div
      v-if="quick.favorites.length > 0"
      class="flex flex-wrap gap-1"
      role="group"
      :aria-label="t('reader.selection.favoriteStyles')"
      data-testid="favorite-styles"
    >
      <button
        v-for="style in quick.favorites"
        :key="style.id"
        type="button"
        :class="chipClass"
        :title="chipTitle(style)"
        :aria-keyshortcuts="style.shortcut ? String(style.shortcut) : undefined"
        data-testid="selection-style"
        @click="apply(style)"
      >
        <HighlightStylePreview :layers="previewLayers(style)" :width="34" :height="22" />
        <span class="max-w-[7rem] truncate">{{ style.name }}</span>
        <kbd v-if="style.shortcut" class="rounded border border-border px-1 font-mono text-[10px] text-muted-foreground">{{ style.shortcut }}</kbd>
        <Star v-else :size="11" class="text-primary" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="quick.recent.length > 0"
      class="flex flex-wrap gap-1"
      role="group"
      :aria-label="t('reader.selection.recentStyles')"
      data-testid="recent-styles"
    >
      <button
        v-for="style in quick.recent"
        :key="style.id"
        type="button"
        :class="chipClass"
        :title="chipTitle(style)"
        data-testid="selection-style"
        @click="apply(style)"
      >
        <HighlightStylePreview :layers="previewLayers(style)" :width="34" :height="22" />
        <span class="max-w-[7rem] truncate">{{ style.name }}</span>
      </button>
    </div>

    <div
      v-if="shownOthers.length > 0"
      class="flex flex-wrap gap-1"
      role="group"
      :aria-label="t('reader.selection.yourStyles')"
      data-testid="all-styles"
    >
      <button
        v-for="style in shownOthers"
        :key="style.id"
        type="button"
        :class="chipClass"
        :title="chipTitle(style)"
        data-testid="selection-style"
        @click="apply(style)"
      >
        <HighlightStylePreview :layers="previewLayers(style)" :width="34" :height="22" />
        <span class="max-w-[7rem] truncate">{{ style.name }}</span>
      </button>
    </div>

    <button
      v-if="hasQuick && others.length > 0"
      type="button"
      class="flex h-8 items-center gap-1 self-start rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :aria-expanded="showAll"
      data-testid="toggle-all-styles"
      @click="toggleAll"
    >
      <ChevronDown :size="13" :class="showAll ? 'rotate-180' : ''" aria-hidden="true" />
      {{ showAll ? t('reader.selection.fewerStyles') : t('reader.selection.allStyles', { count: others.length }) }}
    </button>
  </div>
</template>
