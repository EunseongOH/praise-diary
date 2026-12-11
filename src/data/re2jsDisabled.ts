/**
 * Build-time replacement for `re2js` (see vite.config.ts). Firestore imports it only to evaluate Pipeline `like`/regex
 * expressions on the device; Dajeongrok never runs Pipeline queries. re2js has a method named `eval`, and the Apps in Toss
 * security scan rejects any `eval` call in the bundle, so the real library must not ship.
 */
export const RE2JS = {
  compile(): never {
    throw new Error('Firestore Pipeline regex is not available in this app');
  },
};
