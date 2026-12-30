import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

/** Reads the key file named by GOOGLE_APPLICATION_CREDENTIALS, or the attached identity on Google Cloud. */
const app = initializeApp({ credential: applicationDefault() });

export const firebaseAuth = getAuth(app);
export const firestore = getFirestore(app);
export const firebaseMessaging = getMessaging(app);
