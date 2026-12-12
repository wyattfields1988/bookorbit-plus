import type { HighlightStyleDefinition } from '@bookorbit/types';

/**
 * The editable sample palette offered on request (never created automatically). Its fixed client id
 * makes the request idempotent: asking twice returns the same palette instead of a duplicate.
 */
export const STARTER_PALETTE_CLIENT_ID = 'a1c0ffee-0000-4000-8000-00000000500e';
export const STARTER_PALETTE_NAME = 'Starter palette';

export const STARTER_STYLES: { name: string; definition: HighlightStyleDefinition }[] = [
  {
    name: 'Plot clue',
    definition: {
      schemaVersion: 1,
      layers: [
        { type: 'fill', color: '#F4A340', opacity: 0.3 },
        { type: 'underline', color: '#A76539', thickness: 2, line: 'wavy' },
      ],
    },
  },
  {
    name: 'Favourite quote',
    definition: {
      schemaVersion: 1,
      layers: [
        { type: 'fill', color: '#E5B563', opacity: 0.35 },
        { type: 'marginBar', color: '#E5B563', thickness: 3, side: 'left' },
      ],
    },
  },
  {
    name: 'Worldbuilding',
    definition: { schemaVersion: 1, layers: [{ type: 'underline', color: '#38BDF8', thickness: 1.5, line: 'double' }] },
  },
  {
    name: 'Question',
    definition: { schemaVersion: 1, layers: [{ type: 'underline', color: '#C084FC', thickness: 2.5, line: 'dotted' }] },
  },
  {
    name: 'Important',
    definition: { schemaVersion: 1, layers: [{ type: 'box', color: '#F87171', thickness: 2, line: 'solid', corners: 'rounded' }] },
  },
  {
    name: 'Character',
    definition: { schemaVersion: 1, layers: [{ type: 'fill', color: '#4ADE80', opacity: 0.28 }] },
  },
];
