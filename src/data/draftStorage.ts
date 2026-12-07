import { Storage, User } from '@apps-in-toss/web-framework';
import type { DraftStorage } from './draftRecovery.ts';

/** Apps-in-Toss uses native Storage, kept apart by the app-local anonymous key. That key is NOT authentication and
 * must never authorize server data. The standalone browser uses localStorage with a review-only scope.
 */
export function createDeviceStorage(native: boolean, previewScope = 'browser-preview'): DraftStorage {
  if (!native) return {
    raw: {
      async get(key) { return localStorage.getItem(key); },
      async set(key, value) { localStorage.setItem(key, value); },
      async remove(key) { localStorage.removeItem(key); },
    },
    scope: async () => previewScope,
    migrateV1: previewScope === 'browser-preview',
  };

  // Bind to one Toss identity. If the account changes in place, fail closed
  // instead of opening or writing the previous account's private draft.
  let original: string | undefined;
  return {
    raw: {
      get: key => Storage.getItem(key),
      set: (key, value) => Storage.setItem(key, value),
      remove: key => Storage.removeItem(key),
    },
    async scope() {
      const latest = await User.getAnonymousKey();
      if (latest.type !== 'HASH' || !latest.hash) throw Error('draft_identity_unavailable');
      original ??= latest.hash;
      if (latest.hash !== original) throw Error('draft_identity_changed');
      return 'toss:' + original;
    },
    migrateV1: true,
  };
}
