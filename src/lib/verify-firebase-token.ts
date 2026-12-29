import { FirebaseAuthError } from 'firebase-admin/auth';

import type { VerifyToken } from '../middleware/authenticate.js';
import { firebaseAuth } from './firebase.js';

const INVALID_TOKEN_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/user-disabled',
  'auth/user-not-found',
]);

export const verifyFirebaseToken: VerifyToken = async (token) => {
  try {
    const { uid } = await firebaseAuth.verifyIdToken(token);
    return uid;
  } catch (error) {
    if (error instanceof FirebaseAuthError && INVALID_TOKEN_CODES.has(error.code)) return null;
    throw error;
  }
};
