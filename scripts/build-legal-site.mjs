#!/usr/bin/env node
/** Generate public, static, accessible legal pages from the same Markdown displayed in-app.
 * This script never connects to Firebase, reads secrets, or makes network calls.
 * A local build does not constitute publication or legal approval.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-legal');
const sources = [
  { slug: 'terms', title: '이용약관', file: 'docs/legal/terms-draft.md' },
  { slug: 'privacy', title: '개인정보 처리방침', file: 'docs/legal/privacy-policy-draft.md' },
];
/** Superseded versions stay public in full (policy section 10), each with its own effective date. Newest first. */
const archived = [{ version: '2026-12-10', label: '2026년 12월 10일 시행본' }];
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
function inline(line) {
  return esc(line).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/https:\/\/[^\s<]+/g, raw => {
      // Parentheses and sentence punctuation in the surrounding prose aren't part of the URL.
      const suffix = raw.match(/[),.;!?]+$/)?.[0] ?? '';
      const url = suffix ? raw.slice(0, -suffix.length) : raw;
      return '<a href="' + url + '" rel="noopener noreferrer">' + url + '</a>' + suffix;
    });
}
function markdown(text) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
  return blocks.map(block => {
    if (/^# /m.test(block)) return ''; // page title is the single h1 rendered by the shell.
    if (block.startsWith('>')) throw Error('Review metadata must never be published');
    if (block.startsWith('## ')) return '<h2>' + inline(block.slice(3)) + '</h2>';
    if (block.startsWith('|')) {
      const rows = block.split('\n').map(line => line.split('|').slice(1, -1).map(x => x.trim()))
        .filter(row => row.length && !row.every(cell => /^:?-{2,}:?$/.test(cell)));
      if (!rows.length || rows.some(row => row.length !== rows[0].length)) throw Error('Malformed policy table');
      const tr = (cells, tag) => '<tr>' + cells.map(cell => '<' + tag + '>' + inline(cell) + '</' + tag + '>').join('') + '</tr>';
      return '<div class="table-scroll"><table><thead>' + tr(rows[0], 'th') + '</thead><tbody>' +
        rows.slice(1).map(row => tr(row, 'td')).join('') + '</tbody></table></div>';
    }
    if (/^\d+\. /m.test(block)) return '<ol>' + block.split('\n').filter(Boolean)
      .map(line => '<li>' + inline(line.replace(/^\d+\.\s*/, '')) + '</li>').join('') + '</ol>';
    if (block.startsWith('- ')) return '<ul>' + block.split('\n').filter(Boolean)
      .map(line => '<li>' + inline(line.replace(/^-\s*/, '')) + '</li>').join('') + '</ul>';
    return '<p>' + block.split(/ {2}\n|\n/).map(line => inline(line.trim())).join('<br>') + '</p>';
  }).join('\n');
}
const style = `
:root{color-scheme:light;--ink:#272532;--muted:#615e6a;--line:#dedce2;--bg:#faf9f7;--accent:#55456f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:400 16px/1.85 -apple-system,BlinkMacSystemFont,"Pretendard","Noto Sans KR",sans-serif;overflow-wrap:anywhere}
header,footer,main{max-width:790px;margin-inline:auto;padding-inline:clamp(18px,4vw,40px)}
header{padding-top:30px;padding-bottom:16px;border-bottom:1px solid var(--line)}
header>a{font-family:"Gowun Batang",serif;font-size:22px;color:var(--ink);text-decoration:none}
nav{display:flex;gap:24px;flex-wrap:wrap;margin-top:12px}
nav a{font-size:14px;color:var(--muted);text-decoration:none}
nav a[aria-current="page"]{color:var(--accent);font-weight:700;text-decoration:underline;text-underline-offset:5px}
main{padding-top:38px;padding-bottom:66px}h1{font-size:clamp(24px,4vw,32px);line-height:1.45;margin:0 0 32px;font-weight:650}
h2{font-size:19px;line-height:1.45;margin:36px 0 16px;font-weight:650}p{margin:0 0 16px}ul,ol{margin:0 0 16px;padding-left:24px}li+li{margin-top:8px}
a{color:var(--accent);text-underline-offset:3px}.table-scroll{overflow-x:auto;margin:14px 0 24px}
table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.65}th,td{padding:12px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;min-width:115px}th{font-weight:650;background:#f1f0f1}
footer{padding-top:18px;padding-bottom:34px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}
a:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
@media(max-width:390px){table{font-size:13px}th,td{min-width:96px;padding:10px 8px}}
`;
function page(title, body, active) {
  return '<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="index,follow"><title>' + esc(title) + ' | 다정록</title>' +
    '<style>' + style + '</style></head><body><header><a href="/">다정록</a>' +
    '<nav aria-label="법률 문서"><a href="/terms"' + (active === 'terms' ? ' aria-current="page"' : '') + '>이용약관</a>' +
    '<a href="/privacy"' + (active === 'privacy' ? ' aria-current="page"' : '') + '>개인정보 처리방침</a></nav></header>' +
    '<main id="main-content"><h1>' + esc(title) + '</h1>' + body + '</main>' +
    '<footer>다정록 · 운영자 오은성<br>문의: 토스 앱 → 다정록 → 설정 → 문의하기</footer></body></html>\n';
}
// A legal-only deploy must never publish stale files left from an older build.
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
function read(file) {
  const content = fs.readFileSync(path.join(root, file), 'utf8');
  if (!content.startsWith('# 다정록 ')) throw Error('Unexpected legal source: ' + file);
  if (/검수용 문안|\[확인 필요\]|정식 공개 전|미확정|준비 중/.test(content))
    throw Error('Unresolved legal placeholder in ' + file);
  return markdown(content);
}
for (const { slug, title, file } of sources) {
  const older = '<h2>이전 버전</h2><ul>' + archived.map(({ version, label }) =>
    '<li><a href="/' + slug + '-' + version + '">' + label + ' 전문 보기</a></li>').join('') + '</ul>';
  fs.writeFileSync(path.join(out, slug + '.html'), page(title, read(file) + '\n' + older, slug), 'utf8');
  for (const { version, label } of archived) {
    const notice = '<p><strong>' + label + '</strong>으로, 현재 적용되지 않는 이전 버전입니다. <a href="/' + slug + '">현재 ' + title + ' 보기</a></p>\n';
    fs.writeFileSync(path.join(out, slug + '-' + version + '.html'),
      page(title + ' (' + label + ')', notice + read('docs/legal/archive/' + version + '/' + slug + '.md'), slug), 'utf8');
  }
}
const home = '<p>다정록의 이용약관과 개인정보 처리방침을 확인할 수 있습니다.</p>' +
  '<p><a href="/terms">이용약관 전문 보기</a></p><p><a href="/privacy">개인정보 처리방침 전문 보기</a></p>';
fs.writeFileSync(path.join(out, 'index.html'), page('서비스 안내', home), 'utf8');
// Approved share images only (share-YYYY-MM-DD.webp|png); never copy arbitrary files from the repository.
// Older images stay published because links issued earlier keep pointing at them.
const ogSource = path.join(root, 'docs/marketing/share-og');
fs.mkdirSync(path.join(out, 'og'), { recursive: true });
for (const name of fs.readdirSync(ogSource).filter(name => /^share-\d{4}-\d{2}-\d{2}\.(?:webp|png)$/.test(name)))
  fs.copyFileSync(path.join(ogSource, name), path.join(out, 'og', name));
console.log('Built ' + (1 + sources.length * (1 + archived.length)) + ' legal HTML pages and approved share image in dist-legal (not published).');
