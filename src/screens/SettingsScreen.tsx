import { useEffect, useState, type ReactNode } from 'react';
import { Button, SettingRow, Toggle } from '../components/ui';
import { COPY } from '../content/copy';
import { CampaignShareQA } from './CampaignShareQA';
import { analyticsAvailable, isAnalyticsOptedOut, setAnalyticsOptOut } from '../analytics/events';

/** SEED's list-header/item/switch composition adapted to Dajeongrok's existing design tokens.
 * This screen intentionally imports no third-party component library or brand assets. */
function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="settings-section" aria-label={title}>
    <h2 className="settings-section__heading">{title}</h2>
    <div className="settings-list">{children}</div>
  </section>;
}

/** Quiet, readable service metadata: legal links are not primary settings actions. */
function ServiceFooter({ onLegal }: { onLegal: (kind: 'terms' | 'privacy') => void }) {
  return <footer className="settings-service-footer" aria-label="다정록 서비스 정보">
    <p className="settings-service-footer__brand">다정록</p>
    <p className="settings-service-footer__owner">운영자 오은성</p>
    <nav className="settings-service-footer__links" aria-label="약관 및 개인정보 안내">
      <button type="button" onClick={() => onLegal('terms')}>이용약관</button>
      <button type="button" className="settings-service-footer__privacy" onClick={() => onLegal('privacy')}>개인정보 처리방침</button>
    </nav>
    <p className="settings-service-footer__contact">서비스 관련 질문은 설정의 '문의하기'에서 남길 수 있어요.</p>
  </footer>;
}

export function formatBoundaryHour(hour: number): string {
  return hour === 0 ? '자정' : `오전 ${hour}:00`;
}

export function SettingsScreen({ boundaryHour, reducedMotion, motionSaving, motionError,
  onBoundary, onReducedMotion, onRecords, onSupport, onLegal, onReminder,
  reminderEnabled = false, reminderTime = null, reminderBusy = false, reminderError = false, onReminderToggle }: {
  boundaryHour: number; reducedMotion: boolean; motionSaving: boolean; motionError: boolean;
  onBoundary: () => void; onReducedMotion: (checked: boolean) => void;
  onRecords: () => void; onSupport: () => void; onLegal: (kind: 'terms' | 'privacy') => void;
  /** Existing design system Toggle and SettingRow; never mark enabled before server confirmation. */
  onReminder?: () => void;
  reminderEnabled?: boolean; reminderTime?: string | null; reminderBusy?: boolean; reminderError?: boolean;
  onReminderToggle?: (checked:boolean) => void;
}) {
  const [statsOn, setStatsOn] = useState(() => !isAnalyticsOptedOut());
  return <div className="settings-screen">
    <SettingsSection title="기록과 사용 환경">
      <SettingRow title={COPY.settings.boundary} detail={formatBoundaryHour(boundaryHour)}
        description="기록하는 하루가 언제 바뀔지 정해요." onClick={onBoundary}/>
      <Toggle label={COPY.settings.reduceMotion} description="월별 작품의 움직임이 줄어들어요."
        checked={reducedMotion} disabled={motionSaving} onChange={onReducedMotion}/>
      {motionSaving && <p className="settings-feedback" role="status">변경하고 있어요.</p>}
      {motionError && <p className="settings-feedback settings-feedback--error" role="alert">
        변경하지 못했어요. 다시 시도해 주세요.
      </p>}
    </SettingsSection>
    {onReminder && <SettingsSection title="알림">
      {onReminderToggle && <Toggle label="칭찬 기록 알림" checked={reminderEnabled}
        disabled={reminderBusy} onChange={onReminderToggle}/>}
      <SettingRow title="알림 시간" detail={reminderEnabled ? reminderTime ?? undefined : undefined}
        description={reminderEnabled ? undefined : '알림 시간을 선택할 수 있어요.'}
        onClick={onReminder} disabled={reminderBusy}/>
      {reminderBusy && <p className="settings-feedback" role="status">알림 설정을 변경하고 있어요.</p>}
      {reminderError && <p className="settings-feedback settings-feedback--error" role="alert">알림 설정을 확인하지 못했어요. 다시 시도해 주세요.</p>}
    </SettingsSection>}
    <SettingsSection title="내 기록">
      <SettingRow title="기록 관리" onClick={onRecords}/>
    </SettingsSection>
    <SettingsSection title="서비스">
      <SettingRow title="문의하기" description="궁금한 점이나 불편한 점을 남겨 주세요." onClick={onSupport}/>
      {analyticsAvailable && <Toggle label="이용 통계 보내기"
        description="어떤 화면을 많이 쓰는지 같은 통계만 보내요. 일기 내용은 보내지 않아요."
        checked={statsOn} onChange={checked => { setAnalyticsOptOut(!checked); setStatsOn(checked); }}/>}
    </SettingsSection>
    {import.meta.env.VITE_AIT_REVIEW_BUILD === '1' && import.meta.env.VITE_BACKEND !== 'firebase' &&
      <SettingsSection title="캠페인 링크 검수"><CampaignShareQA/></SettingsSection>}
    <ServiceFooter onLegal={onLegal}/>
  </div>;
}

