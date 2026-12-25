import type { DiaryReflection, MonthId } from '../types.ts';
import { DiaryAccessError, makeEntryIndex } from './contract.ts';
import { DEFAULT_PREFERENCES, assertArtworkChoice, assertArtworkKey, assertDate, assertId, assertText, assertYear, compareEntries, cursorAfter, editReflection, isSameCreate, nextPreferences, parsePage } from './validation.ts';
import type { CursorPage, DiaryRepository, EntryDraft, EntryEdit, EntryRecord, PageRequest, PreferencesEdit, ReflectionRecord, UserPreferences } from './contract.ts';

/** TEST/REVIEW ONLY. This is not real authentication or a production persistence engine.
 * Shared fake DB partitions records by the test user's ID.
 */
type UserBucket = {
  entries: Map<string, EntryRecord>;
  reflections: Map<string, ReflectionRecord>;
  preferences: UserPreferences;
  seenArtwork: Set<string>;
  artworkChoices: Map<string, string>;
};
function freshBucket(): UserBucket {
  return {
    entries: new Map(), reflections: new Map(), seenArtwork: new Set(), artworkChoices: new Map(),
    preferences: { ...DEFAULT_PREFERENCES },
  };
}
function clone<T>(value: T): T { return structuredClone(value); }
/** Test-only adapter: all logic has the same public API regardless of future provider. */
class ScopedMemoryRepository implements DiaryRepository {
  private readonly bucket: UserBucket;
  private readonly now: () => string;
  constructor(bucket: UserBucket, now: () => string) { this.bucket = bucket; this.now = now; }

  async listMonth(month: MonthId) {
    return clone([...this.bucket.entries.values()].filter(e => e.entryDate.slice(0, 7) === month).sort(compareEntries));
  }
  async listArchivePage(request: PageRequest): Promise<CursorPage<EntryRecord>> {
    const { limit, after } = parsePage(request);
    const sorted = [...this.bucket.entries.values()].sort(compareEntries);
    let start = 0;
    if (after) {
      start = sorted.findIndex(e => compareEntries(e, { entryDate: after[0], createdAt: after[1], id: after[2] } as EntryRecord) > 0);
      if (start < 0) start = sorted.length;
    }
    const page = sorted.slice(start, start + limit);
    const last = page.at(-1);
    return { items: clone(page), nextCursor: last && start + limit < sorted.length ? cursorAfter(last) : null };
  }
  async listYearIndex(year: number) {
    assertYear(year);
    const prefix = String(year) + '-';
    return [...this.bucket.entries.values()].filter(e => e.entryDate.startsWith(prefix))
      .sort(compareEntries).map(e => makeEntryIndex(e,
        [...this.bucket.reflections.values()].filter(r => r.entryId === e.id).length));
  }
  async getEntry(id: string) { return clone(this.bucket.entries.get(id) ?? null); }
  async createEntry(draft: EntryDraft) {
    assertId(draft.id); assertDate(draft.entryDate); assertText(draft.body);
    const saved = this.bucket.entries.get(draft.id);
    if (saved && isSameCreate(saved, draft)) return clone(saved);
    if (saved) throw new DiaryAccessError('conflict', '이미 존재하는 일기입니다.');
    const result: EntryRecord = { ...clone(draft), updatedAt: this.now(), revision: 1 };
    this.bucket.entries.set(draft.id, result);
    return clone(result);
  }
  async updateEntry({ id, expectedRevision, body, title, referencePrompt }: EntryEdit) {
    const old = this.bucket.entries.get(id);
    if (!old) throw new DiaryAccessError('not_found', '일기를 찾을 수 없습니다.');
    if (old.revision !== expectedRevision) throw new DiaryAccessError('conflict', '다른 기기의 수정 사항이 있습니다.');
    assertText(body);
    const next: EntryRecord = { ...old, body, title, referencePrompt, updatedAt: this.now(), revision: old.revision + 1 };
    this.bucket.entries.set(id, next);
    return clone(next);
  }
  async deleteEntry(id: string, expectedRevision: number) {
    const old = this.bucket.entries.get(id);
    if (!old) return false;
    if (old.revision !== expectedRevision) throw new DiaryAccessError('conflict', '다른 기기의 수정 사항이 있습니다.');
    this.bucket.entries.delete(id);
    for (const [rid, reflection] of this.bucket.reflections) if (reflection.entryId === id) this.bucket.reflections.delete(rid);
    return true;
  }
  async listReflections(entryId: string) {
    if (!this.bucket.entries.has(entryId)) return [];
    return clone([...this.bucket.reflections.values()].filter(r => r.entryId === entryId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)));
  }
  async saveReflection(reflection: DiaryReflection, expectedRevision?: number) {
    assertId(reflection.id); assertText(reflection.body); assertDate(reflection.reflectionDate);
    if (!this.bucket.entries.has(reflection.entryId)) throw new DiaryAccessError('not_found', '연결할 일기를 찾을 수 없습니다.');
    const old = this.bucket.reflections.get(reflection.id);
    if (old && old.entryId !== reflection.entryId) throw new DiaryAccessError('conflict', '회고의 원문을 바꿀 수 없습니다.');
    if (old && expectedRevision !== old.revision) throw new DiaryAccessError('conflict', '다른 기기의 수정 사항이 있습니다.');
    if (!old && expectedRevision !== undefined) throw new DiaryAccessError('not_found', '회고를 찾을 수 없습니다.');
    const result: ReflectionRecord = old
      ? { ...editReflection(old, reflection), revision: old.revision + 1 }
      : { ...clone(reflection), revision: 1 };
    this.bucket.reflections.set(reflection.id, result);
    return clone(result);
  }
  async deleteReflection(entryId: string, reflectionId: string) {
    const old = this.bucket.reflections.get(reflectionId);
    if (!old || old.entryId !== entryId || !this.bucket.entries.has(entryId)) return false;
    this.bucket.reflections.delete(reflectionId); return true;
  }
  async getPreferences() { return clone(this.bucket.preferences); }
  async updatePreferences(edit: PreferencesEdit) {
    this.bucket.preferences = nextPreferences(this.bucket.preferences, edit);
    return clone(this.bucket.preferences);
  }
  async hasSeenArtwork(artworkKey: string) { return this.bucket.seenArtwork.has(artworkKey); }
  async markArtworkSeen(artworkKey: string) {
    assertArtworkKey(artworkKey);
    this.bucket.seenArtwork.add(artworkKey);
  }
  async listArtworkChoices() { return Object.fromEntries(this.bucket.artworkChoices); }
  async chooseArtwork(month: MonthId, artworkKey: string) {
    assertArtworkChoice(month, artworkKey);
    if (!this.bucket.artworkChoices.has(month)) this.bucket.artworkChoices.set(month, artworkKey);
    return this.bucket.artworkChoices.get(month)!;
  }
}
export class MemoryRepositoryTestDatabase {
  private readonly users = new Map<string, UserBucket>();
  private readonly now: () => string;
  constructor(now: () => string = () => new Date().toISOString()) { this.now = now; }
  /** The caller is a trusted test harness, NOT the browser's auth mechanism. */
  forTestUser(userId: string): DiaryRepository {
    assertId(userId);
    if (!this.users.has(userId)) this.users.set(userId, freshBucket());
    return new ScopedMemoryRepository(this.users.get(userId)!, this.now);
  }
}
