import { themes } from '@/features/reader/epub/constants/themes'

export type PreviewPage = 'light' | 'sepia' | 'dark'

function readerTheme(name: string, mode: 'light' | 'dark') {
  const theme = themes.find((candidate) => candidate.name === name) ?? themes[0]!
  return { background: theme[mode].bg, text: theme[mode].fg }
}

/** The designer previews on the reader's own page colours, so the contrast check matches real pages. */
export const PREVIEW_PAGES: Record<PreviewPage, { background: string; text: string }> = {
  light: readerTheme('default', 'light'),
  sepia: readerTheme('sepia', 'light'),
  dark: readerTheme('default', 'dark'),
}

export const PREVIEW_PAGE_OPTIONS = Object.keys(PREVIEW_PAGES) as PreviewPage[]
