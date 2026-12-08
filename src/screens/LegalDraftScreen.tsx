import type { ReactNode } from 'react';
import terms from '../../docs/legal/terms-draft.md?raw';
import privacy from '../../docs/legal/privacy-policy-draft.md?raw';

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((span, i) =>
    span.startsWith('**') && span.endsWith('**') ? <strong key={i}>{span.slice(2, -2)}</strong> : span);
}
function LegalText({ content }: { content: string }) {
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
          <thead><tr>{rows[0]?.map((cell, j) => <th key={j}>{inline(cell)}</th>)}</tr></thead>
          <tbody>{rows.slice(1).map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{inline(cell)}</td>)}</tr>)}</tbody>
        </table></div>;
      }
      if (/^\d+\. /m.test(block)) return <ol key={i}>{block.split('\n').filter(Boolean).map((line, j) =>
        <li key={j}>{inline(line.replace(/^\d+\.\s*/, ''))}</li>)}</ol>;
      if (block.startsWith('- ')) return <ul key={i}>{block.split('\n').map((line, j) =>
        <li key={j}>{inline(line.replace(/^-\s*/, ''))}</li>)}</ul>;
      return <p key={i}>{inline(block.replace(/  \n/g, '\n'))}</p>;
    })}
  </article>;
}
/** Reviewable text from the existing legal drafts, not a publication or consent screen. */
export function LegalDraftScreen({ kind, publishedUrl }: { kind: 'terms' | 'privacy'; publishedUrl?: string }) {
  if (publishedUrl?.startsWith('https://')) return <div className="legal-document">
    <h1>{kind === 'terms' ? '이용약관' : '개인정보 처리방침'}</h1>
    <p>공개된 문서에서 전체 내용을 확인할 수 있어요.</p>
    <a href={publishedUrl} target="_blank" rel="noopener noreferrer" className="text-link">문서 전문 보기</a>
  </div>;
  return <div className="legal-review">
    <h1 className="page-title">{kind === 'terms' ? '이용약관' : '개인정보 처리방침'}</h1>
    <p className="settings-feedback" role="note">정식 공개 전 검수용 문안이에요. 수탁자·국외 이전 등 일부 정보는 아직 확정되지 않았어요.</p>
    <LegalText content={kind === 'terms' ? terms : privacy}/>
  </div>;
}
