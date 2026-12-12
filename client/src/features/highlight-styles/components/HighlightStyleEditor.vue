<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/vue'

import {
  HIGHLIGHT_BOX_CORNERS,
  HIGHLIGHT_BOX_LINES,
  HIGHLIGHT_LAYER_TYPES,
  HIGHLIGHT_MARGIN_SIDES,
  HIGHLIGHT_PATTERN_POSITIONS,
  HIGHLIGHT_PATTERN_SHAPES,
  HIGHLIGHT_STYLE_MAX_LAYERS,
  HIGHLIGHT_STYLE_NAME_MAX_LENGTH,
  HIGHLIGHT_STYLE_SCHEMA_VERSION,
  HIGHLIGHT_SYMBOL_PATHS,
  HIGHLIGHT_SYMBOL_PLACEMENTS,
  HIGHLIGHT_SYMBOL_SCALE_MAX,
  HIGHLIGHT_SYMBOL_SCALE_MIN,
  HIGHLIGHT_SYMBOLS,
  HIGHLIGHT_THICKNESS_MAX,
  HIGHLIGHT_THICKNESS_MIN,
  HIGHLIGHT_UNDERLINE_LINES,
  highlightTextEffect,
  validateHighlightStyleDefinition,
  type HighlightLayer,
  type HighlightLayerType,
  type HighlightPatternShape,
  type HighlightStyleDefinition,
  type HighlightSymbol,
} from '@bookorbit/types'
import { contrastRatio, READABLE_CONTRAST } from '../lib/contrast'
import { PREVIEW_PAGE_OPTIONS, PREVIEW_PAGES, type PreviewPage } from '../lib/preview-pages'
import HighlightStyleLivePreview from './HighlightStyleLivePreview.vue'
import HighlightStylePreview from './HighlightStylePreview'

const props = defineProps<{
  /** Existing style to edit; omit to create one. */
  initialName?: string
  initialDefinition?: HighlightStyleDefinition
  saving?: boolean
  error?: string | null
}>()

const emit = defineEmits<{
  save: [name: string, definition: HighlightStyleDefinition]
  cancel: []
}>()

const { t } = useI18n()

const DEFAULT_LAYERS: Record<HighlightLayerType, HighlightLayer> = {
  fill: { type: 'fill', color: '#E5B563', opacity: 0.35 },
  underline: { type: 'underline', color: '#A76539', thickness: 2, line: 'solid' },
  strike: { type: 'strike', color: '#B7A99A', thickness: 2 },
  box: { type: 'box', color: '#E5B563', thickness: 2, line: 'solid', corners: 'rounded' },
  marginBar: { type: 'marginBar', color: '#E5B563', thickness: 3, side: 'left' },
  symbol: { type: 'symbol', symbol: 'star', color: '#F4A340', scale: 0.8, placement: 'start' },
  pattern: { type: 'pattern', shape: 'wave', color: '#F4A340', thickness: 1.5, position: 'under' },
  text: { type: 'text', color: '#B45309', emphasis: false },
}

/** Style colours are data the user picks, not UI theme colours. */
const SWATCHES = [
  '#E5B563',
  '#F4A340',
  '#A76539',
  '#B45309',
  '#F87171',
  '#FACC15',
  '#4ADE80',
  '#2DD4BF',
  '#38BDF8',
  '#818CF8',
  '#C084FC',
  '#F472B6',
  '#94A3B8',
  '#1F2937',
] as const

const name = ref('')
const layers = ref<HighlightLayer[]>([])
const newLayerType = ref<HighlightLayerType>('fill')
const localError = ref<string | null>(null)
const page = ref<PreviewPage>('light')
const passage = ref('')

watch(
  () => [props.initialName, props.initialDefinition] as const,
  ([initialName, initialDefinition]) => {
    name.value = initialName ?? ''
    layers.value = initialDefinition ? initialDefinition.layers.map((layer) => ({ ...layer })) : [{ ...DEFAULT_LAYERS.fill }]
    localError.value = null
  },
  { immediate: true },
)

