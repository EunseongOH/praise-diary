import type { Auth } from 'firebase/auth';
import {
  collection, doc, documentId, getCountFromServer, getDocFromServer, getDocsFromServer, limit as limitTo, orderBy, query, runTransaction,
  startAfter, where,
} from 'firebase/firestore';
import type { DocumentData, Firestore, QueryConstraint, Transaction } from 'firebase/firestore';
import type { DiaryReflection, MonthId } from '../types.ts';
import { DiaryAccessError } from './contract.ts';
import type {
  CursorPage, DiaryRepository, EntryIndex, EntryRecord, PageRequest, PreferencesEdit,
  ReflectionRecord, UserPreferences,
} from './contract.ts';
import { fromFirestoreDocument } from './providerCodecs.ts';
import {
  DEFAULT_PREFERENCES, assertArtworkChoice, assertArtworkKey, assertDate, assertId, assertText, assertYear, cursorAfter, editReflection,
  nextPreferences, parsePage,
} from './validation.ts';

/** Firestore adapter. NOT connected to the app: real Toss sign-in is still unverified.
 *
 *   users/{uid}/entries/{id}       diary text
 *   users/{uid}/entryIndex/{id}    no text; written in the SAME transaction as its entry. Also owns reflectionCount,
 *                                  so a delete and a concurrent new reflection cannot both succeed.
 *   users/{uid}/reflections/{id}   1:N, linked by entryId
 *   users/{uid}/preferences/current, users/{uid}/artworkSeen/{key}
 *   users/{uid}/artworkChoices/{yyyy-mm}   the artwork chosen for a month that offers several; created once, never changed
 *
 * New diaries and edits are saved only by the server (DraftSyncGateway.commitEntry). It checks the date, decides whether
 * the month's artwork may still change, and finishes the draft in the same transaction.
 *
 * Reads always ask the server (CachedDiaryRepository is the only cache). Writes are always transactions: a plain
 * setDoc would be queued offline and could look saved before the server accepted it.
 */
