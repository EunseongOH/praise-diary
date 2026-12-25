/** Builds the app's backend for ONE signed-in Firebase user. Shared by the real Toss build and the emulator tests, so
 * both run the same code after sign-in. Nothing private is returned before the account check has finished.
 *
 * Reading: only this month's diaries and the number of diaries at start. Everything else is read when a screen needs it
 * (see DiaryBackend), and reflections only when a diary is opened.
 */
import { onAuthStateChanged, type Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { createDraftGateway } from './access/draftGateway';
import { createReminderGateway } from './access/reminderGateway';
import { FirestoreDiaryRepository } from './access/firestoreRepository';
import { DraftSyncError, type ArchiveSearchItem, type EntryIndex, type EntryRecord } from './access/contract';
import { fromFirestoreDocument } from './access/providerCodecs';
import type { DiaryBackend, LoadedEntries } from './backend';
import { WithdrawnAccount } from './withdrawnAccount';
import { MONTH_THEMES, themesFor, validChoices } from './themes';
import { SERVICE_START, monthOf, serviceDate } from '../lib/date';


const FIRST = '2000-01-01', LAST = '2999-12-31';
const countsOf = (index: EntryIndex[]) => new Map(index.map(item => [item.id, item.reflectionCount]));

export async function connectBackend({ auth, db, apiBaseUrl, onAccountChanged, onAnalyticsAllowed }: {
  auth: Auth; db: Firestore; apiBaseUrl: string; onAccountChanged: () => void;
  onAnalyticsAllowed?: (allowed: boolean | undefined) => void;
}): Promise<DiaryBackend> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw Error('not_signed_in');
  const isCurrentUser = () => auth.currentUser?.uid === uid;
  let clockOffset = 0;
  const gateway = createDraftGateway({ baseUrl: apiBaseUrl, isCurrentUser, getIdToken: () => auth.currentUser!.getIdToken(),
    onServerTime: serverNow => { clockOffset = serverNow - Date.now(); } });
  const repository = new FirestoreDiaryRepository(db, auth);
  const reminderAvailable=import.meta.env?.VITE_BACKEND==='firebase'
    && import.meta.env?.VITE_REMINDER_FEATURE_ENABLED==='1'
    && import.meta.env?.VITE_LIVE_TEST!=='1'
    && (import.meta.env?.VITE_REMINDER_TEMPLATE_CODE === 'dajeongrok-diary-reminder')
    && /^https:\/\//.test(import.meta.env?.VITE_REMINDER_API_URL??'');
  const reminder=reminderAvailable?createReminderGateway({
    baseUrl:import.meta.env?.VITE_REMINDER_API_URL,isCurrentUser,
    getIdToken:()=>auth.currentUser!.getIdToken(),
  }):undefined;
  // Joins on the first call. Its time comes from the server, never from this device.
  const account = await gateway.getAccount().catch(error => {
    if (error instanceof DraftSyncError && error.code === 'withdrawn') throw new WithdrawnAccount(async () => { await gateway.rejoin(); });
    throw error;
  });
  onAnalyticsAllowed?.(account.analyticsAllowed);
  const { ownerEpoch, contentEpoch, earliestEntryDate } = account;
  const epochs = { ownerEpoch, contentEpoch };
  let notice = account.notice;
  const now = () => Date.now() + clockOffset;
  const preferences = await repository.getPreferences();
  const startMonth = monthOf(serviceDate(new Date(now()), preferences.boundaryHour));
  const loadRange = async (from: string, to: string, withCounts = true): Promise<LoadedEntries> => {
    const [entries, index] = await Promise.all([repository.listBetween(from, to), withCounts ? repository.listIndexBetween(from, to) : []]);
    return { entries, counts: countsOf(index) };
  };
  const joinMonth = monthOf(earliestEntryDate ?? SERVICE_START);
  const keys = { first: `${joinMonth}/first-visit`, home: `${joinMonth}/home-hint`, month: `${startMonth}/entry-intro` };
  // Read only once such a month has come. If it cannot be read the app still opens: choosing again finds the earlier choice.
  const offersChoice = MONTH_THEMES.some(theme => theme.month <= startMonth && themesFor(theme.month).length > 1);
  const [first, homeHint, month, start, entryTotal, chosen] = await Promise.all([
    repository.hasSeenArtwork(keys.first), repository.hasSeenArtwork(keys.home), repository.hasSeenArtwork(keys.month),
    loadRange(startMonth + '-01', startMonth + '-31'), repository.countEntries(),
    offersChoice ? repository.listArtworkChoices().catch(() => ({})) : {}]);
  if (!isCurrentUser()) throw Error('The account changed during sign-in.');
  onAuthStateChanged(auth, () => { if (!isCurrentUser()) onAccountChanged(); });

  // One preference write at a time, each on the newest server copy: a quick second change must not be refused.
  let preferenceWrites = Promise.resolve();
  return {
    gateway, epochs, earliestEntryDate, now, onAccountChanged, preferences, reminder,
    submitSupport: input => gateway.submitSupport(input),
    listSupport: async () => (await gateway.listSupport()).items,
    startMonth, entries: start.entries, counts: start.counts, entryTotal,
    get notice() { return notice; },
    async confirmNotice() {
      if (!notice.required) return;
      await gateway.confirmNotice({ version: notice.required, ...epochs });
      notice = { ...notice, confirmed: notice.required };
    },
    loadRange,
    loadDays: month => repository.listIndexBetween(month + '-01', month + '-31'),
    async loadArchivePage(cursor, limit, known) {
      const page = await repository.listArchivePage({ limit, cursor });
      const index = await repository.listIndexFor(page.items.map(item => item.id).filter(id => !known.has(id)));
      return { entries: page.items, counts: countsOf(index), nextCursor: page.nextCursor };
    },
    async loadAll() {
      const entries: EntryRecord[] = [];
      for (let cursor: string | null = null, first = true; first || cursor; first = false) {
        const page: Awaited<ReturnType<typeof repository.listArchivePage>> = await repository.listArchivePage({ limit: 100, cursor });
        entries.push(...page.items);
        cursor = page.nextCursor;
      }
      return { entries, counts: countsOf(await repository.listIndexBetween(FIRST, LAST)) };
    },
    /** The server may stop a step early (time, reads): asked again from its cursor until the page is full or the last
     * diary was checked, so fewer results never look like all of them. Stops asking once `wanted` says no (a newer
     * search replaced it): a request already sent may still be paid for. */
    async searchArchive(request, wanted = () => true) {
      const items: ArchiveSearchItem[] = [];
      let cursor = request.cursor;
      do {
        if (!wanted()) throw Error('search_replaced');
        const page = await gateway.searchArchive({ ...request, cursor, limit: request.limit - items.length, ...epochs });
        // As stored, checked like any other read: another owner's or a broken diary is refused.
        items.push(...page.items.map(item => ({ ...item, entry: fromFirestoreDocument(item.entry.id, item.entry, uid) })));
        cursor = page.nextCursor;
      } while (cursor && items.length < request.limit);
      return { items, nextCursor: cursor };
    },
    listIndex: () => repository.listIndexBetween(FIRST, LAST),
    listReflections: id => repository.listReflections(id),
    readCount: () => repository.reads,
    visit: { first, month, homeHint, mark: kind => repository.markArtworkSeen(keys[kind]) },
    artworkChoices: validChoices(chosen),
    chooseArtwork: (month, key) => repository.chooseArtwork(month, key),
    async scope() {
      if (!isCurrentUser()) throw Error('draft_identity_changed');
      return `uid:${uid}`;
    },
    getEntry: id => repository.getEntry(id),
    saveBoundaryHour: hour => gateway.saveBoundaryHour({ boundaryHour: hour, ...epochs }),
    savePreferences: patch => {
      const write = preferenceWrites.then(async () => {
        const { revision } = await repository.getPreferences();
        await repository.updatePreferences({ expectedRevision: revision, patch });
      });
      preferenceWrites = write.catch(() => {});
      return write;
    },
    deleteEntry: (id, expectedRevision) => gateway.deleteEntry(id, { expectedRevision, ...epochs }),
    listTrash: () => gateway.listTrash(),
    async restoreEntry(id) {
      await gateway.restoreEntry(id, epochs);
      const [entry, notes] = await Promise.all([repository.getEntry(id), repository.listReflections(id)]);
      if (!entry) throw Error('entry_missing');
      return { entry, reflections: notes };
    },
    purgeTrashed: async id => { await gateway.purgeTrashed(id, epochs); },
    deleteAll: async () => { await gateway.deleteAll(epochs); },
    async withdraw(reason) {
      try { await gateway.withdraw({ ...epochs, ...reason }); } catch (error) {
        // The answer may have been lost after the server finished, and the sign-in may already be gone: ask again.
        const now = await gateway.getAccount().then(() => 'active', (found: unknown) => found instanceof DraftSyncError ? found.code : 'unavailable');
        if (now === 'withdrawn') return;
        throw now === 'unauthorized' ? Error('withdraw_unknown') : error;
      }
    },
    reflectionStore: repository,
  };
}
