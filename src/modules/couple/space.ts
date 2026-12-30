import type { Data } from '../../lib/documents.js';

/** Themes every couple can use for free. The app holds the colours for each id. */
export const THEMES = ['candlelight', 'ivory', 'plum'] as const;

export type Theme = (typeof THEMES)[number];

/** How a couple's shared space looks. Both partners see the same. */
export type Space = { name: string | null; theme: Theme };

/** Fills in defaults, so spaces made before a setting existed keep working. */
export function toSpace(data: Data): Space {
  const theme = THEMES.find((id) => id === data.theme) ?? THEMES[0];
  return { name: (data.name as string | null | undefined) ?? null, theme };
}
