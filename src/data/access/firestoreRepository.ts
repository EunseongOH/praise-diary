import type { Auth } from 'firebase/auth';
import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit as limitTo, orderBy, query, runTransaction,
  startAfter, where,
} from 'firebase/firestore';
import type { DocumentData, Firestore, QueryConstraint, Transaction } from 'firebase/firestore';
import type { DiaryReflection, MonthId } from '../types.ts';
import { DiaryAccessError } from './contract.ts';
import type {
  CursorPage, DiaryRepository, EntryDraft, EntryEdit, EntryIndex, EntryRecord, PageRequest, PreferencesEdit,
  ReflectionRecord, UserPreferences,
} from './contract.ts';
import { fromFirestoreDocument, toFirestoreDocument } from './providerCodecs.ts';
import {
  DEFAULT_PREFERENCES, assertArtworkKey, assertDate, assertId, assertText, assertYear, cursorAfter, editReflection,
  isSameCreate, nextPreferences, parsePage,
} from './validation.ts';

/** Firestore adapter. NOT connected to the app: real Toss sign-in is still unverified.
 *
 *   users/{uid}/entries/{id}       diary text
 *   users/{uid}/entryIndex/{id}    no text; written in the SAME transaction as its entry. Also owns reflectionCount,
 *                                  so a delete and a concurrent new reflection cannot both succeed.
 *   users/{uid}/reflections/{id}   1:N, linked by entryId
 *   users/{uid}/preferences/current, users/{uid}/artworkSeen/{key}
 *
 * Reads always ask the server (CachedDiaryRepository is the only cache). Writes are always transactions: a plain
 * setDoc would be queued offline and could look saved before the server accepted it.
 */
export class FirestoreDiaryRepository implements DiaryRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly uid: string;
  private readonly now: () => string;

  /** The owner is the signed-in user, never an argument. Create a new instance after every sign-in. */
  constructor(db: Firestore, auth: Auth, now: () => string = () => new Date().toISOString()) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new DiaryAccessError('unauthorized', '로그인이 필요합니다.');
    this.db = db; this.auth = auth; this.uid = uid; this.now = now;
  }

  listMonth(month: MonthId) {
    return this.run(async () => {
      assertDate(month + '-01');
      return this.readEntries([where('entryDate', '>=', month + '-01'), where('entryDate', '<=', month + '-31'), ...newestFirst]);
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
      return found.docs.map((d): EntryIndex => {
        const { entryDate, createdAt, updatedAt, revision, reflectionCount } = this.owned(d.data());
        return { id: d.id, entryDate, createdAt, updatedAt, revision, reflectionCount };
      });
    });
  }
  getEntry(id: string) {
    return this.run(async () => {
      assertId(id);
      const found = await getDocFromServer(this.ref('entries', id));
      return found.exists() ? fromFirestoreDocument(id, found.data(), this.uid) : null;
    });
  }
  createEntry(draft: EntryDraft) {
    return this.write(async tx => {
      assertId(draft.id); assertDate(draft.entryDate); assertText(draft.body);
      const entryRef = this.ref('entries', draft.id);
      const found = await tx.get(entryRef);
      if (found.exists()) {
        const saved = fromFirestoreDocument(draft.id, found.data(), this.uid);
        if (isSameCreate(saved, draft)) return saved;
        throw new DiaryAccessError('conflict', '이미 존재하는 일기입니다.');
      }
      const entry: EntryRecord = { ...draft, updatedAt: this.now(), revision: 1 };
      tx.set(entryRef, toFirestoreDocument(entry, this.uid));
      tx.set(this.ref('entryIndex', entry.id), this.indexOf(entry, 0));
      return entry;
    });
  }
  updateEntry({ id, expectedRevision, body, title, referencePrompt }: EntryEdit) {
    return this.write(async tx => {
      assertId(id); assertText(body);
      const entryRef = this.ref('entries', id), indexRef = this.ref('entryIndex', id);
      const found = await tx.get(entryRef), index = await tx.get(indexRef);
      if (!found.exists() || !index.exists()) throw new DiaryAccessError('not_found', '일기를 찾을 수 없습니다.');
      const old = fromFirestoreDocument(id, found.data(), this.uid);
      assertRevision(old.revision, expectedRevision);
      const entry: EntryRecord = { ...old, body, title, referencePrompt, updatedAt: this.now(), revision: old.revision + 1 };
      tx.set(entryRef, toFirestoreDocument(entry, this.uid));
      tx.set(indexRef, this.indexOf(entry, this.owned(index.data()).reflectionCount));
      return entry;
    });
  }
  async deleteEntry(id: string, expectedRevision: number) {
    // Transactions cannot run queries: find the linked reflections first, then verify inside that none changed.
    const linked = (await this.listReflections(id)).map(r => r.id);
    return this.write(async tx => {
      const entryRef = this.ref('entries', id), indexRef = this.ref('entryIndex', id);
      const found = await tx.get(entryRef), index = await tx.get(indexRef);
      if (!found.exists() || !index.exists()) return false;
      assertRevision(this.owned(found.data()).revision, expectedRevision);
      const reflections = await Promise.all(linked.map(r => tx.get(this.ref('reflections', r))));
      if (this.owned(index.data()).reflectionCount !== linked.length || reflections.some(r => !r.exists())) throw changedElsewhere();
      for (const r of reflections) tx.delete(r.ref);
      tx.delete(entryRef); tx.delete(indexRef);
      return true;
    });
  }
  listReflections(entryId: string) {
    return this.run(async () => {
      assertId(entryId);
      const found = await getDocsFromServer(query(this.path('reflections'), where('entryId', '==', entryId)));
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
    return this.run(async () => this.toPreferences((await getDocFromServer(this.ref('preferences', 'current'))).data()));
  }
  updatePreferences(edit: PreferencesEdit) {
    return this.write(async tx => {
      const ref = this.ref('preferences', 'current');
      const next = nextPreferences(this.toPreferences((await tx.get(ref)).data()), edit);
      tx.set(ref, { ownerId: this.uid, ...next });
      return next;
    });
  }
  hasSeenArtwork(artworkKey: string) {
    return this.run(async () => (await getDocFromServer(this.seenRef(artworkKey))).exists());
  }
  markArtworkSeen(artworkKey: string) {
    return this.write(async tx => {
      const ref = this.seenRef(artworkKey);
      if (!(await tx.get(ref)).exists()) tx.set(ref, { ownerId: this.uid, artworkKey, seenAt: this.now() });
    });
  }

  private path(name: string) { return collection(this.db, 'users', this.uid, name); }
  private ref(name: string, id: string) { return doc(this.db, 'users', this.uid, name, id); }
  private seenRef(key: string) { assertArtworkKey(key); return this.ref('artworkSeen', key.replace('/', '__')); }
  private async readEntries(constraints: QueryConstraint[]) {
    const found = await getDocsFromServer(query(this.path('entries'), ...constraints));
    return found.docs.map(d => fromFirestoreDocument(d.id, d.data(), this.uid));
  }
  private owned(data: DocumentData): DocumentData {
    if (data.ownerId !== this.uid) throw new DiaryAccessError('unauthorized', '이 기록에 접근할 수 없습니다.');
    return data;
  }
  private indexOf({ entryDate, createdAt, updatedAt, revision }: EntryRecord, reflectionCount: number) {
    return { ownerId: this.uid, entryDate, createdAt, updatedAt, revision, reflectionCount };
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
