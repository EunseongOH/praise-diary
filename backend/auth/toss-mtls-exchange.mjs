/** Server only. Exchanges a one-time Toss code for the verified anonKey over mTLS. Never import this from src/.
 *
 * Official contract (checked 2026-12-01, https://developers-apps-in-toss.toss.im/api/user-key):
 *   POST {"code"} -> HTTP 200 {"resultType":"SUCCESS","success":{"anonKey"}}
 *   Business errors are ALSO HTTP 200: {"resultType":"FAIL","error":{"errorCode":"4011" | "4095", ...}}
 *   A code lives for 300 seconds and works once. Only mock servers have been tested, not the real Toss API.
 *
 * Errors carry a fixed code only. TLS and parser messages can quote key, certificate or response text, so they
 * are never attached, returned or logged.
 */
import { X509Certificate, createPrivateKey } from 'node:crypto';
import https from 'node:https';

export const TOSS_EXCHANGE_URL = 'https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/users/anon-key/exchange';
const MAX_RESPONSE_BYTES = 64 * 1024;

/** config_*: fix the server secrets. code_invalid: get a NEW code from the SDK. Others: temporary failures. */
export class TossExchangeError extends Error {
  constructor(code, retryAfterSeconds) {
    super(code);
    this.name = 'TossExchangeError';
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Rejects unusable secrets at startup, before any user's code is sent. */
function readCertificate(cert, key) {
  if (typeof cert !== 'string' || !cert.trim() || typeof key !== 'string' || !key.trim()) {
    throw new TossExchangeError('config_missing');
  }
  let certificate, matches;
  try {
    certificate = new X509Certificate(cert);
    matches = certificate.checkPrivateKey(createPrivateKey(key));
  } catch { throw new TossExchangeError('config_invalid'); }
  if (!matches) throw new TossExchangeError('config_mismatch');
  return { from: Date.parse(certificate.validFrom), to: Date.parse(certificate.validTo) };
}

/** cert and key are PEM text. url, ca and now exist for local mock servers; production passes only cert and key. */
export function createTossMtlsExchange({ cert, key, url = TOSS_EXCHANGE_URL, ca, timeoutMs = 5_000, now = Date.now }) {
  const valid = readCertificate(cert, key);
  const assertCurrent = () => {
    if (!(now() >= valid.from && now() < valid.to)) throw new TossExchangeError('config_expired');
  };
  assertCurrent();
  if (new URL(url).protocol !== 'https:') throw new TossExchangeError('config_invalid');
  // A new connection each time: a reused one may already be closed, and a one-time code cannot be safely retried.
  const agent = new https.Agent({ cert, key, ca, keepAlive: false, minVersion: 'TLSv1.2', rejectUnauthorized: true });

  // No retry here: after a timeout the code may already be used. The app must ask the SDK for a new one.
  const post = code => new Promise((resolve, reject) => {
    const fail = () => reject(new TossExchangeError('unavailable'));
    const body = JSON.stringify({ code });
    const request = https.request(url, { agent, method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) { fail(); request.destroy(); } else chunks.push(chunk);
      });
      response.on('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', fail);
    });
    request.on('error', fail); // also the timeout; redirects are never followed
    request.end(body);
  });

  return async function exchangeCodeWithToss(code) {
    assertCurrent(); // a long-running server can outlive its certificate
    const { status, text } = await post(code);
    let data;
    try { data = JSON.parse(text); } catch { throw new TossExchangeError('unavailable'); }
    if (status === 200 && data?.resultType === 'SUCCESS') {
      const anonKey = data.success?.anonKey;
      if (typeof anonKey === 'string' && anonKey.trim() && anonKey.length <= 1024) return { subject: anonKey };
    } else if (status === 200 && data?.resultType === 'FAIL') {
      if (data.error?.errorCode === '4011') throw new TossExchangeError('code_invalid');
      if (data.error?.errorCode === '4095') {
        const seconds = data.error.data?.retryAfterSeconds;
        throw new TossExchangeError('rate_limited', Number.isSafeInteger(seconds) && seconds > 0 ? Math.min(seconds, 3600) : undefined);
      }
    }
    throw new TossExchangeError('unavailable');
  };
}
