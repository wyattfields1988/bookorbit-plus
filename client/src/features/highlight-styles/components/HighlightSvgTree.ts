import { defineComponent, h, type PropType, type VNode } from 'vue'

import type { HighlightSvgNode } from '@bookorbit/types'

/** Turns the shared composer's plain shape descriptions into SVG elements. No HTML injection. */
export function svgNodeToVNode(node: HighlightSvgNode): VNode {
  return h(node.tag, { ...node.attrs }, (node.children ?? []).map(svgNodeToVNode))
}

export default defineComponent({
  name: 'HighlightSvgTree',
  props: { node: { type: Object as PropType<HighlightSvgNode>, required: true } },
  setup(props) {
    return () => svgNodeToVNode(props.node)
  },
})
