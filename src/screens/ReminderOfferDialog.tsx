import { useRef } from 'react';
import { Button, TextAction, useModal } from '../components/ui';
import './ReminderOfferDialog.css';

/** Native Toss agreement is requested only AFTER the user chooses a time on the next screen. */
export function ReminderOfferDialog({ onChoose, onDismiss }: { onChoose: () => void; onDismiss: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useModal(ref, onDismiss, ['.reminder-offer__choose']);
  return <div className="dialog-backdrop" role="presentation"
    onMouseDown={event => { if (event.target===event.currentTarget) onDismiss(); }}>
    <section className="dialog reminder-offer" ref={ref} role="dialog" aria-modal="true" aria-labelledby="reminder-offer-title">
      <h2 id="reminder-offer-title" className="reminder-offer__title">
        <span className="reminder-offer__phrase">내일도 나에게 다정한 한 줄을 남길 수 있도록,</span>{' '}
        <span className="reminder-offer__phrase">원하는 시간에 알려드릴까요?</span>
      </h2>
      <div className="reminder-offer__actions">
        <Button className="ui-button--full reminder-offer__choose" onClick={onChoose}>알림 시간 정하기</Button>
        <TextAction onClick={onDismiss}>지금은 괜찮아요</TextAction>
      </div>
    </section>
  </div>;
}
