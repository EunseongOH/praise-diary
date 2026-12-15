import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('Legal Hosting is generated only from current checked-in policy sources', () => {
  const stale=path.join(root,'dist-legal','not-in-legal-source.txt');
  fs.mkdirSync(path.dirname(stale),{recursive:true});
  fs.writeFileSync(stale,'DO NOT PUBLISH');
  execFileSync(process.execPath, [path.join(root, 'scripts/build-legal-site.mjs')], { cwd: root, stdio:'pipe' });
  assert.equal(fs.existsSync(stale),false,'an old file must never be sent to Firebase Hosting');
  for (const name of ['terms','privacy']) {
    const html = fs.readFileSync(path.join(root, 'dist-legal', name + '.html'), 'utf8');
    assert.match(html, /<html lang="ko">/);
    assert.match(html, /<meta name="viewport"/);
    assert.match(html, /설정 → 문의하기/);
    assert.doesNotMatch(html, /검수용|미확정|\[확인 필요\]|준비 중/);
    assert.match(html, /<h1>.*<\/h1>/);
    assert.match(html, /<nav aria-label="법률 문서">/);
  }
  const privacy = fs.readFileSync(path.join(root, 'dist-legal/privacy.html'), 'utf8');
  assert.match(privacy, /Google Cloud Korea LLC/);
  assert.match(privacy, /Google LLC/);
  assert.match(privacy, /90일/);
  assert.match(privacy, /<table>/);
  assert.match(privacy, /<a href="https:\/\/support\.google\.com\//);
  assert.doesNotMatch(privacy, /href="https:\/\/support\.google\.com\/[^"]*\)"/);
  const terms = fs.readFileSync(path.join(root, 'dist-legal/terms.html'), 'utf8');
  assert.match(terms, /제11조/);
  assert.doesNotMatch(terms, /정식 출시 전/);
  // Policy section 10 promises the previous version in full, with its effective date, in the public document.
  for (const [name, html] of [['privacy', privacy], ['terms', terms]]) {
    assert.match(html, new RegExp('<a href="/' + name + '-2026-12-10">2026년 12월 10일 시행본 전문 보기</a>'));
    const old = fs.readFileSync(path.join(root, 'dist-legal/' + name + '-2026-12-10.html'), 'utf8');
    assert.match(old, /현재 적용되지 않는 이전 버전입니다/);
    assert.match(old, /시행일: <strong>2026년 12월 10일<\/strong>/);
    assert.match(old, new RegExp('<a href="/' + name + '">현재 '));
    assert.doesNotMatch(old, /비바리퍼블리카|칭찬 기록 알림/, 'the archive is the text as it was published');
  }
  assert.match(privacy, /주식회사 비바리퍼블리카/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'docs/legal/privacy-policy-draft.md'), 'utf8'), /이전 버전/);
  const config=JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'),'utf8'));
  assert.equal(config.hosting.public, 'dist-legal');
  assert.equal(config.hosting.target, 'legal', 'default Firebase Hosting is never a permitted deploy target');
  assert.equal(config.hosting.site, undefined);
  assert.equal(config.hosting.cleanUrls, true);
  const allPaths=config.hosting.headers.find(rule=>rule.source==='**');
  assert.ok(allPaths,'clean URLs need wildcard HTTP security/cache headers');
  for (const header of ['Cache-Control','X-Content-Type-Options','Referrer-Policy','Content-Security-Policy','X-Frame-Options'])
    assert.ok(allPaths.headers.some(item=>item.key===header),header+' must apply to /terms and /privacy, not only *.html');
  assert.equal(config.firestore.rules, 'backend/firebase/firestore.rules');
  assert.equal(config.functions[0].source, 'backend');
});


test('in-app policy text is complete and never leaves Toss through an external link', () => {
  const file = fs.readFileSync(path.join(root,'src/screens/LegalDraftScreen.tsx'),'utf8');
  assert.match(file, /<LegalText content=\{kind === 'terms' \? terms : privacy\} onSupport=\{onSupport\}/);
  assert.doesNotMatch(file, /publishedUrl|target="_blank"|웹에서 전문 보기|window\.open/);
  const app = fs.readFileSync(path.join(root,'src/screens/App.tsx'),'utf8');
  assert.match(app, /<LegalLinks onLegal=\{openLegalFromNotice\}/);
  assert.match(app, /const openLegalFromNotice/);
  assert.match(app, /if \(page\.screen === 'legal' && page\.fromNotice\) setNoticeOpen\(true\)/);
  assert.doesNotMatch(app, /link\.url\?\.startsWith\('https:\/\/'\)|href=\{link\.url\}/);
});


test('approved OG image is published unchanged and matches the campaign SDK URL', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-legal-site.mjs')], { cwd: root, stdio:'pipe' });
  const source = fs.readFileSync(path.join(root, 'docs/marketing/share-og/share-2026-12-15.webp'));
  const published = fs.readFileSync(path.join(root, 'dist-legal/og/share-2026-12-15.webp'));
  assert.deepEqual(published, source);
  // Every approved image stays public (old links keep working); nothing else is copied.
  const approved = fs.readdirSync(path.join(root, 'docs/marketing/share-og')).filter(name => /^share-\d{4}-\d{2}-\d{2}\.(?:webp|png)$/.test(name));
  assert.deepEqual(fs.readdirSync(path.join(root, 'dist-legal/og')).sort(), approved.sort());
  assert.equal(source.toString('ascii', 0, 4), 'RIFF');
  assert.equal(source.toString('ascii', 8, 16), 'WEBPVP8X');
  assert.equal(source.readUIntLE(24, 3) + 1, 1200);
  assert.equal(source.readUIntLE(27, 3) + 1, 600);
  const screen = fs.readFileSync(path.join(root, 'src/screens/CampaignShareQA.tsx'), 'utf8');
  assert.ok(screen.includes("const SHARE_OG_IMAGE_URL = 'https://dajeongrok-legal.vercel.app/og/share-2026-12-15.webp';"));
  assert.match(screen, /await getTossShareLink\(deepLink, SHARE_OG_IMAGE_URL\)/);
});
