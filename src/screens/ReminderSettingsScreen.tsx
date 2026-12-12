import { useEffect, useState } from 'react';
import { Button, CompactSelect, SegmentedChoice } from '../components/ui';
import { RECOMMENDED_REMINDERS, reminderTimeText, validReminderMinute } from '../notifications/reminder-time.mjs';
import './ReminderSettingsScreen.css';

type Selection = 'recommended-1' | 'recommended-2' | 'custom';
/** This is an accessible UI shell. It must not persist a choice without the authenticated server's success response. */
export function ReminderSettingsScreen({ value, currentEnabled = false, saving = false, error = false, onConfirm, onDisable, onCancel, previewMode = false }: {
  /** Current verified server value; null means no active reminders. */
  value: number | null;
  currentEnabled?: boolean;
  saving?: boolean;
  error?: boolean;
  onConfirm?: (timeMinutes: number) => void;
  onDisable?: () => void;
  onCancel: () => void;
  previewMode?: boolean;
}) {
  const initial = validReminderMinute(value) ? value : RECOMMENDED_REMINDERS[1];
  const [choice, setChoice] = useState<Selection>(
    initial === RECOMMENDED_REMINDERS[0] ? 'recommended-1' : initial === RECOMMENDED_REMINDERS[1] ? 'recommended-2' : 'custom');
  const [hour, setHour] = useState(Math.floor(initial / 60));
  const [minute, setMinute] = useState(initial % 60);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    const next = validReminderMinute(value) ? value : RECOMMENDED_REMINDERS[1];
    setChoice(next === RECOMMENDED_REMINDERS[0] ? 'recommended-1' : next === RECOMMENDED_REMINDERS[1] ? 'recommended-2' : 'custom');
    setHour(Math.floor(next / 60));
    setMinute(next % 60);
    setPreview(false);
  }, [value]);
  const chosen = choice === 'recommended-1' ? RECOMMENDED_REMINDERS[0]
    : choice === 'recommended-2' ? RECOMMENDED_REMINDERS[1] : hour * 60 + minute;
  const previewOnly = previewMode || !onConfirm;
  return <div className="settings-screen settings-screen--detail reminder-settings">
    <div className="page-intro">
      <h1 className="page-title">나를 위한 다정한 시간</h1>
      <p className="description">내일도 나에게 다정한 한 줄을 남길 수 있도록, 원하는 시간에 알려드릴까요?</p>
    </div>
    <div className="settings-choice-list" role="radiogroup" aria-label="매일 기록 알림 시간" aria-busy={saving}>
      <label className="radio-row settings-choice-row">
        <input type="radio" name="reminder-time" checked={choice==='recommended-1'} disabled={saving}
          onChange={()=>{setChoice('recommended-1');setPreview(false);}}/>
        오후 6:30
      </label>
      <label className="radio-row settings-choice-row">
        <input type="radio" name="reminder-time" checked={choice==='recommended-2'} disabled={saving}
          onChange={()=>{setChoice('recommended-2');setPreview(false);}}/>
        오후 8:30
      </label>
      <label className="radio-row settings-choice-row">
        <input type="radio" name="reminder-time" checked={choice==='custom'} disabled={saving}
          onChange={()=>{setChoice('custom');setPreview(false);}}/>
        직접 정하기
      </label>
    </div>
    <p className="small-caption settings-help">알림 시간은 30분 단위로 설정할 수 있어요.</p>
    {choice === 'custom' && <div className="reminder-settings__custom">
      <div className="reminder-settings__time-controls">
        <div className="reminder-settings__time-field">
          <span className="small-caption">시간</span>
          <CompactSelect label="알림 시간" value={String(hour)} disabled={saving}
            options={Array.from({length:24},(_,h)=>({value:String(h),label:`${h<12?'오전':'오후'} ${h%12||12}시`}))}
            onChange={value=>{setHour(Number(value));setPreview(false);}}/>
        </div>
        <div className="reminder-settings__time-field">
          <span className="small-caption">분</span>
          <SegmentedChoice label="알림 분" value={String(minute)} disabled={saving}
            options={[{value:'0',label:'00분'},{value:'30',label:'30분'}]}
            onChange={value=>{setMinute(Number(value));setPreview(false);}}/>
        </div>
      </div>
    </div>}
    <p className="small-caption settings-help">{reminderTimeText(chosen)}에 알려드려요. 이미 칭찬일기를 작성한 날은 보내지 않아요.</p>
    {/* Build-time flag first so real builds drop this QA-only caption (the build guard rejects QA text). */}
    {import.meta.env.VITE_REMINDER_UI_PREVIEW === '1' && previewOnly && <p className="small-caption settings-help">이 화면은 검수용 미리보기예요. 미리보기에서는 실제 알림이 신청되지 않아요.</p>}
    {preview && <p className="settings-feedback" role="status">선택한 시간은 {reminderTimeText(chosen)}이에요. 실제 알림은 신청되지 않았어요.</p>}
    {saving && <p className="settings-feedback" role="status">알림 시간을 확인하고 있어요.</p>}
    {error && <p className="settings-feedback settings-feedback--error" role="alert">알림을 설정하지 못했어요. 다시 시도해 주세요.</p>}
    <div className="settings-boundary-actions">
      <Button className="ui-button--full" disabled={saving}
        onClick={()=>{if(previewOnly){setPreview(true);if(previewMode)onConfirm?.(chosen);}else onConfirm?.(chosen);}}>{saving?'확인 중…':previewOnly?'선택 미리보기':currentEnabled?'시간 변경하기':'알림 받기'}</Button>
      {currentEnabled && onDisable && <Button className="ui-button--full" variant="secondary" disabled={saving} onClick={onDisable}>알림 끄기</Button>}
      <Button className="ui-button--full" variant="secondary" disabled={saving} onClick={onCancel}>돌아가기</Button>
    </div>
  </div>;
}
