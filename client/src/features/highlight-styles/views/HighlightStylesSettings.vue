<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDown, ArrowUp, Copy, Download, Palette, Star, Upload, X, Pencil, Plus, RotateCcw, Sparkles, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'

import {
  HIGHLIGHT_PALETTE_FILE_EXTENSION,
  HIGHLIGHT_PALETTE_NAME_MAX_LENGTH,
  HIGHLIGHT_SHORTCUT_MAX,
  HIGHLIGHT_SHORTCUT_MIN,
  HIGHLIGHT_STYLE_NAME_MAX_LENGTH,
  type HighlightPalette,
  type HighlightPaletteImportResult,
  type HighlightStyleDefinition,
} from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { triggerBlobDownload } from '@/lib/download'
import HighlightStyleEditor from '../components/HighlightStyleEditor.vue'
import HighlightStylePreview from '../components/HighlightStylePreview'
import { useHighlightStyles, type HighlightStyleWithCount } from '../composables/useHighlightStyles'

const { t } = useI18n()
const store = useHighlightStyles()
const { palettes, styles, loaded, loading, error, livePalettes } = store

/** Which editor is open: a new style in a palette, or an existing style. */
const editing = ref<{ paletteId: number; style: HighlightStyleWithCount | null } | null>(null)
const saving = ref(false)
const saveError = ref<string | null>(null)
const busy = ref(false)
const paletteToDelete = ref<HighlightPalette | null>(null)

onMounted(() => {
  void store.refresh()
})

function stylesIn(paletteId: number): HighlightStyleWithCount[] {
  return styles.value
    .filter((style) => style.paletteId === paletteId && !style.deletedAt)
    .sort((a, b) => a.sortPosition - b.sortPosition || a.id - b.id)
}

const deletedPalettes = computed(() => palettes.value.filter((palette) => palette.deletedAt))
const deletedStyles = computed(() => {
  const live = new Set(livePalettes.value.map((palette) => palette.id))
  return styles.value.filter((style) => style.deletedAt && live.has(style.paletteId))
})
const hasDeleted = computed(() => deletedPalettes.value.length > 0 || deletedStyles.value.length > 0)

function paletteName(id: number): string {
  return palettes.value.find((palette) => palette.id === id)?.name ?? ''
}

async function run(work: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try {
    await work()
  } catch {
    toast.error(t('settings.highlightStyles.saveFailed'))
  } finally {
    busy.value = false
  }
}

function handleRetry() {
  void store.refresh()
}

function handleStarter() {
  void run(() => store.createStarterPalette())
}

function handleNewPalette() {
  void run(() => store.createPalette(t('settings.highlightStyles.newPaletteName')))
}

function handleRename(palette: HighlightPalette, event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (!name || name === palette.name) {
    input.value = palette.name
    return
  }
  void run(() => store.renamePalette(palette.id, name))
}

function requestDeletePalette(palette: HighlightPalette) {
  paletteToDelete.value = palette
}

function cancelDeletePalette() {
  paletteToDelete.value = null
}

function confirmDeletePalette() {
  const palette = paletteToDelete.value
  if (!palette) return
  paletteToDelete.value = null
  void run(() => store.setPaletteDeleted(palette.id, true))
}

function restorePalette(palette: HighlightPalette) {
  void run(() => store.setPaletteDeleted(palette.id, false))
}

function openNewStyle(paletteId: number) {
  saveError.value = null
  editing.value = { paletteId, style: null }
}

function openEditStyle(style: HighlightStyleWithCount) {
  saveError.value = null
  editing.value = { paletteId: style.paletteId, style }
}

function closeEditor() {
  editing.value = null
}

async function handleSave(name: string, definition: HighlightStyleDefinition) {
  const target = editing.value
  if (!target || saving.value) return
  saving.value = true
  saveError.value = null
  try {
    if (target.style) await store.updateStyle(target.style.id, { name, definition })
    else await store.createStyle(target.paletteId, name, definition)
    editing.value = null
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : t('settings.highlightStyles.saveFailed')
  } finally {
    saving.value = false
  }
}

function moveStyle(style: HighlightStyleWithCount, delta: -1 | 1) {
  const ordered = stylesIn(style.paletteId)
  const index = ordered.findIndex((candidate) => candidate.id === style.id)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ordered.length) return
  const ids = ordered.map((candidate) => candidate.id)
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  void run(() => store.reorderStyles(style.paletteId, ids))
}

function moveStyleUp(style: HighlightStyleWithCount) {
  moveStyle(style, -1)
}

function moveStyleDown(style: HighlightStyleWithCount) {
  moveStyle(style, 1)
}

