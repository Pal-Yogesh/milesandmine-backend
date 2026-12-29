import { HttpError } from '../../lib/http-error.js';
import { isOldEnough } from './age.js';
import type { ProfileChanges, UserProfile, UserRepository } from './users.repository.js';

function requireProfile(profile: UserProfile | null): UserProfile {
  if (!profile) throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Finish setting up your account.');
  return profile;
}

export function createUsersService(users: UserRepository) {
  return {
    async getProfile(userId: string): Promise<UserProfile> {
      return requireProfile(await users.findById(userId));
    },

    /** The date of birth is checked here and then dropped: only the result is stored. */
    async createProfile(userId: string, dateOfBirth: string): Promise<UserProfile> {
      const now = new Date();
      if (!isOldEnough(dateOfBirth, now)) {
        throw new HttpError(403, 'UNDERAGE', 'Miles & Mine is only for adults aged 18 and over.');
      }

      return users.createIfMissing({
        id: userId,
        isAdult: true,
        adultConfirmedAt: now.toISOString(),
        displayName: null,
        focus: null,
      });
    },

    async updateProfile(userId: string, changes: ProfileChanges): Promise<UserProfile> {
      return requireProfile(await users.update(userId, changes));
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
