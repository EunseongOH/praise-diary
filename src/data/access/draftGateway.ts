import { DraftSyncError, isDraftErrorCode } from './contract.ts';
import type { AccountEpochs, CommitReceipt, DraftSyncGateway, TrashedEntry } from './contract.ts';

export type DraftGatewayOptions = {
  baseUrl: string;
  /** Firebase ID token of the verified user. Never an anonymous key or a user ID chosen by the app. */
  getIdToken: () => Promise<string>;
  /** False as soon as the signed-in user changes. */
  isCurrentUser: () => boolean;
  /** Called with the server's time, so a wrong device clock does not choose a wrong date. */
  onServerTime?: (serverNow: number) => void;
  request?: typeof fetch;
  timeoutMs?: number;
};
/** Browsers refuse larger keepalive requests. */
const KEEPALIVE_LIMIT_BYTES = 60_000;

/** One gateway per signed-in user: create a new one after every sign-in. The server takes the owner from the token. */
export function createDraftGateway({ baseUrl, getIdToken, isCurrentUser, onServerTime, request = fetch, timeoutMs = 10_000 }: DraftGatewayOptions): DraftSyncGateway {
  if (!/^https:\/\/|^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl)) throw Error('The draft server must use HTTPS.');
  // Checked before and after every wait: a late answer must never reach the next user's screen.
  const assertUser = () => { if (!isCurrentUser()) throw new DraftSyncError('unauthorized'); };
  /** `keepalive` lets a save continue while the page is closing (never guaranteed). Only draft and diary saves use it:
   * a search or a delete has no use once the page is gone, and all keepalive requests share the browser's 64 KB. */
  async function send<T>(method: string, path: string, body?: object, keepalive = false): Promise<T> {
    assertUser();
    let response: Response, data: unknown;
    try {
      const token = await getIdToken();
      assertUser();
      const json = body && JSON.stringify(body);
      response = await request(baseUrl.replace(/\/$/, '') + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/vnd.dajeongrok+json' } : {}) },
        body: json,
        keepalive: keepalive && json !== undefined && new TextEncoder().encode(json).length < KEEPALIVE_LIMIT_BYTES,
        credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      });
      data = await response.json();
    } catch (error) {
      assertUser();
      throw error instanceof DraftSyncError ? error : new DraftSyncError('unavailable');
    }
    assertUser();
    if (response.ok) {
      const { serverNow } = data as { serverNow?: unknown };
      if (typeof serverNow === 'number') onServerTime?.(serverNow);
      return data as T;
    }
    const { error, commit } = (data ?? {}) as { error?: unknown; commit?: CommitReceipt };
    throw new DraftSyncError(isDraftErrorCode(error) ? error : 'unavailable', commit);
  }
  const path = (...parts: string[]) => '/' + parts.map(encodeURIComponent).join('/');
  return {
    getAccount: () => send('GET', path('account')),
    submitSupport: body => send('POST', path('support'), body),
    listSupport: () => send('GET', path('support')),
    beginDraft: body => send('POST', path('draft-sessions'), body, true),
    getDraft: (slot, draftId) => send('GET', path('drafts', slot) + (draftId ? `?draftId=${encodeURIComponent(draftId)}` : '')),
    putDraft: (slot, body) => send('PUT', path('drafts', slot), body, true),
    closeDraft: async (slot, body) => { await send('POST', path('drafts', slot, 'close'), body, true); },
    commitEntry: body => send('POST', path('entries', 'commit'), body, true),
    getCommitStatus: async id => (await send<{ commit: CommitReceipt | null }>('GET', path('entries', 'operations', id))).commit,
    saveBoundaryHour: async body => { await send('PUT', path('preferences', 'boundary-hour'), body); },
    deleteEntry: async (id, body) => (await send<{ deleted: boolean }>('POST', path('entries', id, 'delete'), body)).deleted,
    listTrash: async () => (await send<{ items: TrashedEntry[] }>('GET', path('trash'))).items,
    restoreEntry: async (id, body) => ({ revision: (await send<{ revision: number }>('POST', path('trash', id, 'restore'), body)).revision }),
    purgeTrashed: async (id, body) => (await send<{ purged: boolean }>('POST', path('trash', id, 'purge'), body)).purged,
    deleteAll: async body => {
      const { ownerEpoch, contentEpoch } = await send<AccountEpochs>('POST', path('account', 'delete-all'), body);
      return { ownerEpoch, contentEpoch };
    },
    withdraw: async body => { await send('POST', path('account', 'withdraw'), body); },
    rejoin: async () => {
      const { ownerEpoch, contentEpoch } = await send<AccountEpochs>('POST', path('account', 'rejoin'), {});
      return { ownerEpoch, contentEpoch };
    },
    confirmNotice: async body => { await send('POST', path('account', 'notice'), body); },
    searchArchive: body => send('POST', path('archive', 'search'), body),
  };
}
