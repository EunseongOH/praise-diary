/** Device-only first-run preview. No identity can be inferred from these markers.
 * Replace with user-scoped, server-verified onboarding state before production activation.
 */
import type { EntryScenario } from '../screens/EntryExperience';

export type VisitStore = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void };
const PREFIX = 'dajeongrok:sandbox-visit:v1:';
const FIRST = PREFIX + 'first';
const HOME = PREFIX + 'home-hint';
const monthKey = (month: string) => PREFIX + 'month:' + month;

export function readDeviceVisitScenario(store: VisitStore, month: string, hasEntries: boolean): EntryScenario {
  try {
    if (store.getItem(FIRST) !== '1') return 'first';
    if (store.getItem(monthKey(month)) !== '1') return 'new-month';
    return hasEntries ? 'return' : 'empty-return';
  } catch {
    return hasEntries ? 'return' : 'first';
  }
}

/** The real build: the same choice from what this verified account has seen (server), never from this device. */
export function accountVisitScenario(seen: { first: boolean; month: boolean }, hasEntries: boolean): EntryScenario {
  if (!seen.first) return 'first';
  if (!seen.month) return 'new-month';
  return hasEntries ? 'return' : 'empty-return';
}

export function markDeviceEntrySeen(store: VisitStore, month: string, introduced: boolean): void {
  try {
    store.setItem(FIRST, '1');
    // Unsupported future artworks must remain eligible for a real introduction later.
    if (introduced) store.setItem(monthKey(month), '1');
  } catch { /* unavailable storage never blocks the user from entering */ }
}

export function hasSeenHomeHint(store: VisitStore): boolean {
  try { return store.getItem(HOME) === '1'; } catch { return false; }
}

export function markHomeHintSeen(store: VisitStore): void {
  try { store.setItem(HOME, '1'); } catch { /* the UI is usable regardless */ }
}
