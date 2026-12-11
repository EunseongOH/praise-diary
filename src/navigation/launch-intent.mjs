/** Only explicitly supported app launch routes. Never accept a user ID or diary text from a deep link.
 * The Toss container passes the original intoss:// URL in Environment.initialURL.
 */
export function parseLaunchIntent(value, webPath = '') {
  if (typeof value === 'string' && value.length <= 2048) {
    try {
      const url = new URL(value);
      if (url.protocol === 'intoss:' && url.hostname === 'dajeongrok')
        return url.pathname === '/write' ? { screen: 'write' } : null;
    } catch { /* ignore malformed or unsupported links */ }
  }
  // Browser-only local preview: the app bundle has exactly one supported extra route.
  return webPath === '/write' ? { screen: 'write' } : null;
}
