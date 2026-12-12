<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { composeHighlightSvg, highlightTextEffect, type HighlightLayer, type HighlightSvgNode } from '@bookorbit/types'
import HighlightSvgTree from './HighlightSvgTree'

const props = defineProps<{
  layers: readonly HighlightLayer[]
  /** Words around the highlighted passage, so wrapping and spacing look like a real page. */
  before: string
  passage: string
  after: string
  pageBackground: string
  pageText: string
}>()

const container = ref<HTMLElement | null>(null)
const marked = ref<HTMLElement | null>(null)
const overlay = ref<HighlightSvgNode | null>(null)
const size = ref({ width: 0, height: 0 })

const textEffect = computed(() => highlightTextEffect(props.layers))
const passageStyle = computed(() => {
  const effect = textEffect.value
  if (!effect) return undefined
  return {
    color: effect.color,
    textShadow: effect.emphasis ? `0.35px 0 0 ${effect.color}, -0.35px 0 0 ${effect.color}` : undefined,
  }
})
const pageStyle = computed(() => ({ backgroundColor: props.pageBackground, color: props.pageText }))

// The overlay is measured from the real line boxes, exactly like the reader does.
function measure() {
  const box = container.value
  const span = marked.value
  if (!box || !span) return
  const origin = box.getBoundingClientRect()
  size.value = { width: origin.width, height: origin.height }
  const rects = Array.from(span.getClientRects()).map((rect) => ({
    left: rect.left - origin.left,
    top: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
  }))
  overlay.value = composeHighlightSvg(props.layers, rects)
}

let observer: ResizeObserver | null = null
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && container.value) {
    observer = new ResizeObserver(measure)
    observer.observe(container.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())

watch(
  () => [props.layers, props.passage, props.before, props.after],
  () => void nextTick(measure),
  { deep: true },
)
</script>

<template>
  <div
    ref="container"
    class="relative overflow-visible rounded-md px-6 py-4 font-serif text-base leading-relaxed"
    :style="pageStyle"
    data-testid="live-preview"
  >
    <p>
      {{ before }}
      <span ref="marked" :style="passageStyle" data-testid="live-preview-passage">{{ passage }}</span>
      {{ after }}
    </p>
    <svg
      v-if="overlay"
      class="pointer-events-none absolute inset-0 overflow-visible"
      :width="size.width"
      :height="size.height"
      :viewBox="`0 0 ${size.width} ${size.height}`"
      aria-hidden="true"
    >
      <HighlightSvgTree :node="overlay" />
    </svg>
  </div>
</template>
