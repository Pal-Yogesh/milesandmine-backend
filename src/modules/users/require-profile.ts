import type { DocumentTransaction } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';

/** A profile only exists after the age check, so nothing is stored for anyone who skipped it. */
export async function requireProfile(tx: DocumentTransaction, userId: string) {
  const user = await tx.get(`users/${userId}`);
  if (!user) throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Finish setting up your account.');
  return user;
}
