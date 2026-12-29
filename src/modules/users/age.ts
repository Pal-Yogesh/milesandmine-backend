export const MINIMUM_AGE = 18;

/** `dateOfBirth` is YYYY-MM-DD. Someone born on 29 February turns 18 on 1 March. */
export function isOldEnough(dateOfBirth: string, now: Date): boolean {
  const cutoff = `${now.getUTCFullYear() - MINIMUM_AGE}${now.toISOString().slice(4, 10)}`;
  return dateOfBirth <= cutoff;
}
