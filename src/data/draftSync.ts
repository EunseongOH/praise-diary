/** Keeps each unfinished draft on this device and, once a verified account is connected, on the server.
 * Without `sync`, only the device is used. A synced draft is never a saved diary: only commit() saves one.
 */
import { DraftSyncError } from './access/contract.ts';
import type { AccountEpochs, CommitReceipt, DraftErrorCode, DraftLookup, DraftSyncGateway, NoticeState, ServerDraft } from './access/contract.ts';
import {
  createDraftStore, createDraftWriter, hasUnsyncedChanges, isWorthRestoring, newDraft, retryDelay, sameContent, slotFor,
  slotOf, splitDraft,
} from './draftRecovery.ts';
import type { DraftContent, DraftStorage, DraftTarget, LocalDraftV2 } from './draftRecovery.ts';
import { makeId } from '../lib/id.ts';

export const SERVER_IDLE_MS = 2_500;
export const SERVER_INTERVAL_MS = 25_000;
const DEVICE_LOOKUP_MS = 3_000;
const SERVER_LOOKUP_MS = 4_000;
const MAX_COMMIT_ATTEMPTS = 4;

export type DraftSync = {
  gateway: DraftSyncGateway;
  /** Checked when this user signed in. */
  epochs: AccountEpochs;
  /** Everything was deleted, or the account changed: hide all private text at once. */
  onAccountChanged: () => void;
  /** Read each time: until the required privacy notice is confirmed, drafts stay on this device only. */
  readonly notice?: NoticeState;
};
/** keptOther: the server also holds a different version. It stays untouched and is offered after this one ends. */
export type FoundDraft = { draft: LocalDraftV2; keptOther: boolean };

const codeOf = (error: unknown): DraftErrorCode => error instanceof DraftSyncError ? error.code : 'unavailable';
const sameEpochs = (a: AccountEpochs, b: AccountEpochs) => a.ownerEpoch === b.ownerEpoch && a.contentEpoch === b.contentEpoch;
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('timeout')), ms); })])
    .finally(() => clearTimeout(timer));
}

function fromServer(server: ServerDraft, lookup: DraftLookup, now: number, local: LocalDraftV2 | null): LocalDraftV2 {
  // Server times are converted to this device's clock, which may be wrong.
  const toDevice = (at: number) => now - (lookup.serverNow - at);
  const { entryDate, title, body, referencePrompt } = server;
  return {
    ...newDraft({ entryDate, title, body, referencePrompt },
      server.entryId !== undefined ? { id: server.entryId, revision: server.baseRevision ?? 0 } : undefined, lookup),
    draftId: server.draftId, ...(local ? { previousWriterId: local.writerId } : {}),
    startedAtClient: toDevice(server.startedAt), lastEditedAtClient: toDevice(server.acceptedEditAt),
    clientChangeSeq: 1, lastAckedChangeSeq: 1, serverVersion: server.serverVersion, serverExpiresAt: server.expiresAt,
  };
}

/** Decides what one button may restore. Text that exists only on this device is never replaced by the server's copy.
 * @param closing drafts cancelled on this device that the server has not closed yet
 */
export function reconcile(stored: LocalDraftV2 | null, lookup: DraftLookup, closing: string[], now: number):
  { draft: LocalDraftV2 | null; keptOther: boolean; close?: string } {
  let local = stored && sameEpochs(stored, lookup) && !closing.includes(stored.draftId) ? stored : null;
  const { session } = lookup;
  if (local && session) {
    if (session.status === 'closed') local = null;
    // The server's deadline is final only for text the server has.
    else if (session.status === 'expired') local = hasUnsyncedChanges(local) ? splitDraft(local) : null;
    else if (session.status === 'committed') {
      const { writerId, changeSeq } = session.commit;
      const saved = !hasUnsyncedChanges(local) || (writerId === local.writerId && changeSeq >= local.clientChangeSeq);
      local = saved ? null : splitDraft(local);
    }
  }
  const mine = local && isWorthRestoring(local) ? local : null;
  const server = lookup.draft && !closing.includes(lookup.draft.draftId) ? lookup.draft : null;
  if (!server) return { draft: mine, keptOther: false };
  const theirs = () => ({ draft: fromServer(server, lookup, now, stored), keptOther: false });
  if (!local) return theirs();
  if (local.draftId !== server.draftId) return mine ? { draft: mine, keptOther: true } : theirs();

  const sameWriter = server.lastWriterId === local.writerId;
  if (sameWriter && server.lastChangeSeq > local.clientChangeSeq) return theirs();
  if (sameWriter || server.serverVersion === local.serverVersion) {
    // This device's text continues the server's. If the user erased all of it, the older server text must not return.
    if (!mine) return { draft: null, keptOther: false, close: local.draftId };
    return { keptOther: false, draft: { ...mine, serverVersion: server.serverVersion, serverExpiresAt: server.expiresAt,
      lastAckedChangeSeq: sameWriter ? Math.max(mine.lastAckedChangeSeq, server.lastChangeSeq) : mine.lastAckedChangeSeq } };
  }
  if (!mine || !hasUnsyncedChanges(mine) || sameContent(mine, server)) return theirs();
  return { draft: splitDraft(mine), keptOther: true };
}

