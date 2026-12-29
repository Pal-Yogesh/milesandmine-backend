import type { DocumentTransaction } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';

export type Membership = { path: string; coupleId: string; partnerId: string; partnerName: string };

/**
 * The gate to everything shared. It runs inside each request's transaction, so a
 * room that has just been closed can no longer be read or written.
 */
export async function requireMembership(
  tx: DocumentTransaction,
  userId: string,
): Promise<Membership> {
  const coupleId = (await tx.get(`users/${userId}`))?.coupleId as string | null | undefined;
  const couple = coupleId ? await tx.get(`couples/${coupleId}`) : null;
  const memberIds = (couple?.memberIds ?? []) as string[];
  const partnerId = memberIds.find((id) => id !== userId);

  if (!coupleId || !couple || couple.closedAt || !memberIds.includes(userId) || !partnerId) {
    throw new HttpError(409, 'NOT_PAIRED', 'You do not have a shared space right now.');
  }

  const partner = await tx.get(`users/${partnerId}`);
  const partnerName = (partner?.displayName as string | null | undefined) ?? 'Your partner';
  return { path: `couples/${coupleId}`, coupleId, partnerId, partnerName };
}
