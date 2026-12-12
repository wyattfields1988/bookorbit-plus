<script setup lang="ts">
import { computed } from 'vue'
import { usePage } from '@embedpdf/vue/runtime'
import { composeHighlightSvg, type AnnotationItem, type HighlightSvgNode } from '@bookorbit/types'
import HighlightSvgTree from '@/features/highlight-styles/components/HighlightSvgTree'
import { useHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import { buildHighlightMarks, HIGHLIGHT_OPACITY, type PdfHighlightMark } from '../lib/pdf-annotation-render'

const props = defineProps<{ annotations: AnnotationItem[] }>()

const page = usePage()
const highlightStyles = useHighlightStyles()
void highlightStyles.ensureLoaded()

// highlights wearing a reusable style are drawn with its layers, in PDF points like the
// classic marks. A style with nothing drawable on a PDF (text colour only) keeps its fallback look.
const drawn = computed(() => {
  const marks: PdfHighlightMark[] = []
  const styled: { key: number; node: HighlightSvgNode }[] = []
  for (const annotation of props.annotations) {
    if (!annotation.pdf || annotation.pdf.page !== page.value.pageIndex) continue
    const layers = highlightStyles.layersFor(annotation.styleId)
    const segments = annotation.pdf.rects.length > 0 ? annotation.pdf.rects : [annotation.pdf.rect]
    const node = layers
      ? composeHighlightSvg(
          layers,
          segments.map((rect) => ({ left: rect.x, top: rect.y, width: rect.width, height: rect.height })),
        )
      : null
    if (node) styled.push({ key: annotation.id, node })
    else marks.push(...buildHighlightMarks(annotation))
  }
  return { marks, styled }
})
const marks = computed(() => drawn.value.marks)
const styled = computed(() => drawn.value.styled)

// The layer rides the page's turn, so it only scales: one viewBox in PDF points maps every mark.
const viewBox = computed(() => {
  const { contentWidth, contentHeight, viewScale } = page.value.transform
  return `0 0 ${contentWidth / viewScale} ${contentHeight / viewScale}`
})
</script>

<template>
  <svg
    v-if="marks.length > 0 || styled.length > 0"
    class="pointer-events-none absolute inset-0 size-full"
    :viewBox="viewBox"
    preserveAspectRatio="none"
    aria-hidden="true"
    data-testid="pdf-highlight-layer"
  >
    <template v-for="mark in marks" :key="mark.key">
      <rect
        v-if="mark.kind === 'fill'"
        :x="mark.x"
        :y="mark.y"
        :width="mark.width"
        :height="mark.height"
        :fill="mark.color"
        :fill-opacity="HIGHLIGHT_OPACITY"
        class="mix-blend-multiply"
      />
      <line
        v-else-if="mark.kind === 'line'"
        :x1="mark.x1"
        :y1="mark.y1"
        :x2="mark.x2"
        :y2="mark.y2"
        :stroke="mark.color"
        :stroke-width="mark.thickness"
      />
      <path v-else :d="mark.path" fill="none" :stroke="mark.color" :stroke-width="mark.thickness" stroke-linejoin="round" />
    </template>
    <HighlightSvgTree v-for="entry in styled" :key="`styled-${entry.key}`" :node="entry.node" />
  </svg>
</template>