function deleteStyle(style: HighlightStyleWithCount) {
  if (editing.value?.style?.id === style.id) editing.value = null
  void run(() => store.setStyleDeleted(style.id, true))
}

function restoreStyle(style: HighlightStyleWithCount) {
  void run(() => store.setStyleDeleted(style.id, false))
}

function duplicateStyle(style: HighlightStyleWithCount) {
  void run(() =>
    store.duplicateStyle(style.id, t('settings.highlightStyles.copyName', { name: style.name }).slice(0, HIGHLIGHT_STYLE_NAME_MAX_LENGTH)),
  )
}

function duplicatePalette(palette: HighlightPalette) {
  void run(() =>
    store.duplicatePalette(palette.id, t('settings.highlightStyles.copyName', { name: palette.name }).slice(0, HIGHLIGHT_PALETTE_NAME_MAX_LENGTH)),
  )
}

function movePalette(palette: HighlightPalette, delta: -1 | 1) {
  const ids = livePalettes.value.map((candidate) => candidate.id)
  const index = ids.indexOf(palette.id)
  const target = index + delta
  if (index < 0 || target < 0 || target >= ids.length) return
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  void run(() => store.reorderPalettes(ids))
}

function movePaletteUp(palette: HighlightPalette) {
  movePalette(palette, -1)
}

function movePaletteDown(palette: HighlightPalette) {
  movePalette(palette, 1)
}

const SHORTCUT_KEYS = Array.from({ length: HIGHLIGHT_SHORTCUT_MAX - HIGHLIGHT_SHORTCUT_MIN + 1 }, (_, index) => HIGHLIGHT_SHORTCUT_MIN + index)
/** Palette files are small; anything larger is not one of ours. */
const MAX_IMPORT_BYTES = 1024 * 1024

const importInput = ref<HTMLInputElement | null>(null)
const importReport = ref<HighlightPaletteImportResult | null>(null)
const importError = ref<string | null>(null)

function toggleFavorite(style: HighlightStyleWithCount) {
  void run(() => store.setFavorite(style.id, !style.isFavorite))
}

function changeShortcut(style: HighlightStyleWithCount, event: Event) {
  const value = (event.target as HTMLSelectElement).value
  void run(() => store.setShortcut(style.id, value ? Number(value) : null))
}

