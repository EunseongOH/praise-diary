/** The static brand screen in index.html: painted before any script, sign-in or data load. React's splash (EntryExperience)
 * draws the same scene and takes over in the same commit, so the brand is the first thing the app shows and appears once. */
const boot = () => document.getElementById('boot-splash');

export const hasBootSplash = () => boot() !== null;

/** How long the brand has already been on screen, so the splash does not count its time again (no added wait). */
export function bootBrandShownMs(): number {
  if (!boot()) return 0;
  const firstPaint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
  return firstPaint === undefined ? 0 : Math.max(0, performance.now() - firstPaint);
}

/** Still loading after a while: the splash says so, under the brand. */
export const markBootSlow = () => boot()?.setAttribute('data-slow', '');

export const dropBootSplash = () => boot()?.remove();
