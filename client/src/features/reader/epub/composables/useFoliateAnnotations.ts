import { useHighlightStyles } from '@/features/highlight-styles/composables/useHighlightStyles'
import { highlightTextEffect } from '@bookorbit/types'
import { styledDrawFunction } from '@/features/highlight-styles/lib/highlight-svg'
import { createTextHighlightPainter } from '@/features/highlight-styles/lib/text-highlights'

export interface AnnotationEntry {
  color: string
  style: string
  /** the reusable highlight style, drawn with its layers; color/style are its fallback. */
  styleId?: number | null
}

export function useFoliateAnnotations() {
  const annotationStyleMap = new Map<string, AnnotationEntry>()
  const highlightStyles = useHighlightStyles()
  const textPainter = createTextHighlightPainter()
  let simpleHighlights = false

  function createSVG(tag: string): SVGElement {
    return document.createElementNS('http://www.w3.org/2000/svg', tag)
  }

  function getDrawFunction(style: string) {
    switch (style) {
      case 'underline':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          for (const { left, bottom, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(bottom - 2))
            el.setAttribute('height', '2')
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'strikethrough':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          for (const { left, top, bottom, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String((top + bottom) / 2))
            el.setAttribute('height', '2')
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'invert':
        return (rects: DOMRectList, { color = '#FFFFFF' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          ;(g as SVGElement).style.mixBlendMode = 'difference'
          for (const { left, top, height, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(top))
            el.setAttribute('height', String(height))
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'squiggly':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', 'none')
          g.setAttribute('stroke', color)
          g.setAttribute('stroke-width', '2')
          const block = 3
          for (const { left, bottom, width } of Array.from(rects)) {
            const el = createSVG('path')
            const n = Math.round(width / block / 1.5)
            const inline = width / n
            const ls = Array.from({ length: n }, (_, i) => `l${inline} ${i % 2 ? block : -block}`).join('')
            el.setAttribute('d', `M${left} ${bottom}${ls}`)
            g.append(el)
          }
          return g
        }
      // Simple highlights: a light tint plus an underline, so the mark still reads
      // without relying on colour and without symbols, patterns or borders.
      case 'simple':
        return (rects: DOMRectList, { color = 'yellow' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          for (const { left, top, bottom, height, width } of Array.from(rects)) {
            const tint = createSVG('rect')
            tint.setAttribute('x', String(left))
            tint.setAttribute('y', String(top))
            tint.setAttribute('height', String(height))
            tint.setAttribute('width', String(width))
            tint.setAttribute('opacity', '0.25')
            const line = createSVG('rect')
            line.setAttribute('x', String(left))
            line.setAttribute('y', String(bottom - 2))
            line.setAttribute('height', '2')
            line.setAttribute('width', String(width))
            g.append(tint, line)
          }
          return g
        }
      default:
        return (rects: DOMRectList, { color = 'yellow' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          ;(g as SVGElement).style.opacity = '0.3'
          ;(g as SVGElement).style.mixBlendMode = 'multiply'
          for (const { left, top, height, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(top))
            el.setAttribute('height', String(height))
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
    }
  }

  function addAnnotation(view: unknown, cfi: string, color = '#FACC15', style = 'highlight', styleId: number | null = null) {
    annotationStyleMap.set(cfi, { color, style, styleId })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.addAnnotation?.({ value: cfi })
  }

  function addAnnotations(view: unknown, anns: { cfi: string; color: string; style: string; styleId?: number | null }[]) {
    for (const ann of anns) {
      annotationStyleMap.set(ann.cfi, { color: ann.color, style: ann.style, styleId: ann.styleId ?? null })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(view as any)?.addAnnotation?.({ value: ann.cfi })
    }
  }

  function deleteAnnotation(view: unknown, cfi: string) {
    annotationStyleMap.delete(cfi)
    textPainter.clear(cfi)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.deleteAnnotation?.({ value: cfi })
  }

  function redrawAnnotation(view: unknown, cfi: string, color: string, style: string, styleId: number | null = null) {
    annotationStyleMap.set(cfi, { color, style, styleId })
    textPainter.clear(cfi)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.deleteAnnotation?.({ value: cfi })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.addAnnotation?.({ value: cfi })
  }

  function reAddAll(view: unknown) {
    setTimeout(() => {
      for (const [cfi] of annotationStyleMap) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(view as any)?.addAnnotation?.({ value: cfi })
      }
    }, 100)
  }

  function handleDrawAnnotationEvent(e: CustomEvent) {
    const { draw, annotation, doc, range } = e.detail ?? {}
    if (!draw || !annotation?.value) return
    const stored = annotationStyleMap.get(annotation.value)
    if (!stored) return
    // A style whose definition is missing or unreadable falls back to the classic drawer and its
    // fallback colour, so a highlight never disappears.
    if (simpleHighlights && stored.styleId != null) {
      textPainter.paint(annotation.value, doc, range, null)
      draw(getDrawFunction('simple'), { color: stored.color })
      return
    }
    const layers = highlightStyles.layersFor(stored.styleId)
    textPainter.paint(annotation.value, doc, range, layers ? highlightTextEffect(layers) : null)
    if (layers) draw(styledDrawFunction(layers), {})
    else draw(getDrawFunction(stored.style), { color: stored.color })
  }

  /** Redraws every styled highlight, e.g. once styles have loaded or after a style was edited. */
  function redrawStyled(view: unknown) {
    for (const [cfi, entry] of annotationStyleMap) {
      if (entry.styleId == null) continue
      textPainter.clear(cfi)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(view as any)?.deleteAnnotation?.({ value: cfi })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(view as any)?.addAnnotation?.({ value: cfi })
    }
  }

  /** switches styled highlights between their full design and plain Simple marks. */
  function setSimpleHighlights(view: unknown, on: boolean) {
    if (simpleHighlights === on) return
    simpleHighlights = on
    redrawStyled(view)
  }

  return {
    annotationStyleMap,
    setSimpleHighlights,
    getDrawFunction,
    addAnnotation,
    addAnnotations,
    deleteAnnotation,
    redrawAnnotation,
    reAddAll,
    redrawStyled,
    handleDrawAnnotationEvent,
  }
}
