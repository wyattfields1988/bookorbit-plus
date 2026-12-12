import { describe, expect, it } from 'vitest'

import { renderNoteMarkdown } from '../lib/note-markdown'

describe('renderNoteMarkdown', () => {
  it('formats the common note markup', () => {
    const html = renderNoteMarkdown(
      ['## Clues', '', '**Bold** and *italic* and `code`', '', '- one', '- two', '', '1. first', '2. second', '', '> quoted', 'line two'].join('\n'),
    )

    expect(html).toContain('<h2>Clues</h2>')
    expect(html).toContain('<strong>Bold</strong> and <em>italic</em> and <code>code</code>')
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>')
    expect(html).toContain('<ol><li>first</li><li>second</li></ol>')
    expect(html).toContain('<blockquote>quoted</blockquote>')
    expect(html).toContain('<p>line two</p>')
  })

  it('keeps single line breaks inside a paragraph', () => {
    expect(renderNoteMarkdown('first line\nsecond line')).toBe('<p>first line<br>second line</p>')
  })

  it('opens web links in a new tab and drops unsafe ones to plain text', () => {
    const html = renderNoteMarkdown('[site](https://example.com) and [bad](javascript:alert(1)) and [data](data:text/html,x)')

    expect(html).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a>')
    expect(html).not.toContain('javascript:')
    expect(html).not.toContain('data:text')
    expect(html).toContain('bad')
  })

  it.each([
    ['a script tag', '<script>alert(1)</script>'],
    ['an image with an onerror handler', '<img src=x onerror="alert(1)">'],
    ['an inline event handler', '<a href="#" onclick="alert(1)">x</a>'],
    ['an iframe', '<iframe src="https://example.com"></iframe>'],
  ])('shows %s as text, never as markup', (_label, input) => {
    const container = document.createElement('div')
    container.innerHTML = renderNoteMarkdown(input)

    expect(container.querySelectorAll('script, img, iframe')).toHaveLength(0)
    const handlers = [...container.querySelectorAll('*')].flatMap((element) =>
      [...element.attributes].filter((attribute) => attribute.name.startsWith('on')),
    )
    expect(handlers).toHaveLength(0)
    expect(container.textContent).toContain('<')
  })

  it('leaves underscores inside words alone', () => {
    expect(renderNoteMarkdown('snake_case_name')).toBe('<p>snake_case_name</p>')
  })

  it('renders nothing for an empty note', () => {
    expect(renderNoteMarkdown('')).toBe('')
    expect(renderNoteMarkdown(null)).toBe('')
  })
})
