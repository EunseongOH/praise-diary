/** Public web configuration of the real build. Fails closed on anything missing or unsafe: no demo, no emulator.
 * Three builds exist: the demo (no VITE_BACKEND, sessionStorage only), the emulator tests (VITE_DRAFT_SYNC_EMULATOR, a
 * "demo-" project) and this one. This one reaches only dajeongrok-a5f49, and only as the private live test
 * (VITE_LIVE_TEST=1, fake diaries only) until the published terms and privacy policy have HTTPS addresses. */
const PROJECT = 'dajeongrok-a5f49';
type Env = Record<string, string | boolean | undefined>;
const https = (value: unknown) => typeof value === 'string' && /^https:\/\/[^\s/]+(\/\S*)?$/.test(value) ? value : undefined;
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

export function readRealConfig(env: Env) {
  const config = {
    apiKey: text(env.VITE_FIREBASE_API_KEY), projectId: text(env.VITE_FIREBASE_PROJECT_ID), appId: text(env.VITE_FIREBASE_APP_ID),
    authExchangeUrl: https(env.VITE_AUTH_EXCHANGE_URL), apiBaseUrl: https(env.VITE_DIARY_API_URL),
  };
  if (Object.values(config).some(value => !value) || config.projectId !== PROJECT) throw Error('backend_config');
  const liveTest = env.VITE_LIVE_TEST === '1';
  if (!liveTest && !(https(env.VITE_TERMS_URL) && https(env.VITE_PRIVACY_URL))) throw Error('backend_config');
  if (env.VITE_DRAFT_SYNC_EMULATOR === '1') throw Error('backend_config');
  return { ...config as { [K in keyof typeof config]: string }, liveTest };
}
