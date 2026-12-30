import { z } from 'zod';

export const PAGE_SIZE = 20;

export const pageSchema = z.object({ before: z.iso.datetime().optional() });

/** Fetch one item more than a page; its presence means there is a next page. */
export function toPage<T extends { createdAt: string }>(rows: T[], size = PAGE_SIZE) {
  const items = rows.slice(0, size);
  return {
    items,
    nextCursor: rows.length > size ? (items.at(-1)?.createdAt ?? null) : null,
  };
}

export type Page<T> = { items: T[]; nextCursor: string | null };
