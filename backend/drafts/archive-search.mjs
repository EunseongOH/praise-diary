/** What an archive search finds. Shared by the server (draft-api.mjs, POST /archive/search) and the device-only demo
 * (src/data/archive.mjs), so both give the same answer. Literal text only: no regular expressions, initials, synonyms or
 * ranking. Nothing here changes what is stored. */

/** Longest query, in Unicode code points, after normalizing. */
export const MAX_QUERY = 200;
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
/** NFC, every run of whitespace as one space, trimmed. */
export const normalizeText = value => String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
export const searchKey = value => normalizeText(value).toLowerCase();
/** The archive's order, as the server reads it: entryDate, createdAt, then id, all descending. */
export const newestFirst = (a, b) => cmp(b.entryDate, a.entryDate) || cmp(b.createdAt, a.createdAt) || cmp(b.id, a.id);

/** `query` is a searchKey. undefined: not a result. null: a result with nothing to point at (no query). A diary is one
 * result however many places match: its title, else its text, else the newest of its reflections that does. */
export function matchEntry(entry, notes, query) {
  if (!query) return null;
  if (searchKey(entry.title).includes(query)) return { field: 'title' };
  if (searchKey(entry.body).includes(query)) return { field: 'body' };
  const hit = notes.filter(note => searchKey(note.body).includes(query))
    .sort((a, b) => cmp(b.createdAt, a.createdAt) || cmp(b.id, a.id))[0];
  return hit ? { field: 'reflection', snippet: snippetOf(hit.body, query) } : undefined;
}

/** A few words around the first match, never half of an emoji or of a combined letter (whole code points of NFC text). */
export function snippetOf(text, query, max = 60) {
  const chars = Array.from(normalizeText(text)), lower = chars.map(char => char.toLowerCase()), size = Array.from(query).length;
  const at = Math.max(0, lower.findIndex((_, i) => lower.slice(i, i + size).join('') === query));
  const start = Math.max(0, Math.min(at - 20, chars.length - max)), end = Math.min(chars.length, start + max);
  return (start > 0 ? '…' : '') + chars.slice(start, end).join('') + (end < chars.length ? '…' : '');
}