const canAddLayer = computed(() => layers.value.length < HIGHLIGHT_STYLE_MAX_LAYERS)
const hasTextLayer = computed(() => layers.value.some((layer) => layer.type === 'text'))
const addableTypes = computed(() => HIGHLIGHT_LAYER_TYPES.filter((type) => type !== 'text' || !hasTextLayer.value))
const shownError = computed(() => localError.value ?? props.error ?? null)
const currentPage = computed(() => PREVIEW_PAGES[page.value])
const previewPassage = computed(() => passage.value.trim() || t('settings.highlightStyles.editor.previewText'))

const contrastWarning = computed(() => {
  const effect = highlightTextEffect(layers.value)
  if (!effect) return null
  const ratio = contrastRatio(effect.color, currentPage.value.background)
  if (ratio >= READABLE_CONTRAST) return null
  return t('settings.highlightStyles.editor.lowContrast', {
    page: t(`settings.highlightStyles.editor.pages.${page.value}`).toLowerCase(),
    ratio: ratio.toFixed(1),
  })
})

watch(addableTypes, (types) => {
  if (!types.includes(newLayerType.value)) newLayerType.value = types[0] ?? 'fill'
})

function addLayer() {
  if (!canAddLayer.value || !addableTypes.value.includes(newLayerType.value)) return
  layers.value = [...layers.value, { ...DEFAULT_LAYERS[newLayerType.value] }]
}

function removeLayer(index: number) {
  layers.value = layers.value.filter((_, i) => i !== index)
}

function moveLayer(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= layers.value.length) return
  const next = [...layers.value]
  ;[next[index], next[target]] = [next[target]!, next[index]!]
  layers.value = next
}

function moveLayerUp(index: number) {
  moveLayer(index, -1)
}

function moveLayerDown(index: number) {
  moveLayer(index, 1)
}

function setLayer(index: number, patch: Partial<HighlightLayer>) {
  layers.value = layers.value.map((layer, i) => (i === index ? ({ ...layer, ...patch } as HighlightLayer) : layer))
}

function onColor(index: number, event: Event) {
  setLayer(index, { color: (event.target as HTMLInputElement).value.toUpperCase() })
}

function pickSwatch(index: number, color: string) {
  setLayer(index, { color })
}

function onNumber(index: number, key: 'opacity' | 'thickness' | 'scale', event: Event) {
  setLayer(index, { [key]: Number((event.target as HTMLInputElement).value) } as Partial<HighlightLayer>)
}

function onChoice(index: number, key: 'line' | 'corners' | 'side' | 'placement' | 'position', event: Event) {
  setLayer(index, { [key]: (event.target as HTMLSelectElement).value } as Partial<HighlightLayer>)
}

function pickSymbol(index: number, symbol: HighlightSymbol) {
  setLayer(index, { symbol } as Partial<HighlightLayer>)
}

function pickPattern(index: number, shape: HighlightPatternShape) {
  setLayer(index, { shape } as Partial<HighlightLayer>)
}

function onEmphasis(index: number, event: Event) {
  setLayer(index, { emphasis: (event.target as HTMLInputElement).checked } as Partial<HighlightLayer>)
}

function selectPage(next: PreviewPage) {
  page.value = next
}

function patternSample(index: number, shape: HighlightPatternShape): HighlightLayer[] {
  const layer = layers.value[index]
  return [{ type: 'pattern', shape, color: layer?.color ?? '#F4A340', thickness: 1.5, position: 'under' }]
}

function handleSave() {
  const trimmed = name.value.trim()
  if (!trimmed) {
    localError.value = t('settings.highlightStyles.editor.nameRequired')
    return
  }
  if (layers.value.length === 0) {
    localError.value = t('settings.highlightStyles.editor.layerRequired')
    return
  }
  const result = validateHighlightStyleDefinition({ schemaVersion: HIGHLIGHT_STYLE_SCHEMA_VERSION, layers: layers.value })
  if (!result.ok) {
    localError.value = result.errors.join(' ')
    return
  }
  localError.value = null
  emit('save', trimmed, result.definition)
}

function handleCancel() {
  emit('cancel')
}

const fieldClass =
  'h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const iconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const choiceClass =
  'flex h-10 min-w-10 items-center justify-center rounded-md border border-input bg-background px-1.5 text-foreground transition-colors hover:bg-muted aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const labelClass = 'flex items-center gap-1.5 text-xs text-muted-foreground'
</script>

