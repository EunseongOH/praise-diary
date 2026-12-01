/** TESTS ONLY. Throwaway certificates, created in memory for each run and never written to disk, plus a local
 * HTTPS server that follows the documented Toss exchange contract. It proves nothing about the real Toss API.
 */
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import https from 'node:https';

// Minimal DER encoding: Node can read X.509 certificates but cannot create them.
const der = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  if (body.length < 128) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  const size = Buffer.from(body.length.toString(16).padStart(body.length > 255 ? 4 : 2, '0'), 'hex');
  return Buffer.concat([Buffer.from([tag, 0x80 | size.length]), size, body]);
};
const seq = (...parts) => der(0x30, ...parts);
const oid = hex => der(0x06, Buffer.from(hex, 'hex'));
const ECDSA_SHA256 = seq(oid('2a8648ce3d040302'));
const name = cn => seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from(cn)))));
const time = ms => der(0x17, Buffer.from(new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const extension = (id, ...value) => seq(oid(id), der(0x04, ...value));
const pem = (label, bytes) => `-----BEGIN ${label}-----\n${bytes.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

const DAY = 86_400_000;
/** Without an issuer this is a self-signed CA. Otherwise it works as a localhost server or a client certificate. */
export function mockCertificate({ cn, issuer, from = Date.now() - DAY, to = Date.now() + DAY }) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const extensions = issuer
    ? extension('551d11', seq(der(0x82, Buffer.from('localhost'))))
    : extension('551d13', seq(der(0x01, Buffer.from([0xff]))));
  const body = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, Buffer.concat([Buffer.from([1]), randomBytes(8)])), ECDSA_SHA256,
    name(issuer?.cn ?? cn), seq(time(from), time(to)), name(cn),
    publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, seq(extensions)),
  );
  const signature = sign('sha256', body, issuer?.privateKey ?? privateKey);
  const cert = pem('CERTIFICATE', seq(body, ECDSA_SHA256, der(0x03, Buffer.from([0]), signature)));
  return { cn, cert, privateKey, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/** `reply(request, response, body)` replaces the normal answer. Returning false keeps the normal answer. */
export async function startMockToss({ now = Date.now } = {}) {
  const ca = mockCertificate({ cn: 'mock-ca' });
  const serverIdentity = mockCertificate({ cn: 'localhost', issuer: ca });
  const client = mockCertificate({ cn: 'mock-mini-app', issuer: ca });
  const codes = new Map(), received = [], state = { reply: null };
  const server = https.createServer({
    cert: serverIdentity.cert, key: serverIdentity.key, ca: ca.cert, requestCert: true, rejectUnauthorized: true,
  }, (request, response) => {
    const chunks = [];
    request.on('data', chunk => chunks.push(chunk));
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      received.push({ method: request.method, path: request.url, body, client: request.socket.getPeerCertificate().subject.CN });
      if (state.reply && state.reply(request, response, body) !== false) return;
      const issued = codes.get(body.code);
      const usable = issued && !issued.used && now() - issued.at < 300_000;
      if (usable) issued.used = true;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(usable
        ? { resultType: 'SUCCESS', success: { anonKey: issued.anonKey } }
        : { resultType: 'FAIL', error: { errorCode: '4011', reason: '익명 사용자 인증 코드가 유효하지 않아요.' } }));
    });
  });
  server.on('tlsClientError', () => {}); // expected when a test uses a certificate this server does not trust
  await new Promise(resolve => { server.listen(0, 'localhost', resolve); });
  return {
    ca, client, received,
    url: `https://localhost:${server.address().port}/api-partner/v1/apps-in-toss/users/anon-key/exchange`,
    issueCode(anonKey) {
      const code = 'mock-code-' + randomBytes(8).toString('hex');
      codes.set(code, { anonKey, at: now(), used: false });
      return code;
    },
    reply(handler) { state.reply = handler; },
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }),
  };
}
