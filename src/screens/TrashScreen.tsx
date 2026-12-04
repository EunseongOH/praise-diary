import { useEffect, useState } from 'react';
import { DraftSyncError, type TrashedEntry } from '../data/access/contract';
import { Button, Dialog, EmptyState, Stack } from '../components/ui';
import { COPY } from '../content/copy';
import { formatDay } from '../lib/date';

const DAY = 86_400_000;

/** 설정 > 기록 관리 > 최근 삭제한 기록. Only with the real server: the list, restore and purge are all server calls. */
export function TrashScreen({ load, now, onRestore, onPurge }: {
  load: () => Promise<TrashedEntry[]>;
  /** The server's time. */
  now: () => number;
  onRestore: (item: TrashedEntry) => Promise<void>;
  onPurge: (item: TrashedEntry) => Promise<void>;
}) {
  const [items, setItems] = useState<TrashedEntry[] | null | 'failed'>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [toPurge, setToPurge] = useState<TrashedEntry | null>(null);
  const refresh = () => { setItems(null); load().then(setItems, () => setItems('failed')); };
  useEffect(refresh, []);

  const act = async (work: () => Promise<void>, done: string, item: TrashedEntry) => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await work();
      setItems(current => Array.isArray(current) ? current.filter(i => i.entryId !== item.entryId) : current);
      setMessage(done);
    } catch (error) {
      const code = error instanceof DraftSyncError ? error.code : 'unavailable';
      if (code === 'expired' || code === 'entry_missing') {
        setMessage(COPY.trash.expired);
        refresh();
      } else setMessage(COPY.trash.failed);
    } finally { setBusy(false); }
  };

  if (items === null) return <p className="description" role="status">불러오고 있어요.</p>;
  if (items === 'failed') return <EmptyState title={COPY.trash.loadFailed} action={<Button onClick={refresh}>다시 시도</Button>} />;
  return <Stack gap="section">
    <p className="description">{COPY.trash.help}</p>
    {message && <p className="small-caption" role="status">{message}</p>}
    {items.length === 0 ? <EmptyState title={COPY.trash.empty} /> : <ul className="trash-list">
      {items.map(item => <li key={item.entryId} className="info-sheet">
        <Stack gap="text">
          <span className="eyebrow">{formatDay(item.entryDate)} · {COPY.trash.daysLeft(Math.ceil((item.purgeAt - now()) / DAY))}</span>
          <p className="trash-preview">{item.title || item.preview}</p>
          <div className="trash-actions">
            <Button size="compact" disabled={busy} onClick={() => void act(() => onRestore(item), COPY.trash.restored, item)}>{COPY.trash.restore}</Button>
            <Button size="compact" variant="secondary" disabled={busy} onClick={() => setToPurge(item)}>{COPY.trash.purge}</Button>
          </div>
        </Stack>
      </li>)}
    </ul>}
    {toPurge && <Dialog title={COPY.trash.purgeTitle} description={COPY.trash.purgeBody} confirmLabel={COPY.trash.purge} danger
      onConfirm={() => { const item = toPurge; setToPurge(null); void act(() => onPurge(item), COPY.trash.purged, item); }}
      onCancel={() => setToPurge(null)} />}
  </Stack>;
}