<template>
  <form class="flex flex-col gap-4 rounded-lg border border-border bg-card p-4" data-testid="highlight-style-editor" @submit.prevent="handleSave">
    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <!-- On a phone the preview comes first, so changes are visible above the controls. -->
      <section class="flex flex-col gap-3 lg:order-2" :aria-label="t('settings.highlightStyles.editor.preview')">
        <div class="flex flex-col gap-3 lg:sticky lg:top-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm font-medium text-foreground">{{ t('settings.highlightStyles.editor.preview') }}</p>
            <div class="flex gap-1" role="group" :aria-label="t('settings.highlightStyles.editor.page')">
              <button
                v-for="option in PREVIEW_PAGE_OPTIONS"
                :key="option"
                type="button"
                class="h-8 rounded-md border border-input px-2.5 text-xs text-foreground transition-colors hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-pressed="page === option"
                :data-testid="`preview-page-${option}`"
                @click="selectPage(option)"
              >
                {{ t(`settings.highlightStyles.editor.pages.${option}`) }}
              </button>
            </div>
          </div>
          <HighlightStyleLivePreview
            :layers="layers"
            :before="t('settings.highlightStyles.editor.previewBefore')"
            :passage="previewPassage"
            :after="t('settings.highlightStyles.editor.previewAfter')"
            :page-background="currentPage.background"
            :page-text="currentPage.text"
          />
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {{ t('settings.highlightStyles.editor.samplePassage') }}
            <input
              v-model="passage"
              type="text"
              maxlength="200"
              :placeholder="t('settings.highlightStyles.editor.previewText')"
              :class="fieldClass"
            />
          </label>
          <p
            v-if="contrastWarning"
            class="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2 text-xs text-foreground"
            role="status"
            data-testid="contrast-warning"
          >
            <AlertTriangle :size="14" class="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
            {{ contrastWarning }}
          </p>
        </div>
      </section>

      <div class="flex flex-col gap-4 lg:order-1">
        <div class="flex flex-col gap-1.5">
          <label for="highlight-style-name" class="text-sm font-medium text-foreground">{{ t('settings.highlightStyles.editor.name') }}</label>
          <input
            id="highlight-style-name"
            v-model="name"
            type="text"
            :maxlength="HIGHLIGHT_STYLE_NAME_MAX_LENGTH"
            :placeholder="t('settings.highlightStyles.editor.namePlaceholder')"
            :class="fieldClass"
          />
        </div>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-sm font-medium text-foreground">{{ t('settings.highlightStyles.editor.layers') }}</legend>
          <p class="text-xs text-muted-foreground">{{ t('settings.highlightStyles.editor.layersHint', { max: HIGHLIGHT_STYLE_MAX_LAYERS }) }}</p>

          <ol class="flex flex-col gap-2">
            <li
              v-for="(layer, index) in layers"
              :key="index"
              class="flex flex-col gap-3 rounded-md border border-border bg-background/40 p-3"
              data-testid="highlight-layer"
            >
              <div class="flex items-center gap-2">
                <span class="text-sm font-medium text-foreground">{{ t(`settings.highlightStyles.editor.types.${layer.type}`) }}</span>
                <div class="ms-auto flex items-center">
                  <button
                    type="button"
                    :class="iconButtonClass"
                    :disabled="index === 0"
                    :aria-label="t('settings.highlightStyles.editor.moveLayerUp')"
                    @click="moveLayerUp(index)"
                  >
                    <ArrowUp :size="15" />
                  </button>
                  <button
                    type="button"
                    :class="iconButtonClass"
                    :disabled="index === layers.length - 1"
                    :aria-label="t('settings.highlightStyles.editor.moveLayerDown')"
                    @click="moveLayerDown(index)"
                  >
                    <ArrowDown :size="15" />
                  </button>
                  <button
                    type="button"
                    :class="iconButtonClass"
                    :aria-label="t('settings.highlightStyles.editor.removeLayer')"
                    @click="removeLayer(index)"
                  >
                    <Trash2 :size="15" />
                  </button>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-1.5" role="group" :aria-label="t('settings.highlightStyles.editor.color')">
                <button
                  v-for="swatch in SWATCHES"
                  :key="swatch"
                  type="button"
                  class="size-7 rounded-full border border-border transition-transform hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-card focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :style="{ backgroundColor: swatch }"
                  :aria-pressed="layer.color === swatch"
                  :aria-label="t('settings.highlightStyles.editor.useColor', { color: swatch })"
                  @click="pickSwatch(index, swatch)"
                />
                <input
                  type="color"
                  :value="layer.color"
                  class="h-8 w-10 cursor-pointer rounded-md border border-input bg-background p-0.5"
                  :aria-label="t('settings.highlightStyles.editor.customColor')"
                  @input="onColor(index, $event)"
                />
              </div>

              <div
                v-if="layer.type === 'symbol'"
                class="flex flex-wrap gap-1.5"
                role="group"
                :aria-label="t('settings.highlightStyles.editor.symbol')"
              >
                <button
                  v-for="symbol in HIGHLIGHT_SYMBOLS"
                  :key="symbol"
                  type="button"
                  :class="choiceClass"
                  :aria-pressed="layer.symbol === symbol"
                  :aria-label="t(`settings.highlightStyles.editor.symbols.${symbol}`)"
                  :title="t(`settings.highlightStyles.editor.symbols.${symbol}`)"
                  :data-testid="`symbol-${symbol}`"
                  @click="pickSymbol(index, symbol)"
                >
                  <svg viewBox="0 0 24 24" class="size-5" aria-hidden="true">
                    <path
                      v-for="(part, partIndex) in HIGHLIGHT_SYMBOL_PATHS[symbol]"
                      :key="partIndex"
                      :d="part.d"
                      :fill="part.mode === 'fill' ? layer.color : 'none'"
                      :stroke="part.mode === 'stroke' ? layer.color : 'none'"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </button>
              </div>

              <div
                v-if="layer.type === 'pattern'"
                class="flex flex-wrap gap-1.5"
                role="group"
                :aria-label="t('settings.highlightStyles.editor.pattern')"
              >
                <button
                  v-for="shape in HIGHLIGHT_PATTERN_SHAPES"
                  :key="shape"
                  type="button"
                  :class="choiceClass"
                  :aria-pressed="layer.shape === shape"
                  :aria-label="t(`settings.highlightStyles.editor.patterns.${shape}`)"
                  :title="t(`settings.highlightStyles.editor.patterns.${shape}`)"
                  :data-testid="`pattern-${shape}`"
                  @click="pickPattern(index, shape)"
                >
                  <HighlightStylePreview :layers="patternSample(index, shape)" text="" :width="52" :height="26" />
                </button>
              </div>

              <div class="flex flex-wrap items-center gap-3">
                <label v-if="layer.type === 'fill'" :class="labelClass">
                  {{ t('settings.highlightStyles.editor.opacity') }}
                  <input
                    type="range"
                    min="0.05"
                    max="1"
                    step="0.05"
                    :value="layer.opacity"
                    class="w-24 accent-primary"
                    @input="onNumber(index, 'opacity', $event)"
                  />
                </label>

                <label v-if="layer.type === 'symbol'" :class="labelClass">
                  {{ t('settings.highlightStyles.editor.size') }}
                  <input
                    type="range"
                    :min="HIGHLIGHT_SYMBOL_SCALE_MIN"
                    :max="HIGHLIGHT_SYMBOL_SCALE_MAX"
                    step="0.05"
                    :value="layer.scale"
                    class="w-24 accent-primary"
                    @input="onNumber(index, 'scale', $event)"
                  />
                </label>

                <label v-if="layer.type !== 'fill' && layer.type !== 'symbol' && layer.type !== 'text'" :class="labelClass">
                  {{ t('settings.highlightStyles.editor.thickness') }}
                  <input
                    type="range"
                    :min="HIGHLIGHT_THICKNESS_MIN"
                    :max="HIGHLIGHT_THICKNESS_MAX"
                    step="0.5"
                    :value="layer.thickness"
                    class="w-24 accent-primary"
                    @input="onNumber(index, 'thickness', $event)"
                  />
                </label>

                <select
                  v-if="layer.type === 'underline'"
                  :value="layer.line"
                  :class="fieldClass"
                  :aria-label="t('settings.highlightStyles.editor.line')"
                  @change="onChoice(index, 'line', $event)"
                >
                  <option v-for="line in HIGHLIGHT_UNDERLINE_LINES" :key="line" :value="line">
                    {{ t(`settings.highlightStyles.editor.lines.${line}`) }}
                  </option>
                </select>

                <template v-if="layer.type === 'box'">
                  <select
                    :value="layer.line"
                    :class="fieldClass"
                    :aria-label="t('settings.highlightStyles.editor.line')"
                    @change="onChoice(index, 'line', $event)"
                  >
                    <option v-for="line in HIGHLIGHT_BOX_LINES" :key="line" :value="line">
                      {{ t(`settings.highlightStyles.editor.lines.${line}`) }}
                    </option>
                  </select>
                  <select
                    :value="layer.corners"
                    :class="fieldClass"
                    :aria-label="t('settings.highlightStyles.editor.corners')"
                    @change="onChoice(index, 'corners', $event)"
                  >
                    <option v-for="corners in HIGHLIGHT_BOX_CORNERS" :key="corners" :value="corners">
                      {{ t(`settings.highlightStyles.editor.cornerOptions.${corners}`) }}
                    </option>
                  </select>
                </template>

                <select
                  v-if="layer.type === 'marginBar'"
                  :value="layer.side"
                  :class="fieldClass"
                  :aria-label="t('settings.highlightStyles.editor.side')"
                  @change="onChoice(index, 'side', $event)"
                >
                  <option v-for="side in HIGHLIGHT_MARGIN_SIDES" :key="side" :value="side">
                    {{ t(`settings.highlightStyles.editor.sides.${side}`) }}
                  </option>
                </select>

                <select
                  v-if="layer.type === 'symbol'"
                  :value="layer.placement"
                  :class="fieldClass"
                  :aria-label="t('settings.highlightStyles.editor.placement')"
                  data-testid="symbol-placement"
                  @change="onChoice(index, 'placement', $event)"
                >
                  <option v-for="placement in HIGHLIGHT_SYMBOL_PLACEMENTS" :key="placement" :value="placement">
                    {{ t(`settings.highlightStyles.editor.placements.${placement}`) }}
                  </option>
                </select>

                <select
                  v-if="layer.type === 'pattern'"
                  :value="layer.position"
                  :class="fieldClass"
                  :aria-label="t('settings.highlightStyles.editor.position')"
                  @change="onChoice(index, 'position', $event)"
                >
                  <option v-for="position in HIGHLIGHT_PATTERN_POSITIONS" :key="position" :value="position">
                    {{ t(`settings.highlightStyles.editor.positions.${position}`) }}
                  </option>
                </select>

                <template v-if="layer.type === 'text'">
                  <label class="flex items-center gap-2 text-sm text-foreground">
                    <input type="checkbox" :checked="layer.emphasis" class="size-4 accent-primary" @change="onEmphasis(index, $event)" />
                    {{ t('settings.highlightStyles.editor.emphasis') }}
                  </label>
                  <p class="w-full text-xs text-muted-foreground">
                    {{ t('settings.highlightStyles.editor.emphasisHint') }} {{ t('settings.highlightStyles.editor.textOnly') }}
                  </p>
                </template>
              </div>
            </li>
          </ol>

          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="newLayerType"
              :class="fieldClass"
              :aria-label="t('settings.highlightStyles.editor.addLayer')"
              :disabled="!canAddLayer"
              data-testid="new-layer-type"
            >
              <option v-for="type in addableTypes" :key="type" :value="type">{{ t(`settings.highlightStyles.editor.types.${type}`) }}</option>
            </select>
            <button
              type="button"
              class="inline-flex h-9 items-center gap-1.5 rounded-md border border-input px-3 text-sm text-foreground transition-colors hover:bg-muted disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :disabled="!canAddLayer"
              data-testid="add-layer"
              @click="addLayer"
            >
              <Plus :size="14" />
              {{ t('settings.highlightStyles.editor.addLayer') }}
            </button>
          </div>
        </fieldset>
      </div>
    </div>

    <p v-if="shownError" class="text-sm text-destructive" role="alert">{{ shownError }}</p>

    <div class="flex items-center justify-end gap-2">
      <button
        type="button"
        class="h-9 rounded-md border border-input px-4 text-sm text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @click="handleCancel"
      >
        {{ t('settings.highlightStyles.editor.cancel') }}
      </button>
      <button
        type="submit"
        class="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :disabled="saving"
        data-testid="save-style"
      >
        {{ saving ? t('settings.highlightStyles.editor.saving') : t('settings.highlightStyles.editor.save') }}
      </button>
    </div>
  </form>
</template>
