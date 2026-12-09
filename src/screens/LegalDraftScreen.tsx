import type { ReactNode } from 'react';
import terms from '../../docs/legal/terms-draft.md?raw';
import privacy from '../../docs/legal/privacy-policy-draft.md?raw';

const supportLabels = new Set(['설정 → 문의하기', '다정록 앱 내 설정 → 문의하기', '다정록 설정의 문의하기']);
function inline(text: string, onSupport: () => void): ReactNode[] {
  return text.split(/(\\*\\*[^*]+\\*\\*|다정록 앱 내 설정 → 문의하기|다정록 설정의 문의하기|설정 → 문의하기)/g)
    .map((span, i) => {
      const emphasized = span.startsWith('**') && span.endsWith('**');
      const content = emphasized ? span.slice(2, -2) : span;
      if (supportLabels.has(content)) return <button type="button" key={i}
        className="legal-document__support-link" onClick={onSupport} aria-label="문의하기로 이동">{content}</button>;
      return emphasized ? <strong key={i}>{content}</strong> : span;
    });
}
function LegalText({ content, onSupport }: { content: string; onSupport: () => void }) {
  const blocks = content.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  return <article className="legal-document">
    {blocks.map((block, i) => {
      if (block.startsWith('>')) return null; // Internal review metadata is not user-facing.
      if (block.startsWith('# ')) return null; // Document title is the page heading above.
      if (block.startsWith('## ')) return <h2 key={i}>{block.slice(3)}</h2>;
      if (block.startsWith('|')) {
        const rows = block.split('\n').map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
          .filter(row => row.length && !row.every(cell => /^:?-{2,}:?$/.test(cell)));
        return <div className="legal-document__table" key={i}><table>
          <thead><tr>{rows[0]?.map((cell, j) => <th key={j}>{inline(cell, onSupport)}</th>)}</tr></thead>
          <tbody>{rows.slice(1).map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{inline(cell, onSupport)}</td>)}</tr>)}</tbody>
        </table></div>;
      }
      if (/^\d+\. /m.test(block)) return <ol key={i}>{block.split('\n').filter(Boolean).map((line, j) =>
        <li key={j}>{inline(line.replace(/^\d+\.\s*/, ''), onSupport)}</li>)}</ol>;
      if (block.startsWith('- ')) return <ul key={i}>{block.split('\n').map((line, j) =>
        <li key={j}>{inline(line.replace(/^-\s*/, ''), onSupport)}</li>)}</ul>;
      return <p key={i}>{inline(block.replace(/  \n/g, '\n'), onSupport)}</p>;
    })}
  </article>;
}
/** Reviewable text from the existing legal drafts, not a publication or consent screen. */
export function LegalDraftScreen({ kind, publishedUrl, onSupport }: { kind: 'terms' | 'privacy'; publishedUrl?: string; onSupport: () => void }) {
  if (publishedUrl?.startsWith('https://')) return <div className="legal-document">
    <h1>{kind === 'terms' ? '이용약관' : '개인정보 처리방침'}</h1>
    <p>공개된 문서에서 전체 내용을 확인할 수 있어요.</p>
    <a href={publishedUrl} target="_blank" rel="noopener noreferrer" className="text-link">문서 전문 보기</a>
    <button type="button" className="legal-document__support-link" onClick={onSupport}>문의하기로 이동</button>
  </div>;
  return <div className="legal-review">
    <h1 className="page-title">{kind === 'terms' ? '이용약관' : '개인정보 처리방침'}</h1>
    <p className="settings-feedback" role="note">정식 공개 전 검수용 문안이에요. 수탁자·국외 이전 등 일부 정보는 아직 확정되지 않았어요.</p>
    <LegalText content={kind === 'terms' ? terms : privacy} onSupport={onSupport}/>
  </div>;
}
