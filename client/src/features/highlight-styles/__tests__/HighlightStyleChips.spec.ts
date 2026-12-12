import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { HighlightStyle } from '@bookorbit/types'
import HighlightStyleChips from '../components/HighlightStyleChips.vue'
import { resetHighlightStyles, useHighlightStyles, type HighlightStyleWithCount } from '../composables/useHighlightStyles'
import { useHighlightStyleShortcuts } from '../composables/useHighlightStyleShortcuts'

const recentIds = vi.hoisted(() => ({ value: [] as number[] }))

vi.mock('@/lib/api', () => ({
  api: vi.fn<() => Promise<Response>>(
    async () => new Response(JSON.stringify(recentIds.value), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  ),
}))

function style(id: number, name: string, extra: Partial<HighlightStyle> = {}): HighlightStyleWithCount {
  return {
    id,
    clientId: `c-${id}`,
    paletteId: 3,
    name,
    definition: { schemaVersion: 2, layers: [{ type: 'fill', color: '#F4A340', opacity: 0.3 }] },
    fallbackColor: '#F4A340',
    fallbackStyle: 'highlight',
    isFavorite: false,
    shortcut: null,
    sortPosition: id,
    version: 1,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
    ...extra,
  }
}

function preload(styles: HighlightStyleWithCount[], recent: number[] = []) {
  recentIds.value = recent
  const store = useHighlightStyles()
  store.palettes.value = [{ id: 3, clientId: 'p', name: 'Research', sortPosition: 0, version: 1, createdAt: '', updatedAt: '', deletedAt: null }]
  store.styles.value = styles
  store.loaded.value = true
}

async function flush() {
  await flushPromises()
  await flushPromises()
}

function names(wrapper: ReturnType<typeof mount>, testId: string): string[] {
  return wrapper.findAll(`[data-testid="${testId}"] [data-testid="selection-style"]`).map((chip) => chip.find('span').text())
}

afterEach(() => {
  resetHighlightStyles()
})

describe('HighlightStyleChips', () => {
  it('shows every style when there are no favourites or recent styles', async () => {
    preload([style(1, 'Plot clue'), style(2, 'Question')])
    const wrapper = mount(HighlightStyleChips)
    await flush()

    expect(names(wrapper, 'all-styles')).toEqual(['Plot clue', 'Question'])
    expect(wrapper.find('[data-testid="toggle-all-styles"]').exists()).toBe(false)
  })

  it('puts numbered favourites first, then recent styles, and hides the rest behind "All styles"', async () => {
    preload(
      [
        style(1, 'Plot clue'),
        style(2, 'Question', { isFavorite: true }),
        style(3, 'Important', { isFavorite: true, shortcut: 1 }),
        style(4, 'Character'),
        style(5, 'Worldbuilding'),
      ],
      [4, 3],
    )
    const wrapper = mount(HighlightStyleChips)
    await flush()

    expect(names(wrapper, 'favorite-styles')).toEqual(['Important', 'Question'])
    expect(wrapper.get('[data-testid="favorite-styles"] kbd').text()).toBe('1')
    expect(names(wrapper, 'recent-styles')).toEqual(['Character'])
    expect(wrapper.find('[data-testid="all-styles"]').exists()).toBe(false)

    await wrapper.get('[data-testid="toggle-all-styles"]').trigger('click')
    expect(names(wrapper, 'all-styles')).toEqual(['Plot clue', 'Worldbuilding'])
  })

  it('emits the chosen style', async () => {
    preload([style(1, 'Plot clue')])
    const wrapper = mount(HighlightStyleChips)
    await flush()

    await wrapper.get('[data-testid="selection-style"]').trigger('click')

    expect((wrapper.emitted('apply')![0] as [HighlightStyleWithCount])[0].id).toBe(1)
  })

  it('moves an applied style to the front of the recent list', () => {
    preload([style(1, 'Plot clue'), style(2, 'Question')])
    const store = useHighlightStyles()

    store.markUsed(2)
    store.markUsed(1)

    expect(store.recentStyles.value.map((entry) => entry.id)).toEqual([1, 2])
  })
})

describe('useHighlightStyleShortcuts', () => {
  function mountWithShortcuts(active: boolean) {
    const applied: number[] = []
    const isActive = ref(active)
    const Host = defineComponent({
      setup() {
        useHighlightStyleShortcuts(isActive, (picked) => applied.push(picked.id))
        return () => h('input', { 'data-testid': 'field' })
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    return { wrapper, applied, isActive }
  }

  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    return event
  }

  it('applies the favourite with that number while text is selected', () => {
    preload([style(3, 'Important', { isFavorite: true, shortcut: 1 })])
    const { wrapper, applied } = mountWithShortcuts(true)

    const event = press('1')

    expect(applied).toEqual([3])
    expect(event.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('ignores number keys with no style, with modifiers, while typing or with no selection', () => {
    preload([style(3, 'Important', { isFavorite: true, shortcut: 1 })])
    const { wrapper, applied, isActive } = mountWithShortcuts(true)

    press('2')
    press('1', { ctrlKey: true })
    press('1', {}, wrapper.get('[data-testid="field"]').element)
    isActive.value = false
    press('1')

    expect(applied).toEqual([])
    wrapper.unmount()
  })
})
