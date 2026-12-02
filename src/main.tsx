import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './screens/App';
import { Button, EmptyState } from './components/ui';
import type { DiaryBackend } from './data/backend';
import './styles/tokens.css';
import './styles/app.css';
import './styles/components.css';

const root = createRoot(document.getElementById('root')!);
const show = (backend?: DiaryBackend) => root.render(
  <React.StrictMode><App backend={backend} /></React.StrictMode>,
);
// After an account change or "delete all", the screen is removed at once, and the reload clears all memory, including
// artwork made from diary text.
const restart = () => { root.unmount(); window.location.reload(); };
/** Nothing private is shown before sign-in and the account check finish, and a failure never falls back to the demo. */
function connect(load: () => Promise<DiaryBackend>) {
  root.render(<main className="app-shell"><div className="app-content app-content--no-tabs" role="status"><EmptyState title="기록을 불러오고 있어요."/></div></main>);
  load().then(show, () => root.render(<main className="app-shell"><div className="app-content app-content--no-tabs" role="alert">
    <EmptyState title="연결하지 못했어요." description="토스 로그인과 인터넷 연결을 확인한 뒤 다시 시도해 주세요. 연결되기 전에는 칭찬을 저장하지 않아요."
      action={<Button onClick={() => connect(load)}>다시 시도</Button>}/>
  </div></main>));
}

if (import.meta.env.VITE_DRAFT_SYNC_EMULATOR === '1') {
  // Local emulator tests only.
  connect(() => import('./dev/emulatorBackend').then(({ connectEmulatorBackend }) => connectEmulatorBackend(restart)));
} else if (import.meta.env.VITE_BACKEND === 'firebase') {
  connect(() => import('./data/realBackend').then(({ connectRealBackend }) => connectRealBackend(restart)));
} else show();
