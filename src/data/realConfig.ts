/** Public web configuration of the real build. Fails closed on anything missing or unsafe: no demo, no emulator. */
type Env = Record<string, string | boolean | undefined>;
const https = (value: unknown) => typeof value === 'string' && /^https:\/\/[^\s/]+(\/\S*)?$/.test(value) ? value : undefined;
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;

export function readRealConfig(env: Env) {
  const config = {
    apiKey: text(env.VITE_FIREBASE_API_KEY), projectId: text(env.VITE_FIREBASE_PROJECT_ID), appId: text(env.VITE_FIREBASE_APP_ID),
    authExchangeUrl: https(env.VITE_AUTH_EXCHANGE_URL), apiBaseUrl: https(env.VITE_DIARY_API_URL),
  };
  if (Object.values(config).some(value => !value) || config.projectId!.startsWith('demo-')) throw Error('backend_config');
  return config as { [K in keyof typeof config]: string };
}