function fileNameFor(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'palette'}${HIGHLIGHT_PALETTE_FILE_EXTENSION}`
}

function exportPalette(palette: HighlightPalette) {
  void run(async () => {
    const file = await store.exportPalette(palette.id)
    triggerBlobDownload(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), fileNameFor(palette.name))
  })
}

function chooseImportFile() {
  importInput.value?.click()
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  importReport.value = null
  importError.value = null
  if (file.size > MAX_IMPORT_BYTES) {
    importError.value = t('settings.highlightStyles.import.tooLarge')
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    importError.value = t('settings.highlightStyles.import.notJson')
    return
  }
  busy.value = true
  try {
    importReport.value = await store.importPalette(parsed)
  } catch (e) {
    importError.value = e instanceof Error ? e.message : t('settings.highlightStyles.import.failed')
  } finally {
    busy.value = false
  }
}

function dismissImportReport() {
  importReport.value = null
  importError.value = null
}

function previewLayers(style: HighlightStyleWithCount) {
  return store.layersFor(style.id) ?? []
}

function isEditingInPalette(paletteId: number): boolean {
  return editing.value?.paletteId === paletteId
}

const iconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const outlineButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="flex flex-col gap-6" data-testid="highlight-styles-settings">
    <header class="flex flex-col gap-1.5">
      <h1 class="font-serif text-2xl font-semibold text-foreground">{{ t('settings.highlightStyles.title') }}</h1>
      <p class="max-w-3xl text-sm text-muted-foreground">{{ t('settings.highlightStyles.description') }}</p>
    </header>

    <div v-if="error && !loaded" class="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
      <span class="text-destructive">{{ t('settings.highlightStyles.loadFailed') }}</span>
      <button type="button" :class="outlineButtonClass" @click="handleRetry">{{ t('settings.highlightStyles.retry') }}</button>
    </div>

    <template v-else-if="loaded || !loading">
      <div class="flex flex-wrap gap-2">
        <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="starter-palette" @click="handleStarter">
          <Sparkles :size="14" />
          {{ t('settings.highlightStyles.starter') }}
        </button>
        <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="new-palette" @click="handleNewPalette">
          <Plus :size="14" />
          {{ t('settings.highlightStyles.newPalette') }}
        </button>
        <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="import-palette" @click="chooseImportFile">
          <Upload :size="14" />
          {{ t('settings.highlightStyles.import.button') }}
        </button>
        <input
          ref="importInput"
          type="file"
          accept=".json,application/json"
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          data-testid="import-palette-input"
          @change="handleImportFile"
        />
      </div>

      <div
        v-if="importReport || importError"
        class="flex items-start gap-3 rounded-lg border border-border bg-card p-3 text-sm"
        role="status"
        data-testid="import-report"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <p v-if="importError" class="text-destructive">{{ importError }}</p>
          <template v-else-if="importReport">
            <p class="font-medium text-foreground">
              {{
                t(
                  'settings.highlightStyles.import.done',
                  { name: importReport.palette.name, count: importReport.importedCount },
                  importReport.importedCount,
                )
              }}
            </p>
            <p v-for="problem in importReport.trimmed" :key="`t-${problem.position}`" class="text-xs text-muted-foreground">
              {{ t('settings.highlightStyles.import.trimmed', { name: problem.name }) }}
            </p>
            <p v-for="problem in importReport.skipped" :key="`s-${problem.position}`" class="text-xs text-muted-foreground">
              {{ t('settings.highlightStyles.import.skipped', { name: problem.name || '#' + problem.position, reason: problem.reason }) }}
            </p>
          </template>
        </div>
        <button type="button" :class="iconButtonClass" :aria-label="t('settings.highlightStyles.import.dismiss')" @click="dismissImportReport">
          <X :size="15" />
        </button>
      </div>

      <div
        v-if="livePalettes.length === 0"
        class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-10 text-center"
      >
        <Palette :size="28" class="text-muted-foreground" />
        <p class="text-sm font-medium text-foreground">{{ t('settings.highlightStyles.empty.title') }}</p>
        <p class="max-w-md text-xs text-muted-foreground">{{ t('settings.highlightStyles.empty.body') }}</p>
      </div>

      <section
        v-for="(palette, paletteIndex) in livePalettes"
        :key="palette.id"
        class="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
        data-testid="highlight-palette"
      >
        <div class="flex flex-wrap items-center gap-2">
          <input
            :value="palette.name"
            type="text"
            :maxlength="HIGHLIGHT_PALETTE_NAME_MAX_LENGTH"
            class="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 font-serif text-lg font-semibold text-foreground hover:border-input focus:border-input focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :aria-label="t('settings.highlightStyles.renamePalette')"
            @change="handleRename(palette, $event)"
          />
          <button type="button" :class="outlineButtonClass" :disabled="busy" data-testid="new-style" @click="openNewStyle(palette.id)">
            <Plus :size="14" />
            {{ t('settings.highlightStyles.newStyle') }}
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy || paletteIndex === 0"
            :aria-label="t('settings.highlightStyles.movePaletteUp')"
            @click="movePaletteUp(palette)"
          >
            <ArrowUp :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy || paletteIndex === livePalettes.length - 1"
            :aria-label="t('settings.highlightStyles.movePaletteDown')"
            @click="movePaletteDown(palette)"
          >
            <ArrowDown :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy"
            :aria-label="t('settings.highlightStyles.exportPalette')"
            data-testid="export-palette"
            @click="exportPalette(palette)"
          >
            <Download :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy"
            :aria-label="t('settings.highlightStyles.duplicatePalette')"
            data-testid="duplicate-palette"
            @click="duplicatePalette(palette)"
          >
            <Copy :size="15" />
          </button>
          <button
            type="button"
            :class="iconButtonClass"
            :disabled="busy"
            :aria-label="t('settings.highlightStyles.deletePalette')"
            @click="requestDeletePalette(palette)"
          >
            <Trash2 :size="15" />
          </button>
        </div>

        <ul class="flex flex-col divide-y divide-border/60">
          <li
            v-for="(style, index) in stylesIn(palette.id)"
            :key="style.id"
            class="flex flex-wrap items-center gap-3 py-2"
            data-testid="highlight-style"
          >
            <span class="rounded-md bg-white px-1 text-neutral-900">
              <HighlightStylePreview :layers="previewLayers(style)" :width="64" :height="28" :label="style.name" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-foreground">{{ style.name }}</p>
              <p class="text-xs text-muted-foreground">
                {{ t('settings.highlightStyles.usage', { count: style.annotationCount ?? 0 }, style.annotationCount ?? 0) }}
                <span aria-hidden="true"> · </span>
                <span class="inline-flex items-center gap-1">
                  <span class="inline-block size-2.5 rounded-full" :style="{ background: style.fallbackColor }" aria-hidden="true" />
                  {{ t('settings.highlightStyles.fallback', { color: style.fallbackColor }) }}
                </span>
              </p>
            </div>
            <div class="flex flex-wrap items-center">
              <button
                type="button"
                :class="iconButtonClass"
                :disabled="busy"
                :aria-pressed="style.isFavorite"
                :aria-label="t('settings.highlightStyles.favorite', { name: style.name })"
                data-testid="favorite-style"
                @click="toggleFavorite(style)"
              >
                <Star :size="15" :class="style.isFavorite ? 'fill-primary text-primary' : ''" />
              </button>
              <select
                :value="style.shortcut ?? ''"
                class="h-9 rounded-md border border-input bg-background px-1.5 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :disabled="busy"
                :aria-label="t('settings.highlightStyles.shortcut', { name: style.name })"
                data-testid="style-shortcut"
                @change="changeShortcut(style, $event)"
              >
                <option value="">{{ t('settings.highlightStyles.noShortcut') }}</option>
                <option v-for="key in SHORTCUT_KEYS" :key="key" :value="key">{{ t('settings.highlightStyles.shortcutKey', { key }) }}</option>
              </select>
              <button
                type="button"
                :class="iconButtonClass"
                :disabled="busy || index === 0"
                :aria-label="t('settings.highlightStyles.moveUp', { name: style.name })"
                @click="moveStyleUp(style)"
              >
                <ArrowUp :size="15" />
              </button>
              <button
                type="button"
                :class="iconButtonClass"
                :disabled="busy || index === stylesIn(palette.id).length - 1"
                :aria-label="t('settings.highlightStyles.moveDown', { name: style.name })"
                @click="moveStyleDown(style)"
              >
                <ArrowDown :size="15" />
              </button>
              <button
                type="button"
                :class="iconButtonClass"
                :aria-label="t('settings.highlightStyles.editStyle', { name: style.name })"
                data-testid="edit-style"
                @click="openEditStyle(style)"
              >
                <Pencil :size="15" />
              </button>
              <button
                type="button"
                :class="iconButtonClass"
                :disabled="busy"
                :aria-label="t('settings.highlightStyles.duplicateStyle', { name: style.name })"
                data-testid="duplicate-style"
                @click="duplicateStyle(style)"
              >
                <Copy :size="15" />
              </button>
              <button
                type="button"
                :class="iconButtonClass"
                :disabled="busy"
                :aria-label="t('settings.highlightStyles.deleteStyle', { name: style.name })"
                @click="deleteStyle(style)"
              >
                <Trash2 :size="15" />
              </button>
            </div>
          </li>
        </ul>

        <HighlightStyleEditor
          v-if="isEditingInPalette(palette.id)"
          :key="editing?.style?.id ?? 'new'"
          :initial-name="editing?.style?.name"
          :initial-definition="editing?.style?.definition"
          :saving="saving"
          :error="saveError"
          @save="handleSave"
          @cancel="closeEditor"
        />
      </section>

      <section v-if="hasDeleted" class="flex flex-col gap-2 rounded-lg border border-border p-4" data-testid="deleted-styles">
        <h2 class="text-sm font-semibold text-foreground">{{ t('settings.highlightStyles.deleted.title') }}</h2>
        <ul class="flex flex-col divide-y divide-border/60">
          <li v-for="palette in deletedPalettes" :key="`p-${palette.id}`" class="flex items-center gap-3 py-2 text-sm">
            <span class="text-xs uppercase tracking-wide text-muted-foreground">{{ t('settings.highlightStyles.deleted.palette') }}</span>
            <span class="min-w-0 flex-1 truncate text-foreground">{{ palette.name }}</span>
            <button type="button" :class="outlineButtonClass" :disabled="busy" @click="restorePalette(palette)">
              <RotateCcw :size="14" />
              {{ t('settings.highlightStyles.deleted.restore') }}
            </button>
          </li>
          <li v-for="style in deletedStyles" :key="`s-${style.id}`" class="flex items-center gap-3 py-2 text-sm">
            <span class="text-xs uppercase tracking-wide text-muted-foreground">{{ t('settings.highlightStyles.deleted.style') }}</span>
            <span class="min-w-0 flex-1 truncate text-foreground"
              >{{ style.name }} <span class="text-muted-foreground">({{ paletteName(style.paletteId) }})</span></span
            >
            <button type="button" :class="outlineButtonClass" :disabled="busy" @click="restoreStyle(style)">
              <RotateCcw :size="14" />
              {{ t('settings.highlightStyles.deleted.restore') }}
            </button>
          </li>
        </ul>
      </section>
    </template>

    <ConfirmDialog
      :open="paletteToDelete !== null"
      :title="t('settings.highlightStyles.deletePalette')"
      :description="t('settings.highlightStyles.confirmDeletePalette', { name: paletteToDelete?.name ?? '' })"
      :confirm-label="t('settings.highlightStyles.deletePalette')"
      @confirm="confirmDeletePalette"
      @cancel="cancelDeletePalette"
    />
  </div>
</template>
