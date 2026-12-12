import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { useSafeAreaViewport, withViewportFitCover } from '../useSafeAreaViewport'

describe('withViewportFitCover', () => {
  it('adds viewport-fit=cover to the existing viewport settings', () => {
    expect(withViewportFitCover('width=device-width, initial-scale=1.0')).toBe('width=device-width, initial-scale=1.0, viewport-fit=cover')
  })

  it('replaces another viewport-fit value instead of adding a second one', () => {
    expect(withViewportFitCover('width=device-width, viewport-fit=auto')).toBe('width=device-width, viewport-fit=cover')
  })

  it('handles an empty value', () => {
    expect(withViewportFitCover('')).toBe('viewport-fit=cover')
  })
})

describe('useSafeAreaViewport', () => {
  afterEach(() => {
    document.head.querySelector('meta[name="viewport"]')?.remove()
  })

  it('uses the full screen while the reader is open and restores the page setting afterwards', () => {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'viewport')
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0')
    document.head.appendChild(meta)

    const wrapper = mount(
      defineComponent({
        setup() {
          useSafeAreaViewport()
          return () => h('div')
        },
      }),
    )
    expect(meta.getAttribute('content')).toBe('width=device-width, initial-scale=1.0, viewport-fit=cover')

    wrapper.unmount()
    expect(meta.getAttribute('content')).toBe('width=device-width, initial-scale=1.0')
  })
})