export class FirestoreDiaryRepository implements DiaryRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly uid: string;
  private readonly now: () => string;
  /** Documents read by this device so far, as Firestore bills them (an empty query is 1). For cost checks only. */
  reads = 0;

  /** The owner is the signed-in user, never an argument. Create a new instance after every sign-in. */
  constructor(db: Firestore, auth: Auth, now: () => string = () => new Date().toISOString()) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new DiaryAccessError('unauthorized', '로그인이 필요합니다.');
    this.db = db; this.auth = auth; this.uid = uid; this.now = now;
  }

  listMonth(month: MonthId) {
    return this.listBetween(month + '-01', month + '-31');
  }
  /** Diaries dated from..to (inclusive), newest first. */
  listBetween(from: string, to: string) {
    return this.run(async () => {
      assertDate(from); assertDate(to.replace(/-3[01]$/, '-28'));
      return this.readEntries([where('entryDate', '>=', from), where('entryDate', '<=', to), ...newestFirst]);
    });
  }
  /** No text: dates, revisions and reflection counts of the diaries dated from..to (inclusive). */
  listIndexBetween(from: string, to: string) {
    return this.run(async () => {
      assertDate(from); assertDate(to.replace(/-3[01]$/, '-28'));
      const found = await getDocsFromServer(query(this.path('entryIndex'), where('entryDate', '>=', from), where('entryDate', '<=', to)));
      this.reads += Math.max(1, found.size);
      return found.docs.map(d => this.toIndex(d.id, d.data()));
    });
  }
  /** No text: the index of these diaries (30 per query, Firestore's limit for "in"). */
  listIndexFor(ids: string[]) {
    return this.run(async () => {
      ids.forEach(assertId);
      const found = await Promise.all(Array.from({ length: Math.ceil(ids.length / 30) }, (_, i) =>
        getDocsFromServer(query(this.path('entryIndex'), where(documentId(), 'in', ids.slice(i * 30, i * 30 + 30))))));
      this.reads += found.reduce((sum, page) => sum + Math.max(1, page.size), 0);
      return found.flatMap(page => page.docs.map(d => this.toIndex(d.id, d.data())));
    });
  }
  /** One read for each 1,000 diaries. */
  countEntries() {
    return this.run(async () => {
      this.reads += 1;
      return (await getCountFromServer(this.path('entryIndex'))).data().count;
    });
  }
  listArchivePage(request: PageRequest) {
    return this.run(async (): Promise<CursorPage<EntryRecord>> => {
      const { limit, after } = parsePage(request);
      const found = await this.readEntries([...newestFirst, ...(after ? [startAfter(...after)] : []), limitTo(limit + 1)]);
      const items = found.slice(0, limit), last = items.at(-1);
      return { items, nextCursor: last && found.length > limit ? cursorAfter(last) : null };
    });
  }
  listYearIndex(year: number) {
    return this.run(async () => {
      assertYear(year);
      const found = await getDocsFromServer(query(this.path('entryIndex'),
        where('entryDate', '>=', `${year}-01-01`), where('entryDate', '<=', `${year}-12-31`), ...newestFirst));
      this.reads += Math.max(1, found.size);
      return found.docs.map(d => this.toIndex(d.id, d.data()));
    });
  }
  getEntry(id: string) {
    return this.run(async () => {
      assertId(id);
      const found = await getDocFromServer(this.ref('entries', id));
      this.reads += 1;
      return found.exists() ? fromFirestoreDocument(id, found.data(), this.uid) : null;
    });
  }
  async createEntry(): Promise<never> {
    throw new DiaryAccessError('unauthorized', '새 일기는 작성 화면에서 저장해 주세요.');
  }
  async updateEntry(): Promise<never> {
    throw new DiaryAccessError('unauthorized', '일기는 수정 화면에서 저장해 주세요.');
  }
  /** Deleting goes through the server (DraftSyncGateway.deleteEntry), which keeps the diary in the trash for 7 days. */
  async deleteEntry(): Promise<never> {
    throw new DiaryAccessError('unauthorized', '일기는 서버에서 삭제해 주세요.');
  }
  listReflections(entryId: string) {
    return this.run(async () => {
      assertId(entryId);
      const found = await getDocsFromServer(query(this.path('reflections'), where('entryId', '==', entryId)));
      this.reads += Math.max(1, found.size);
      return found.docs.map(d => this.toReflection(d.id, d.data()))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    });
  }
  saveReflection(reflection: DiaryReflection, expectedRevision?: number) {
    return this.write(async tx => {
      assertId(reflection.id); assertId(reflection.entryId); assertText(reflection.body); assertDate(reflection.reflectionDate);
      const noteRef = this.ref('reflections', reflection.id), indexRef = this.ref('entryIndex', reflection.entryId);
      const found = await tx.get(noteRef), index = await tx.get(indexRef);
      if (!index.exists()) throw new DiaryAccessError('not_found', '연결할 일기를 찾을 수 없습니다.');
      const old = found.exists() ? this.toReflection(found.id, found.data()) : null;
      if (old && old.entryId !== reflection.entryId) throw new DiaryAccessError('conflict', '회고의 원문을 바꿀 수 없습니다.');
      if (old) assertRevision(old.revision, expectedRevision);
      if (!old && expectedRevision !== undefined) throw new DiaryAccessError('not_found', '회고를 찾을 수 없습니다.');
      const { id, entryId, body, reflectionDate, createdAt, updatedAt } = reflection;
      const next: ReflectionRecord = old
        ? { ...editReflection(old, reflection), revision: old.revision + 1 }
        : { id, entryId, body, reflectionDate, createdAt, updatedAt, revision: 1 };
      const { id: _id, ...fields } = next;
      tx.set(noteRef, { ownerId: this.uid, ...fields });
      if (!old) tx.update(indexRef, { reflectionCount: this.owned(index.data()).reflectionCount + 1 });
      return next;
    });
  }
  deleteReflection(entryId: string, reflectionId: string) {
    return this.write(async tx => {
      assertId(entryId); assertId(reflectionId);
      const noteRef = this.ref('reflections', reflectionId), indexRef = this.ref('entryIndex', entryId);
      const found = await tx.get(noteRef), index = await tx.get(indexRef);
      if (!found.exists() || !index.exists() || this.owned(found.data()).entryId !== entryId) return false;
      tx.delete(noteRef);
      tx.update(indexRef, { reflectionCount: this.owned(index.data()).reflectionCount - 1 });
      return true;
    });
  }
  getPreferences() {
    return this.run(async () => { this.reads += 1; return this.toPreferences((await getDocFromServer(this.ref('preferences', 'current'))).data()); });
  }
  updatePreferences(edit: PreferencesEdit) {
    // The server also records which months the old boundary had closed (PUT /preferences/boundary-hour).
    if (edit.patch.boundaryHour !== undefined) return Promise.reject(new DiaryAccessError('unauthorized', '하루가 바뀌는 시간은 서버에서 저장해 주세요.'));
    return this.write(async tx => {
      const ref = this.ref('preferences', 'current');
      const next = nextPreferences(this.toPreferences((await tx.get(ref)).data()), edit);
      tx.set(ref, { ownerId: this.uid, ...next });
      return next;
    });
  }
  hasSeenArtwork(artworkKey: string) {
    return this.run(async () => { this.reads += 1; return (await getDocFromServer(this.seenRef(artworkKey))).exists(); });
  }
  markArtworkSeen(artworkKey: string) {
    return this.write(async tx => {
      const ref = this.seenRef(artworkKey);
      if (!(await tx.get(ref)).exists()) tx.set(ref, { ownerId: this.uid, artworkKey, seenAt: this.now() });
    });
  }
  listArtworkChoices() {
    return this.run(async () => {
      const found = await getDocsFromServer(query(this.path('artworkChoices')));
      this.reads += Math.max(1, found.size);
      return Object.fromEntries(found.docs.map(d => [d.id, String(this.owned(d.data()).artworkKey)]));
    });
  }
  chooseArtwork(month: MonthId, artworkKey: string) {
    return this.write(async tx => {
      assertArtworkChoice(month, artworkKey);
      const ref = this.ref('artworkChoices', month), found = await tx.get(ref);
      if (found.exists()) return String(this.owned(found.data()).artworkKey);
      tx.set(ref, { ownerId: this.uid, month, artworkKey, chosenAt: this.now() });
      return artworkKey;
    });
  }

  private path(name: string) { return collection(this.db, 'users', this.uid, name); }
  private ref(name: string, id: string) { return doc(this.db, 'users', this.uid, name, id); }
  private seenRef(key: string) { assertArtworkKey(key); return this.ref('artworkSeen', key.replace('/', '__')); }
  private async readEntries(constraints: QueryConstraint[]) {
    const found = await getDocsFromServer(query(this.path('entries'), ...constraints));
    this.reads += Math.max(1, found.size);
    return found.docs.map(d => fromFirestoreDocument(d.id, d.data(), this.uid));
  }
  private owned(data: DocumentData): DocumentData {
    if (data.ownerId !== this.uid) throw new DiaryAccessError('unauthorized', '이 기록에 접근할 수 없습니다.');
    return data;
  }
  private toIndex(id: string, data: DocumentData): EntryIndex {
    const { entryDate, createdAt, updatedAt, revision, reflectionCount, artworkExcluded } = this.owned(data);
    return { id, entryDate, createdAt, updatedAt, revision, reflectionCount, ...(artworkExcluded === true ? { artworkExcluded } : {}) };
  }
  private toReflection(id: string, data: DocumentData): ReflectionRecord {
    const { entryId, body, reflectionDate, createdAt, updatedAt, revision } = this.owned(data);
    return { id, entryId, body, reflectionDate, createdAt, updatedAt, revision };
  }
  private toPreferences(data: DocumentData | undefined): UserPreferences {
    if (!data) return { ...DEFAULT_PREFERENCES };
    const { boundaryHour, reducedMotion, rediscoverUnlockedAt, postGoalCopyCounter, revision } = this.owned(data);
    return { boundaryHour, reducedMotion, rediscoverUnlockedAt, postGoalCopyCounter, revision };
  }
  private assertSession() {
    if (this.auth.currentUser?.uid !== this.uid) throw new DiaryAccessError('unauthorized', '로그인 정보가 바뀌었습니다.');
  }
  /** Checked before AND after: a response that arrives after an account switch is discarded. */
  private async run<T>(work: () => Promise<T>): Promise<T> {
    this.assertSession();
    let result: T;
    try { result = await work(); } catch (error) { this.assertSession(); throw toAccessError(error); }
    this.assertSession();
    return result;
  }
  private write<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const attempt = () => runTransaction(this.db, async tx => {
      this.assertSession();
      const result = await work(tx);
      this.assertSession(); // the account may have changed while the transaction was reading
      return result;
    });
    // Rules are checked against the newest document, so losing a race to another device is reported as
    // permission-denied. A denied commit wrote nothing: one fresh attempt finds the real reason (conflict, deleted),
    // and a truly forbidden write is simply denied again.
    return this.run(() => attempt().catch(error => {
      if ((error as { code?: unknown } | null)?.code !== 'permission-denied') throw error;
      return attempt();
    }));
  }
}

const newestFirst = [orderBy('entryDate', 'desc'), orderBy('createdAt', 'desc'), orderBy(documentId(), 'desc')];
const changedElsewhere = () => new DiaryAccessError('conflict', '다른 기기의 수정 사항이 있습니다.');
function assertRevision(actual: number, expected: number | undefined) { if (actual !== expected) throw changedElsewhere(); }

/** Provider messages may contain document paths, so they are never passed on to the UI or logs. */
function toAccessError(error: unknown): DiaryAccessError {
  if (error instanceof DiaryAccessError) return error;
  switch ((error as { code?: unknown } | null)?.code) {
    case 'permission-denied': case 'unauthenticated':
      return new DiaryAccessError('unauthorized', '이 기록에 접근할 수 없습니다.');
    case 'aborted': case 'already-exists': return changedElsewhere();
    default:
      return new DiaryAccessError('unavailable', '연결이 불안정해요. 잠시 후 다시 시도해 주세요.');
  }
}
