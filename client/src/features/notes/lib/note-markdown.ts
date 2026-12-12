import DOMPurify from 'dompurify'

/**
 * Small Markdown renderer for notes: headings, bold, italics, inline code, links, quotes, bulleted
 * and numbered lists, and line breaks. The text is escaped first and the result goes through
 * DOMPurify, so nothing a note contains can run as code.
 */

const ALLOWED_TAGS = ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'ol', 'li', 'strong', 'em', 'code', 'blockquote', 'a', 'hr']
const SAFE_LINK = /^(https?:\/\/|mailto:)/i

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function renderInline(text: string): string {
  // Code spans first, so their contents are left alone.
  const parts = escapeHtml(text).split(/(`[^`]+`)/g)
  return parts
    .map((part) => {
      if (/^`[^`]+`$/.test(part)) return `<code>${part.slice(1, -1)}</code>`
      return part
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<em>$2</em>')
        .replace(/(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) =>
          // The url is already escaped; only web and mail links become links.
          SAFE_LINK.test(url) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>` : label,
        )
    })
    .join('')
}

type Block = 'p' | 'ul' | 'ol' | 'blockquote' | null

function toHtml(markdown: string): string {
  const out: string[] = []
  let block: Block = null
  let lines: string[] = []

  const flush = () => {
    if (!block) return
    if (block === 'p') out.push(`<p>${lines.map(renderInline).join('<br>')}</p>`)
    else if (block === 'blockquote') out.push(`<blockquote>${lines.map(renderInline).join('<br>')}</blockquote>`)
    else out.push(`<${block}>${lines.map((line) => `<li>${renderInline(line)}</li>`).join('')}</${block}>`)
    block = null
    lines = []
  }

  const add = (kind: Exclude<Block, null>, line: string) => {
    if (block !== kind) flush()
    block = kind
    lines.push(line)
  }

  for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (line.trim() === '') {
      flush()
      continue
    }
    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      flush()
      const level = heading[1]!.length
      out.push(`<h${level}>${renderInline(heading[2] ?? '')}</h${level}>`)
      continue
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      flush()
      out.push('<hr>')
      continue
    }
    const quoted = line.match(/^\s*>\s?(.*)$/)
    if (quoted) {
      add('blockquote', quoted[1] ?? '')
      continue
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/)
    if (bullet) {
      add('ul', bullet[1] ?? '')
      continue
    }
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (numbered) {
      add('ol', numbered[1] ?? '')
      continue
    }
    add('p', line)
  }
  flush()
  return out.join('')
}

export function renderNoteMarkdown(markdown: string | null | undefined): string {
  if (!markdown) return ''
  return DOMPurify.sanitize(toHtml(markdown), { ALLOWED_TAGS, ALLOWED_ATTR: ['href', 'target', 'rel'] })
}
