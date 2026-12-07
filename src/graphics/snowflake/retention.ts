/** A previous artwork can be held during a new save ONLY if every glyph source remains valid.
 * Deletion, editing, replacement, or changing dates must never display the old private text. */
export type DiarySource = { id: string; entryDate: string; createdAt: string; body: string };

export function retainsUnchangedEntries<T extends DiarySource>(previous: readonly T[], current: readonly T[]): boolean {
  if (!previous.length || previous.length > current.length) return false;
  const byId = new Map(current.map(e => [e.id, e]));
  return previous.every(old => {
    const next = byId.get(old.id);
    return !!next && next.entryDate === old.entryDate && next.createdAt === old.createdAt && next.body === old.body;
  });
}
