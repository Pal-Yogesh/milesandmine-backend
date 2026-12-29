import type { Documents } from '../../lib/documents.js';
import { HttpError } from '../../lib/http-error.js';
import { requireMembership } from './membership.js';
import { QUESTIONS } from './questions.js';

/** Both partners must share one "today", even in different time zones. */
const SHARED_TIME_ZONE = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;

/** `text` is null when the person chose to skip. */
type Answer = { text: string | null };
type Day = { question: string; answers: Record<string, Answer> };

export type DailyQuestion = {
  date: string;
  question: string;
  partnerName: string;
  myAnswer: Answer | null;
  /** Null until both have answered or skipped. */
  partnerAnswer: Answer | null;
};

const toSharedDate = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: SHARED_TIME_ZONE }).format(now);

/** Goes through the list in order, with a different starting point for each couple. */
export function pickQuestion(coupleId: string, date: string): string {
  const offset = [...coupleId].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return QUESTIONS[(Date.parse(date) / DAY_MS + offset) % QUESTIONS.length]!;
}

export function createDailyQuestionService(
  documents: Documents,
  now: () => Date = () => new Date(),
) {
  return {
    get(userId: string): Promise<DailyQuestion> {
      return documents.read(async (tx) => {
        const { path, coupleId, partnerId, partnerName } = await requireMembership(tx, userId);
        const date = toSharedDate(now());
        const day = (await tx.get(`${path}/days/${date}`)) as Day | null;
        const myAnswer = day?.answers[userId] ?? null;

        return {
          date,
          question: day?.question ?? pickQuestion(coupleId, date),
          partnerName,
          myAnswer,
          partnerAnswer: myAnswer ? (day?.answers[partnerId] ?? null) : null,
        };
      });
    },

    /** An answer can be changed until both are revealed. */
    answer(userId: string, date: string, text: string | null): Promise<void> {
      return documents.write(async (tx) => {
        const { path, coupleId, partnerId } = await requireMembership(tx, userId);
        if (date !== toSharedDate(now())) {
          throw new HttpError(409, 'DAY_CHANGED', 'A new day has started. Here is a new question.');
        }

        const day = (await tx.get(`${path}/days/${date}`)) as Day | null;
        const answers = day?.answers ?? {};
        if (answers[userId] && answers[partnerId]) {
          throw new HttpError(409, 'ALREADY_REVEALED', 'You have both answered today.');
        }

        tx.set(`${path}/days/${date}`, {
          question: day?.question ?? pickQuestion(coupleId, date),
          answers: { ...answers, [userId]: { text } },
        });
      });
    },
  };
}
