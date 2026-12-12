import { defineComponent, h, type PropType } from 'vue'

import { composeHighlightSvg, highlightTextEffect, type HighlightLayer, type HighlightLineRect } from '@bookorbit/types'
import { svgNodeToVNode } from './HighlightSvgTree'

/**
 * Draws a highlight style over sample text with the same composer the reader uses, so what a
 * preview shows is what the page will show. Pure SVG, no HTML injection.
 */
export default defineComponent({
  name: 'HighlightStylePreview',
  props: {
    layers: { type: Array as PropType<readonly HighlightLayer[]>, required: true },
    /** Sample words drawn under the style. */
    text: { type: String, default: 'Aa' },
    width: { type: Number, default: 44 },
    height: { type: Number, default: 26 },
    /** Accessible name; when empty the preview is decorative. */
    label: { type: String, default: '' },
  },
  setup(props) {
    return () => {
      const lineHeight = Math.round(props.height * 0.56)
      const besideText = props.layers.some((layer) => layer.type === 'symbol' || layer.type === 'marginBar')
      const padX = besideText ? 8 + lineHeight : 8
      const textEffect = highlightTextEffect(props.layers)
      const top = Math.round((props.height - lineHeight) / 2)
      // Margin bars sit beside the text, so leave room on both sides.
      const rect: HighlightLineRect = { left: padX, top, width: Math.max(4, props.width - padX * 2), height: lineHeight }
      const overlay = composeHighlightSvg(props.layers, [rect])
      return h(
        'svg',
        {
          viewBox: `0 0 ${props.width} ${props.height}`,
          width: props.width,
          height: props.height,
          role: props.label ? 'img' : undefined,
          'aria-label': props.label || undefined,
          'aria-hidden': props.label ? undefined : 'true',
          class: 'shrink-0 overflow-visible',
        },
        [
          h(
            'text',
            {
              x: props.width / 2,
              y: top + lineHeight * 0.8,
              'text-anchor': 'middle',
              'font-size': Math.round(lineHeight * 0.85),
              fill: textEffect?.color ?? 'currentColor',
              stroke: textEffect?.emphasis ? textEffect.color : undefined,
              'stroke-width': textEffect?.emphasis ? 0.5 : undefined,
              'font-family': 'var(--app-font-serif)',
            },
            props.text,
          ),
          overlay ? svgNodeToVNode(overlay) : null,
        ],
      )
    }
  },
})
