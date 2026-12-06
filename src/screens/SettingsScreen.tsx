import type { ReactNode } from 'react';
import { SettingRow, Toggle } from '../components/ui';
import { COPY } from '../content/copy';

/** SEED's list-header/item/switch composition adapted to Dajeongrok's existing design tokens.
 * This screen intentionally imports no third-party component library or brand assets. */
function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="settings-section" aria-label={title}>
    <h2 className="settings-section__heading">{title}</h2>
    <div className="settings-list">{children}</div>
  </section>;
}

export function formatBoundaryHour(hour: number): string {
  return hour === 0 ? '자정' : `오전 ${hour}:00`;
}

export function SettingsScreen({ boundaryHour, reducedMotion, motionSaving, motionError,
  onBoundary, onReducedMotion, onRecords, onInformation, onLegal }: {
  boundaryHour: number; reducedMotion: boolean; motionSaving: boolean; motionError: boolean;
  onBoundary: () => void; onReducedMotion: (checked: boolean) => void;
  onRecords: () => void; onInformation: () => void; onLegal: (kind: 'terms' | 'privacy') => void;
}) {
  return <div className="settings-screen">
    <SettingsSection title="기록과 사용 환경">
      <SettingRow title={COPY.settings.boundary} detail={formatBoundaryHour(boundaryHour)}
        description="기록하는 하루가 언제 바뀔지 정해요." onClick={onBoundary}/>
      <Toggle label={COPY.settings.reduceMotion} description="작품과 쪽지의 움직임을 줄여요."
        checked={reducedMotion} disabled={motionSaving} onChange={onReducedMotion}/>
      {motionSaving && <p className="settings-feedback" role="status">변경하고 있어요.</p>}
      {motionError && <p className="settings-feedback settings-feedback--error" role="alert">
        변경하지 못했어요. 다시 시도해 주세요.
      </p>}
    </SettingsSection>
    <SettingsSection title="내 기록">
      <SettingRow title="기록 관리" onClick={onRecords}/>
    </SettingsSection>
    <SettingsSection title="서비스">
      <SettingRow title="이용 안내" onClick={onInformation}/>
      <SettingRow title="이용약관" onClick={() => onLegal('terms')}/>
      <SettingRow title="개인정보 처리방침" onClick={() => onLegal('privacy')}/>
    </SettingsSection>
  </div>;
}

export function BoundarySettingsScreen({ hour, saving, error, onSelect }: {
  hour: number; saving: boolean; error: boolean; onSelect: (hour: number) => void;
}) {
  return <div className="settings-screen settings-screen--detail">
    <div className="page-intro">
      <h1 className="page-title">하루를 언제 마무리할까요?</h1>
      <p className="description">{COPY.settings.boundaryHelp}</p>
    </div>
    <div className="settings-choice-list" role="radiogroup" aria-label={COPY.settings.boundary} aria-busy={saving}>
      {[0,1,2,3,4].map(value => <label className="radio-row settings-choice-row" key={value}>
        <input type="radio" name="boundary" checked={hour===value} disabled={saving}
          onChange={() => onSelect(value)}/>
        {value===0?'자정 (오전 12:00)':formatBoundaryHour(value)}
      </label>)}
    </div>
    {saving && <p className="settings-feedback" role="status">시간을 변경하고 있어요.</p>}
    {error && <p className="settings-feedback settings-feedback--error" role="alert">
      변경하지 못했어요. 다시 선택해 주세요.
    </p>}
    <p className="small-caption settings-help">{COPY.settings.boundarySaved}</p>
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
