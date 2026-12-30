import type { Documents } from '../../lib/documents.js';
import { requireMembership } from './membership.js';
import { toSpace, type Space } from './space.js';

export function createSpaceService(documents: Documents) {
  return {
    /** Either partner can change the name or theme. Fields left out stay as they are. */
    update(userId: string, changes: Partial<Space>): Promise<Space> {
      return documents.write(async (tx) => {
        const { path } = await requireMembership(tx, userId);
        const current = toSpace((await tx.get(path)) ?? {});

        tx.update(path, changes);
        return { ...current, ...changes };
      });
    },
  };
}