export function BoundarySettingsScreen({ hour, saving, error, onSave, onCancel }: {
  hour: number; saving: boolean; error: boolean; onSave: (hour: number) => void; onCancel: () => void;
}) {
  // Changing the radio is a local preview. It must never call the server until
  // the user explicitly presses Save; leaving the screen discards this selection.
  const [selectedHour, setSelectedHour] = useState(hour);
  useEffect(() => setSelectedHour(hour), [hour]);
  const changed = selectedHour !== hour;
  return <div className="settings-screen settings-screen--detail">
    <div className="page-intro">
      <h1 className="page-title">하루를 언제 마무리할까요?</h1>
      <p className="description">{COPY.settings.boundaryHelp}</p>
    </div>
    <div className="settings-choice-list" role="radiogroup" aria-label={COPY.settings.boundary} aria-busy={saving}>
      {[0,1,2,3,4].map(value => <label className="radio-row settings-choice-row" key={value}>
        <input type="radio" name="boundary" checked={selectedHour===value} disabled={saving}
          onChange={() => setSelectedHour(value)}/>
        {value===0?'자정 (오전 12:00)':formatBoundaryHour(value)}
      </label>)}
    </div>
    <p className="small-caption settings-help">{COPY.settings.boundarySaved}</p>
    {changed && <p className="settings-feedback" role="status">
      {formatBoundaryHour(selectedHour)}부터 새로운 하루로 기록할게요. 저장하기를 눌러야 적용돼요.
    </p>}
    {saving && <p className="settings-feedback" role="status">시간을 저장하고 있어요.</p>}
    {error && <p className="settings-feedback settings-feedback--error" role="alert">
      저장하지 못했어요. 선택한 시간은 그대로 두었으니 다시 시도해 주세요.
    </p>}
    <div className="settings-boundary-actions">
      <Button className="ui-button--full" disabled={saving || !changed}
        onClick={() => onSave(selectedHour)}>{saving ? '저장 중…' : '저장하기'}</Button>
      <Button className="ui-button--full" variant="secondary" disabled={saving} onClick={onCancel}>취소</Button>
    </div>
  </div>;
}

/** Recovery and destructive actions are visually separate, not two equivalent giant CTAs. */
export function RecordsSettingsScreen({ count, unlocked, hasBackend, onTrash, onDeleteAll, onWithdraw }: {
  count: number; unlocked: boolean; hasBackend: boolean;
  onTrash: () => void; onDeleteAll: () => void; onWithdraw: () => void;
}) {
  return <div className="settings-screen">
    <SettingsSection title="내 기록">
      <div className="settings-record-count"><span>저장된 칭찬일기</span><strong>{count}개</strong></div>
      {hasBackend && <SettingRow title={COPY.trash.title} description="최근 7일 안에 삭제한 기록을 확인해요." onClick={onTrash}/>}
    </SettingsSection>
    <SettingsSection title="데이터와 계정">
      <button type="button" className="settings-danger-action" onClick={onDeleteAll} disabled={count===0}>
        모든 칭찬일기 삭제
      </button>
      {hasBackend && <button type="button" className="settings-danger-action" onClick={onWithdraw}>
        {COPY.withdraw.action}
      </button>}
    </SettingsSection>
    <p className="small-caption settings-help">
      {unlocked ? '이미 열린 꺼내보기 기능은 일기를 모두 삭제해도 다시 잠기지 않아요. ' : ''}
      {hasBackend ? '모든 일기를 삭제하면 최근 삭제한 기록도 함께 사라져요.' : '모든 일기를 삭제하면 되돌릴 수 없어요.'}
    </p>
  </div>;
}
