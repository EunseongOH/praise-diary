import { useEffect, useState } from 'react';
import { Button, Stack, Textarea } from '../components/ui';
import type { SupportInput, SupportTicket } from '../data/access/contract';
import { makeId } from '../lib/id';

type Props = {
  onSend?: (input: SupportInput) => Promise<{ id: string }>;
  onLoad?: () => Promise<SupportTicket[]>;
  noticeRequired: boolean;
  onNotice: () => void;
};

/** User-facing inquiry inbox. All reads and writes use the signed-in person's verified Firebase token. */
export function SupportScreen({ onSend, onLoad, noticeRequired, onNotice }: Props) {
  const [message, setMessage] = useState('');
  // Keep the request ID across a failed/ambiguous network response: retry must never create a duplicate ticket.
  const [requestId, setRequestId] = useState(makeId);
  const [items, setItems] = useState<SupportTicket[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [receipt, setReceipt] = useState(false);
  useEffect(() => {
    if (!onLoad) { setStatus('ready'); return; }
    let live = true;
    onLoad().then(result => { if (live) { setItems(result); setStatus('ready'); } },
      () => { if (live) setStatus('error'); });
    return () => { live = false; };
  }, [onLoad]);
  const submit = async () => {
    if (!onSend || noticeRequired || sending || message.trim().length < 10) return;
    setSending(true); setSendError(false); setReceipt(false);
    const input: SupportInput = { requestId, kind: 'question', message: message.trim() };
    try {
      await onSend(input);
      setMessage('');
      setRequestId(makeId());
      setReceipt(true);
      if (onLoad) {
        // Sending succeeded. A failing inbox refresh must never claim the submission failed.
        void onLoad().then(result => { setItems(result); setStatus('ready'); },
          () => setStatus('error'));
      }
    } catch { setSendError(true); }
    finally { setSending(false); }
  };
  return <div className="settings-screen support-screen">
    <div className="page-intro"><h1 className="page-title">문의하기</h1>
      <p className="description">다정록을 이용하며 궁금하거나 불편했던 점을 남겨 주세요.</p></div>
    <Stack gap="field-actions">
      <label className="form-label" htmlFor="support-message">문의 내용</label>
      <Textarea id="support-message" variant="outline" aria-label="문의 내용"
        placeholder="어떤 점이 궁금한가요? (10~2,000자)"
        value={message} onChange={e => { setMessage(e.target.value.slice(0, 2000)); setRequestId(makeId()); setReceipt(false); setSendError(false); }}/>
      <p className="small-caption">비밀번호·주민등록번호 등 민감한 정보는 적지 마세요. 문의는 접수 후 90일간 확인할 수 있으며, 이후 정기적으로 삭제돼요.</p>
      {noticeRequired && onSend && <Button variant="secondary" onClick={onNotice}>개인정보 안내 확인하기</Button>}
      <Button className="ui-button--full" disabled={!onSend || noticeRequired || sending || message.trim().length < 10}
        onClick={() => void submit()}>{sending ? '접수 중…' : '문의 보내기'}</Button>
      {!onSend && <p className="settings-feedback" role="note">테스트 화면에서는 문의가 실제로 접수되지 않아요.</p>}
      {sendError && <p className="settings-feedback settings-feedback--error" role="alert">문의를 보내지 못했어요. 내용을 유지했으니 다시 시도해 주세요.</p>}
      {receipt && <p className="settings-feedback" role="status">문의가 접수되었어요. 답변은 이 화면에서 확인할 수 있어요.</p>}
    </Stack>
    <section className="support-history" aria-label="보낸 문의">
      <h2 className="section-title">보낸 문의</h2>
      {status === 'loading' && <p className="description" role="status">문의 내역을 불러오고 있어요.</p>}
      {status === 'error' && <div><p className="description" role="alert">문의 내역을 불러오지 못했어요.</p>
        <Button variant="secondary" onClick={() => { if (!onLoad) return; setStatus('loading'); void onLoad().then(rows => { setItems(rows); setStatus('ready'); }, () => setStatus('error')); }}>다시 시도</Button></div>}
      {status === 'ready' && !items.some(item => item.kind === 'question') && <p className="description">아직 남긴 문의가 없어요.</p>}
      {status === 'ready' && items.filter(item => item.kind === 'question').map(item => <article className="support-ticket" key={item.id}>
        <div className="support-ticket__heading"><time dateTime={new Date(item.createdAt).toISOString()}>{new Date(item.createdAt).toLocaleDateString('ko-KR')}</time>
          <span>{item.status === 'answered' ? '답변 완료' : '접수됨'}</span></div>
        <p>{item.message}</p>
        {item.reply && <div className="support-ticket__reply"><strong>다정록의 답변</strong><p>{item.reply}</p></div>}
      </article>)}
    </section>
  </div>;
}
