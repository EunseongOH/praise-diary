import { DiaryAccessError } from './contract.ts';
import type { EntryDraft, EntryRecord, PageRequest, PreferencesEdit, UserPreferences } from './contract.ts';
import type { DiaryReflection } from '../types.ts';

/** Rules shared by every DiaryRepository implementation. Client-side checks only:
 * they never replace Security Rules / RLS.
 */
export const DEFAULT_PREFERENCES: Readonly<UserPreferences> = Object.freeze({
  boundaryHour: 0, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 1,
});
export function compareEntries(a: EntryRecord, b: EntryRecord) {
  return b.entryDate.localeCompare(a.entryDate) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}
export function assertDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T12:00:00Z')) ||
    new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) !== date) {
    throw new DiaryAccessError('invalid', '유효하지 않은 기록 날짜입니다.');
  }
}
export function assertText(text: string) {
  if (typeof text !== 'string' || !text.trim() || text.length > 12000) {
    throw new DiaryAccessError('invalid', '일기는 1자 이상 12,000자 이하로 작성해 주세요.');
  }
}
/** Also a single safe Firestore document ID: no path separators, dots or reserved __names__. */
export function assertId(id: string) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || /^__.*__$/.test(id)) {
    throw new DiaryAccessError('invalid', '기록 ID가 올바르지 않습니다.');
  }
}
export function assertYear(year: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new DiaryAccessError('invalid', '연도가 유효하지 않습니다.');
}
export function assertArtworkKey(key: string) {
  if (!/^20\d\d-\d\d\/[\w-]+$/.test(key)) throw new DiaryAccessError('invalid', '작품 버전이 유효하지 않습니다.');
}

export function assertArtworkChoice(month: string, key: string) {
  assertArtworkKey(key);
  if (key.slice(0, 7) !== month) throw new DiaryAccessError('invalid', '그달의 작품이 아닙니다.');
}

type CursorKey = [entryDate: string, createdAt: string, id: string];
export function parsePage({ limit, cursor = null }: PageRequest): { limit: number; after: CursorKey | null } {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new DiaryAccessError('invalid', '조회 범위가 유효하지 않습니다.');
  if (cursor === null) return { limit, after: null };
  try {
    const key = JSON.parse(decodeURIComponent(cursor)) as CursorKey;
    if (!Array.isArray(key) || key.length !== 3 || key.some(v => typeof v !== 'string')) throw Error();
    return { limit, after: key };
  } catch { throw new DiaryAccessError('invalid', '커서가 올바르지 않습니다.'); }
}
export const cursorAfter = (e: EntryRecord) => encodeURIComponent(JSON.stringify([e.entryDate, e.createdAt, e.id]));

/** A retry after a lost response sends the identical draft: that is the same save, not a conflict. */
export function isSameCreate(saved: EntryRecord, draft: EntryDraft) {
  return saved.revision === 1 && saved.id === draft.id && saved.entryDate === draft.entryDate &&
    saved.createdAt === draft.createdAt && saved.body === draft.body &&
    saved.title === draft.title && saved.referencePrompt === draft.referencePrompt;
}
/** Only the text and its edit time change. The original date and creation time are kept. */
export function editReflection<T extends DiaryReflection>(old: T, edit: DiaryReflection): T {
  return { ...old, body: edit.body, updatedAt: edit.updatedAt };
}
export function nextPreferences(old: UserPreferences, { expectedRevision, patch }: PreferencesEdit): UserPreferences {
  if (old.revision !== expectedRevision) throw new DiaryAccessError('conflict', '설정이 다른 기기에서 변경되었습니다.');
  const next = { ...old, ...structuredClone(patch), revision: old.revision + 1 };
  const relocked = old.rediscoverUnlockedAt !== null && next.rediscoverUnlockedAt !== old.rediscoverUnlockedAt;
  if (!Number.isInteger(next.boundaryHour) || next.boundaryHour < 0 || next.boundaryHour > 4 ||
    !Number.isSafeInteger(next.postGoalCopyCounter) || next.postGoalCopyCounter < 0 ||
    typeof next.reducedMotion !== 'boolean' ||
    (next.rediscoverUnlockedAt !== null && typeof next.rediscoverUnlockedAt !== 'string') || relocked) {
    throw new DiaryAccessError('invalid', '설정 값이 유효하지 않습니다.');
  }
  return next;
}
