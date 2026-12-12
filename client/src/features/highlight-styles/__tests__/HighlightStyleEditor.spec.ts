import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { HighlightStyleDefinition } from '@bookorbit/types'

import HighlightStyleEditor from '../components/HighlightStyleEditor.vue'

const PLOT_CLUE = {
  schemaVersion: 1 as const,
  layers: [
    { type: 'fill' as const, color: '#F4A340', opacity: 0.3 },
    { type: 'underline' as const, color: '#A76539', thickness: 2, line: 'wavy' as const },
  ],
}

describe('HighlightStyleEditor', () => {
  it('starts a new style with one background layer and saves it with its name', async () => {
    const wrapper = mount(HighlightStyleEditor)

    expect(wrapper.findAll('[data-testid="highlight-layer"]')).toHaveLength(1)
    await wrapper.get('#highlight-style-name').setValue('  Favourite quote  ')
    await wrapper.get('form').trigger('submit')

    const [name, definition] = wrapper.emitted('save')![0] as [string, { layers: unknown[] }]
    expect(name).toBe('Favourite quote')
    expect(definition).toEqual({ schemaVersion: 2, layers: [{ type: 'fill', color: '#E5B563', opacity: 0.35 }] })
  })

  it('loads an existing style for editing', () => {
    const wrapper = mount(HighlightStyleEditor, { props: { initialName: 'Plot clue', initialDefinition: PLOT_CLUE } })

    expect((wrapper.get('#highlight-style-name').element as HTMLInputElement).value).toBe('Plot clue')
    expect(wrapper.findAll('[data-testid="highlight-layer"]')).toHaveLength(2)
  })

  it('adds the chosen kind of layer', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('select[aria-label="Add layer"]').setValue('box')
    await wrapper.get('[data-testid="add-layer"]').trigger('click')
    await wrapper.get('#highlight-style-name').setValue('Important')
    await wrapper.get('form').trigger('submit')

    const [, definition] = wrapper.emitted('save')![0] as [string, { layers: { type: string }[] }]
    expect(definition.layers.map((layer) => layer.type)).toEqual(['fill', 'box'])
  })

  it('reorders and removes layers', async () => {
    const wrapper = mount(HighlightStyleEditor, { props: { initialName: 'Plot clue', initialDefinition: PLOT_CLUE } })

    await wrapper.findAll('button[aria-label="Move layer up"]')[1]!.trigger('click')
    await wrapper.findAll('button[aria-label="Remove layer"]')[1]!.trigger('click')
    await wrapper.get('form').trigger('submit')

    const [, definition] = wrapper.emitted('save')![0] as [string, { layers: { type: string }[] }]
    expect(definition.layers.map((layer) => layer.type)).toEqual(['underline'])
  })

  it('asks for a name before saving', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('Give the style a name.')
  })

  it('asks for at least one layer', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('#highlight-style-name').setValue('Empty')
    await wrapper.get('button[aria-label="Remove layer"]').trigger('click')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('Add at least one layer.')
  })

  it('builds a symbol layer from the symbol grid and placement', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('[data-testid="new-layer-type"]').setValue('symbol')
    await wrapper.get('[data-testid="add-layer"]').trigger('click')
    await wrapper.get('[data-testid="symbol-heart"]').trigger('click')
    await wrapper.get('[data-testid="symbol-placement"]').setValue('marginLeft')
    await wrapper.get('#highlight-style-name').setValue('Loved')
    await wrapper.get('form').trigger('submit')

    const [, definition] = wrapper.emitted('save')![0] as [string, HighlightStyleDefinition]
    expect(definition.layers[1]).toEqual({ type: 'symbol', symbol: 'heart', color: '#F4A340', scale: 0.8, placement: 'marginLeft' })
  })

  it('builds a patterned border', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('[data-testid="new-layer-type"]').setValue('pattern')
    await wrapper.get('[data-testid="add-layer"]').trigger('click')
    await wrapper.get('[data-testid="pattern-flame"]').trigger('click')
    await wrapper.get('#highlight-style-name').setValue('Fiery')
    await wrapper.get('form').trigger('submit')

    const [, definition] = wrapper.emitted('save')![0] as [string, HighlightStyleDefinition]
    expect(definition.layers[1]).toMatchObject({ type: 'pattern', shape: 'flame', position: 'under' })
  })

  it('applies a swatch colour to a layer', async () => {
    const wrapper = mount(HighlightStyleEditor)

    await wrapper.get('button[aria-label="Use #38BDF8"]').trigger('click')
    await wrapper.get('#highlight-style-name').setValue('Blue')
    await wrapper.get('form').trigger('submit')

    const [, definition] = wrapper.emitted('save')![0] as [string, HighlightStyleDefinition]
    expect(definition.layers[0]).toMatchObject({ color: '#38BDF8' })
  })

  it('offers one text colour layer at most and warns when it is hard to read', async () => {
    const wrapper = mount(HighlightStyleEditor, {
      props: { initialName: 'Faint', initialDefinition: { schemaVersion: 2, layers: [{ type: 'text', color: '#FACC15', emphasis: false }] } },
    })

    const options = wrapper.findAll('[data-testid="new-layer-type"] option').map((option) => option.attributes('value'))
    expect(options).not.toContain('text')
    expect(wrapper.find('[data-testid="contrast-warning"]').exists()).toBe(true)

    await wrapper.get('[data-testid="preview-page-dark"]').trigger('click')
    expect(wrapper.find('[data-testid="contrast-warning"]').exists()).toBe(false)
  })

  it('colours the sample passage with the text layer', () => {
    const wrapper = mount(HighlightStyleEditor, {
      props: { initialName: 'Red', initialDefinition: { schemaVersion: 2, layers: [{ type: 'text', color: '#B91C1C', emphasis: true }] } },
    })

    const style = wrapper.get('[data-testid="live-preview-passage"]').attributes('style') ?? ''
    expect(style).toContain('color')
    expect(style).toContain('text-shadow')
  })
})
