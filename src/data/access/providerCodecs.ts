import { DiaryAccessError } from './contract.ts';
import type { EntryRecord } from './contract.ts';

/** No Firebase/Supabase SDK in the app's core. These codecs preserve stable IDs
 * and document semantics. Provider-specific network calls belong in adapters.
 */
type JsonRow = Record<string, unknown>;
function stringField(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new DiaryAccessError('invalid', '저장된 기록 필드가 유효하지 않습니다: ' + name);
  return value;
}
function revisionField(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) throw new DiaryAccessError('invalid', '기록 버전이 유효하지 않습니다.');
  return value as number;
}
function optionalText(value: unknown): string | undefined {
  return value === undefined || value === null ? undefined : stringField(value, 'optional');
}
function stableRecord(
  id: string, entryDate: unknown, createdAt: unknown, updatedAt: unknown,
  revision: unknown, body: unknown, title: unknown, referencePrompt: unknown, artworkExcluded: unknown, artworkBody: unknown,
): EntryRecord {
  const frozenBody = optionalText(artworkBody);
  return {
    id, entryDate: stringField(entryDate, 'entryDate'),
    createdAt: stringField(createdAt, 'createdAt'), updatedAt: stringField(updatedAt, 'updatedAt'),
    revision: revisionField(revision), body: stringField(body, 'body'),
    title: optionalText(title), referencePrompt: optionalText(referencePrompt),
    ...(artworkExcluded === true ? { artworkExcluded } : {}), ...(frozenBody !== undefined ? { artworkBody: frozenBody } : {}),
  };
}
function assertOwner(actual: unknown, expected: string) {
  if (actual !== expected) throw new DiaryAccessError('unauthorized', '이 기록에 접근할 수 없습니다.');
}

/** Firestore: users/{verifiedFirebaseUid}/entries/{entry.id}. Never accept
 * an arbitrary user-controlled collection path as an auth boundary.
 */
export function toFirestoreDocument(entry: EntryRecord, verifiedFirebaseUid: string): JsonRow {
  return {
    ownerId: verifiedFirebaseUid,
    entryDate: entry.entryDate,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    revision: entry.revision,
    body: entry.body,
    ...(entry.title !== undefined ? { title: entry.title } : {}),
    ...(entry.referencePrompt !== undefined ? { referencePrompt: entry.referencePrompt } : {}),
    ...(entry.artworkExcluded ? { artworkExcluded: true } : {}),
    ...(entry.artworkBody !== undefined ? { artworkBody: entry.artworkBody } : {}),
  };
}
export function fromFirestoreDocument(id: string, data: JsonRow, verifiedFirebaseUid: string): EntryRecord {
  assertOwner(data.ownerId, verifiedFirebaseUid);
  return stableRecord(id, data.entryDate, data.createdAt, data.updatedAt, data.revision,
    data.body, data.title, data.referencePrompt, data.artworkExcluded, data.artworkBody);
}

/** PostgreSQL: diar_entries.id is stable, owner_id is checked AGAIN by RLS
 * (provider codec equality is defense in depth, not a substitute for RLS).
 */
export function toPostgresRow(entry: EntryRecord, verifiedAppUserId: string): JsonRow {
  return {
    id: entry.id, owner_id: verifiedAppUserId, entry_date: entry.entryDate,
    created_at: entry.createdAt, updated_at: entry.updatedAt, revision: entry.revision,
    body: entry.body, title: entry.title ?? null, reference_prompt: entry.referencePrompt ?? null,
    artwork_excluded: entry.artworkExcluded ?? false, artwork_body: entry.artworkBody ?? null,
  };
}
export function fromPostgresRow(row: JsonRow, verifiedAppUserId: string): EntryRecord {
  assertOwner(row.owner_id, verifiedAppUserId);
  return stableRecord(stringField(row.id, 'id'), row.entry_date, row.created_at, row.updated_at,
    row.revision, row.body, row.title, row.reference_prompt, row.artwork_excluded, row.artwork_body);
}
