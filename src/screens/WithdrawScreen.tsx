import { useState } from 'react';
import { WITHDRAW_REASONS, type WithdrawReason } from '../data/access/contract';
import { Button, Stack, TextAction, Textarea, TextInput } from '../components/ui';
import { COPY } from '../content/copy';

const DETAIL_MAX = 200;
type Code = (typeof WITHDRAW_REASONS)[number];

/** 설정 > 기록 관리 > 탈퇴하기: the reason (optional), then one last check. Only the final button deletes anything, and
 * only the server's answer leads to the "withdrawn" screen. Answering is never required: the text link skips it. */
export function WithdrawScreen({ onWithdraw, onKeep }: {
  /** Resolves only when the server finished. */
  onWithdraw: (reason: WithdrawReason) => Promise<void>;
  onKeep: () => void;
}) {
  const [code, setCode] = useState<Code | null>(null);
  const [detail, setDetail] = useState('');
  const [reason, setReason] = useState<WithdrawReason | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = code !== null && (code !== 'other' || detail.trim() !== '');
  // Text typed under "other" goes only with "other".
  const chosen = (): WithdrawReason => code === 'other' ? { reasonCode: code, reasonDetail: detail.trim() } : { reasonCode: code ?? 'skipped' };

  const submit = async () => {
    if (busy || !reason || confirmation !== COPY.withdraw.typePhrase) return;
    setBusy(true); setFailed(null);
    try { await onWithdraw(reason); } catch (error) {
      // Never "it failed" when the server may have finished: then the next start shows what happened.
      setFailed(error instanceof Error && error.message === 'withdraw_unknown' ? COPY.withdraw.unknown : COPY.withdraw.failed);
      setBusy(false);
    }
  };

  if (reason) return <section className="withdraw-screen space-stack" aria-busy={busy}>
    <div className="page-intro"><h1 className="page-title">{COPY.withdraw.confirmTitle}</h1>
      <p className="description">{COPY.withdraw.confirmBody}</p></div>
    <div className="withdraw-confirmation">
      <label className="form-label" htmlFor="withdraw-confirmation">{COPY.withdraw.typeLabel}</label>
      <p className="description">{COPY.withdraw.typeHelp}</p>
      <TextInput id="withdraw-confirmation" variant="outline" value={confirmation}
        autoComplete="off" spellCheck={false} onChange={event => setConfirmation(event.target.value)} />
    </div>
    {failed && <p className="withdraw-error" role="alert">{failed}</p>}
    <div className="action-stack">
      <Button className="ui-button--full" variant="danger" disabled={busy || confirmation !== COPY.withdraw.typePhrase} onClick={() => void submit()}>{busy ? COPY.withdraw.working : COPY.withdraw.action}</Button>
      <Button className="ui-button--full" variant="secondary" disabled={busy} onClick={onKeep}>{COPY.withdraw.keep}</Button>
    </div>
  </section>;

  return <section className="withdraw-screen space-stack">
    <div className="page-intro"><h1 className="page-title">{COPY.withdraw.reasonTitle}</h1>
      <p className="description">{COPY.withdraw.reasonBody}</p></div>
    <div className="radio-list" role="radiogroup" aria-label={COPY.withdraw.reasonTitle}>
      {WITHDRAW_REASONS.map(value => <label className="radio-row" key={value}>
        <input type="radio" name="withdraw-reason" checked={code === value} onChange={() => setCode(value)} />{COPY.withdraw.reasons[value]}
      </label>)}
    </div>
    {code === 'other' && <Stack gap="text">
      <label className="form-label" htmlFor="withdraw-detail">{COPY.withdraw.otherLabel}</label>
      <Textarea id="withdraw-detail" variant="outline" maxLength={DETAIL_MAX} value={detail} placeholder={COPY.withdraw.otherPlaceholder}
        aria-describedby="withdraw-detail-count" onChange={event => setDetail(event.target.value.slice(0, DETAIL_MAX))} />
      <p className="small-caption" id="withdraw-detail-count">{detail.length} / {DETAIL_MAX}</p>
    </Stack>}
    <div className="action-stack">
      <Button className="ui-button--full" disabled={!ready} onClick={() => setReason(chosen())}>{COPY.withdraw.next}</Button>
      <TextAction onClick={() => setReason({ reasonCode: 'skipped' })}>{COPY.withdraw.skip}</TextAction>
    </div>
  </section>;
}
