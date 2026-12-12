/** Only explicitly supported app launch routes. Never accept a user ID or diary text from a deep link.
 * The Toss container passes the original URL in Environment.initialURL: intoss:// for the public version,
 * intoss-private:// (with _deploymentId) for a private test bundle.
 */
export function parseLaunchIntent(value, webPath = '') {
  if (typeof value === 'string' && value.length <= 2048) {
    try {
      const url = new URL(value);
      if ((url.protocol === 'intoss:' || url.protocol === 'intoss-private:') && url.hostname === 'dajeongrok')
        return url.pathname === '/write' ? { screen: 'write' } : null;
    } catch { /* ignore malformed or unsupported links */ }
  }
  // Browser-only local preview: the app bundle has exactly one supported extra route.
  return webPath === '/write' ? { screen: 'write' } : null;
}
