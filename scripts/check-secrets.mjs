#!/usr/bin/env node
/** Fails if a secret, or a file that usually holds one, could reach the public repository or the app bundle.
 * Prints only file names, line numbers and rule names, never the matching text. Extra folders can be passed as arguments.
 * A safety net, not proof: it cannot recognise every secret or read Git history. It cannot read .ait files either:
 * `npm run bundle:ait:review` unpacks the bundle into dist-ait-unpacked/, which is scanned like the app.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET_FILE = /\.(?:pem|key|crt|cer|der|p8|p12|pfx|jks|keystore)$|(?:^|[\\/])\.env(?!\.example$)(?:\.[^\\/]*)?$|firebase-adminsdk|service-?account[^\\/]*\.json$|mTLS_인증서/i;
/** Names only a server may use. In the app bundle, even the name means server code was imported. */
const SERVER_ONLY = /TOSS_MTLS_|AUTH_UID_PEPPER|apps-in-toss-api\.toss\.im|firebase-admin/;
const RULES = [
  // The header must be followed by real content, so code that only mentions PEM headers is fine.
  ['pem-block', /-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|CERTIFICATE)-----(?:\s|\\+[rn])*[A-Za-z0-9+/=]{24}/],
  ['service-account-key', /"private_key(?:_id)?"\s*:\s*"[^"]{20}/],
  ['google-oauth-secret', /GOCSPX-[A-Za-z0-9_-]{20}|\bya29\.[A-Za-z0-9_-]{20}/],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30})/],
  ['secret-in-frontend-env', /\bVITE_\w*(?:MTLS|CERT|PRIVATE|SECRET|PEPPER|PASSWORD|SERVICE_ACCOUNT)/],
  ['server-secret-value', /\b(?:TOSS_MTLS_CERT|TOSS_MTLS_PRIVATE_KEY|AUTH_UID_PEPPER)\s*=\s*["']?[A-Za-z0-9+/-]{16}/],
  ['local-secret-path', /[A-Z]:[\\/]+Users[\\/]+[^\\/\s]+[\\/]+[^\s"'`]*secret/i],
];

/** The Apps in Toss security review rejects any `eval` or `Function` constructor call in the bundle, even inside a library
 * (re2js under Firestore was one). Method names that merely end in "Function(" are fine. */
const DYNAMIC_CODE = /(?<![\w$])eval\s*\(|\(\s*0\s*,\s*eval\s*\)|\bnew\s+Function\s*\(|(?<![\w$.])Function\s*\(/;

/** The local emulator sign-in accepts any user name, so it must never be in the normal app build. */
const EMULATOR_ONLY = /demo-dajeongrok-local|emulatorUser/;

/** @returns {string[]} "file:line rule" */
export function findSecrets(file, text) {
  const bundled = /^(?:src|dist[^/]*)\//.test(file);
  const rules = [...RULES, ...(bundled ? [['server-only-name-in-app', SERVER_ONLY]] : []),
    ...(/^dist(?:-ait-unpacked)?\//.test(file) ? [['emulator-code-in-app', EMULATOR_ONLY], ['eval-in-app', DYNAMIC_CODE]] : [])];
  return rules.flatMap(([rule, pattern]) => {
    const match = pattern.exec(text);
    return match ? [`${file}:${text.slice(0, match.index).split('\n').length} ${rule}`] : [];
  });
}
export const isSecretFile = file => SECRET_FILE.test(file);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const full = path.join(dir, item.name);
    return item.isDirectory() ? walk(full) : [full];
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Everything Git tracks or could add, plus the built app.
  const listed = execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  const built = fs.readdirSync(root).filter(name => name.startsWith('dist')).concat(process.argv.slice(2))
    .map(name => path.resolve(root, name)).filter(dir => fs.existsSync(dir)).flatMap(walk)
    .map(file => path.relative(root, file).split(path.sep).join('/'));
  const problems = [], files = [...new Set([...listed, ...built])];
  for (const file of files) {
    if (isSecretFile(file)) problems.push(`${file} secret-file-name`);
    const full = path.join(root, file);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue; // deleted, or a linked folder
    problems.push(...findSecrets(file, fs.readFileSync(full, 'utf8')));
  }
  if (problems.length) {
    console.error(`FAIL - possible secrets in ${problems.length} place(s). Matching text is hidden on purpose.\n${problems.join('\n')}`);
    process.exitCode = 1;
  } else console.log(`PASS - no known secret patterns in ${files.length} files (${built.length} built files).`);
}