export type DraftSession = ReturnType<ReturnType<typeof createDrafts>['open']>;
export function createDrafts({ storage, sync, now = Date.now }: { storage: DraftStorage; sync?: DraftSync; now?: () => number }) {
  const store = createDraftStore(storage, now);

  let closingChain: Promise<void> = Promise.resolve();
  /** Closes cancelled drafts on the server. Throws if one of them is still waiting. One run at a time, so a close is not
   * sent twice at once. Each run reads the list again, so it includes a draft cancelled during the previous run. */
  const flushClosing = () => {
    const next = closingChain.catch(() => {}).then(sendClosing);
    closingChain = next;
    return next;
  };
  const sendClosing = async () => {
    if (!sync) return;
    for (const { slot, ...request } of await store.closing()) {
      try { await sync.gateway.closeDraft(slot, { ...request, reason: 'discard' }); } catch (error) {
        if (['unavailable', 'rate_limited', 'unauthorized'].includes(codeOf(error))) throw error;
      }
      await store.removeClosing(request.draftId);
    }
  };
  const closeOnServer = async (draft: Pick<LocalDraftV2, 'draftId' | 'ownerEpoch' | 'contentEpoch'>, slot = slotFor()) => {
    if (!sync) return;
    const { draftId, ownerEpoch, contentEpoch } = draft, request = { draftId, ownerEpoch, contentEpoch };
    const recorded = await store.addClosing({ slot, ...request }).then(() => true, () => false);
    // Once recorded, every later save and lookup tries again.
    void (recorded ? flushClosing() : sync.gateway.closeDraft(slot, { ...request, reason: 'discard' })).catch(() => {});
  };

  /** Only the draft for this exact write or edit button. Rejects if the drafts cannot be checked safely. The caller can
   * still open an empty writer: the store and the server both refuse to overwrite a draft that was not seen. */
  async function find(target?: Pick<DraftTarget, 'id'>): Promise<FoundDraft | null> {
    const slot = slotFor(target);
    if (!sync) {
      const draft = await withTimeout(store.read(slot), DEVICE_LOOKUP_MS);
      if (!draft || isWorthRestoring(draft)) return draft && { draft, keptOther: false };
      await store.remove(slot, draft.draftId).catch(() => {});
      return null;
    }
    // If the device cannot be read, the server copy may still be offered: the store never overwrites unseen text.
    const stored = await withTimeout(store.read(slot), DEVICE_LOOKUP_MS).catch(() => null);
    await withTimeout(flushClosing(), SERVER_LOOKUP_MS).catch(() => {});
    const closing = (await withTimeout(store.closing(), DEVICE_LOOKUP_MS).catch(() => [])).map(d => d.draftId);
    let lookup: DraftLookup;
    try { lookup = await withTimeout(sync.gateway.getDraft(slot, stored?.draftId), SERVER_LOOKUP_MS); } catch (error) {
      const code = codeOf(error);
      if (code === 'epoch_changed') sync.onAccountChanged();
      // Only an unreachable server falls back to this device. After any other answer, private text stays hidden.
      if (code !== 'unavailable' && code !== 'rate_limited') throw error;
      const usable = stored && sameEpochs(stored, sync.epochs) && !closing.includes(stored.draftId) && isWorthRestoring(stored);
      return usable ? { draft: stored, keptOther: false } : null;
    }
    if (!sameEpochs(lookup, sync.epochs)) {
      sync.onAccountChanged();
      throw new DraftSyncError('epoch_changed');
    }
    const { draft, keptOther, close } = reconcile(stored, lookup, closing, now());
    if (close) await closeOnServer({ ...sync.epochs, draftId: close }, slot);
    if (stored && draft && draft.draftId !== stored.draftId && draft.continuesDraftId === stored.draftId) {
      // Saved now, so the same split is found next time.
      await store.write(draft, () => true).catch(() => {});
    } else if (stored && (!draft || !sameEpochs(stored, lookup))) await store.remove(slot, stored.draftId).catch(() => {});
    return draft && { draft, keptOther };
  }

  /** "Start over": this draft only, on this device and the server. */
  async function discard(draft: LocalDraftV2) {
    // The cancellation is recorded before the text is removed, so it survives if the app closes now.
    await closeOnServer(draft, slotOf(draft));
    await store.remove(slotOf(draft), draft.draftId);
  }

  function open(initial: LocalDraftV2) {
    const device = createDraftWriter(store, initial, now);
    if (!sync) return { ...device, commit: undefined };
    const { gateway } = sync, synced = sync;

    let session: { draftId: string; entryDate: string; sessionId: string } | undefined;
    let sessionChain: Promise<unknown> = Promise.resolve();
    /** Asks the server to check the date, once for each draft and date. One at a time, and again if the date changed
     * while waiting, so the answer for an older date is never used. */
    const ensureSession = (): Promise<string> => {
      const next = sessionChain.catch(() => {}).then(async () => {
        for (;;) {
          const d = device.current();
          if (session?.draftId === d.draftId && session.entryDate === d.entryDate) return session.sessionId;
          const { sessionId } = await gateway.beginDraft({
            draftId: d.draftId, entryDate: d.entryDate, ownerEpoch: d.ownerEpoch, contentEpoch: d.contentEpoch,
            ...(d.entryId !== undefined ? { mode: 'edit' as const, entryId: d.entryId, baseRevision: d.baseRevision ?? 0 } : { mode: 'new' as const }),
          });
          session = { draftId: d.draftId, entryDate: d.entryDate, sessionId };
        }
      });
      sessionChain = next;
      return next;
    };
    /** Sends the newest text. If an older date request reached the server late, the date is checked once more. If that
     * check refuses the date, the date itself is not allowed. */
    const send = async <T>(work: (d: LocalDraftV2, sessionId: string) => Promise<T>): Promise<T> => {
      for (let retry = true; ; retry = false) {
        const sessionId = await ensureSession();
        try { return await work(device.current(), sessionId); } catch (error) {
          if (!retry || codeOf(error) !== 'date_not_allowed') throw error;
          session = undefined;
        }
      }
    };
    const request = (d: LocalDraftV2, sessionId: string, kind: string) => ({
      draftId: d.draftId, sessionId, writerId: d.writerId, mutationId: `${d.writerId}_${kind}${d.clientChangeSeq}`,
      clientChangeSeq: d.clientChangeSeq, entryDate: d.entryDate, ownerEpoch: d.ownerEpoch, contentEpoch: d.contentEpoch,
      ...(d.referencePrompt ? { referencePrompt: d.referencePrompt } : {}),
    });

    let closed = false, stopped = false, saving = false, committing = false;
    let failures = 0, refusedSeq = 0;
    let firstChangeAt: number | undefined, lastSavedAt: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const needsSave = () => {
      const d = device.current(), notice = synced.notice;
      if (notice?.required && notice.confirmed !== notice.required) return false;
      return hasUnsyncedChanges(d) && d.clientChangeSeq > refusedSeq && (isWorthRestoring(d) || d.serverVersion > 0);
    };
    const cancelTimer = () => { clearTimeout(timer); timer = undefined; };
    const schedule = () => {
      if (closed || stopped || saving || committing || !needsSave()) return;
      const at = now();
      let delay: number;
      if (failures || lastSavedAt !== undefined) {
        if (timer !== undefined) return;
        delay = failures ? retryDelay(failures) : Math.max(SERVER_IDLE_MS, lastSavedAt! + SERVER_INTERVAL_MS - at);
      } else {
        // The first save waits for a pause, but not forever.
        firstChangeAt ??= at;
        cancelTimer();
        delay = Math.max(0, Math.min(SERVER_IDLE_MS, firstChangeAt + SERVER_INTERVAL_MS - at));
      }
      timer = setTimeout(() => { void save(); }, delay);
    };
    const split = () => {
      device.patch(splitDraft(device.current()));
      refusedSeq = 0; // the new draft counts its changes from 1
    };
    const save = async (): Promise<void> => {
      cancelTimer();
      if (closed || stopped || saving || committing || !needsSave()) return;
      saving = true;
      const before = device.current();
      let seq = before.clientChangeSeq;
      try {
        await device.flush().catch(() => {}); // the device copy is never older than the server's
        await flushClosing().catch(() => {}); // a cancelled draft must not block this one
        const result = await send((d, sessionId) => {
          seq = d.clientChangeSeq;
          return gateway.putDraft(slotOf(d), {
            ...request(d, sessionId, ''), title: d.title, body: d.body, expectedServerVersion: d.serverVersion });
        });
        failures = 0;
        lastSavedAt = now();
        const d = device.current();
        if (d.draftId === before.draftId) {
          device.patch({ serverVersion: result.serverVersion, serverExpiresAt: result.expiresAt,
            lastAckedChangeSeq: Math.max(d.lastAckedChangeSeq, Math.min(result.ackedChangeSeq, d.clientChangeSeq)) });
        }
      } catch (error) {
        // A save or a cancel is already deciding what happens to this draft.
        if (!closed && !committing && device.current().draftId === before.draftId) {
          failures++;
          const code = codeOf(error);
          if (code === 'version_conflict') {
            // Both versions are kept. This one stays on the device until it is saved as a diary.
            split(); stopped = true;
          } else if (code === 'expired') split(); // the user kept writing after 12 hours: a new draft, with a new date check
          else if (code === 'invalid' || code === 'date_not_allowed' || code === 'notice_required') refusedSeq = seq; // wait for the next edit
          // slot_conflict: another draft is there. Keep this one on the device, and try again in case that draft ends.
          else if (code !== 'unavailable' && code !== 'rate_limited' && code !== 'slot_conflict') stopped = true;
        }
      } finally {
        saving = false;
        schedule();
      }
    };

    /** Saves the text on screen as a diary. Resolves only after the server confirms it; on failure the draft is kept. */
    const commit = async (content: DraftContent): Promise<CommitReceipt> => {
      if (closed || committing) throw new DraftSyncError('unavailable');
      device.update(content);
      committing = true;
      cancelTimer();
      try {
        await device.flush().catch(() => {});
        for (let attempt = 1; ; attempt++) {
          try {
            const receipt = await commitOnce();
            closed = true;
            // If this fails, the next lookup sees that the draft was saved and removes it.
            await device.discard().catch(() => {});
            return receipt;
          } catch (error) {
            if (attempt === MAX_COMMIT_ATTEMPTS || !(error instanceof DraftSyncError)) throw error;
            const d = device.current(), { code, commit: saved } = error;
            if (code === 'version_conflict' || code === 'expired' || code === 'closed') {
              split(); // the user chose to save this text, so it becomes its own diary
            } else if (code === 'committed' && saved?.writerId === d.writerId && saved.entryDate === d.entryDate) {
              // An earlier save worked but its response was lost, and the text changed since. Edit that diary.
              device.patch({ draftId: makeId(), continuesDraftId: undefined, serverVersion: 0, lastAckedChangeSeq: 0,
                mode: 'edit', entryId: saved.entryId, baseRevision: saved.revision });
              await device.flush().catch(() => {});
              // It moved from the new-diary slot to that diary's edit slot, so it must not be offered as a new diary.
              if (d.mode === 'new') await store.remove(slotOf(d), d.draftId).catch(() => {});
            } else throw error;
          }
        }
      } finally {
        committing = false;
        schedule();
      }
    };
    const commitOnce = async () => {
      let mutationId: string | undefined;
      try {
        return await send((d, sessionId) => {
          const body = request(d, sessionId, 'commit_');
          mutationId = body.mutationId;
          return gateway.commitEntry({ ...body, title: d.title.trim(), body: d.body.trim(), knownServerVersion: d.serverVersion });
        });
      } catch (error) {
        if (codeOf(error) !== 'unavailable' || !mutationId) throw error;
        // The response was lost: ask whether the diary was saved. Saving again is safe, because the mutationId is the same.
        const receipt = await gateway.getCommitStatus(mutationId).catch(() => null);
        if (receipt) return receipt;
        throw error;
      }
    };

    void ensureSession().catch(() => {}); // checks the date as early as possible; every save tries again
    schedule();
    return {
      current: device.current,
      update(content: DraftContent) {
        const { entryDate } = device.current();
        device.update(content);
        if (content.entryDate !== entryDate) void ensureSession().catch(() => {});
        schedule();
      },
      /** Best effort when the app is hidden. The server part may not finish. */
      async flush() { void save(); await device.flush(); },
      release() { closed = true; cancelTimer(); return device.release(); },
      async discard() {
        const d = device.current();
        closed = true; cancelTimer();
        if (d.clientChangeSeq > 0) await closeOnServer(d, slotOf(d)).catch(() => {});
        await device.discard();
      },
      commit,
    };
  }

  return {
    find, discard, open,
    create: (content: DraftContent, target?: DraftTarget) => newDraft(content, target, sync?.epochs),
    /** This diary was deleted. */
    forget: (target: Pick<DraftTarget, 'id'>) => store.remove(slotFor(target)),
    clearAll: store.clearAll,
  };
}
