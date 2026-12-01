import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './screens/App';
import type { DiaryBackend } from './data/backend';
import './styles/tokens.css';
import './styles/app.css';
import './styles/components.css';

const root = createRoot(document.getElementById('root')!);
const show = (backend?: DiaryBackend) => root.render(
  <React.StrictMode><App backend={backend} /></React.StrictMode>,
);

if (import.meta.env.VITE_DRAFT_SYNC_EMULATOR === '1') {
  // Local emulator tests only. Nothing private is shown before sign-in finishes. After an account change, the screen is
  // removed at once, and the reload clears all memory, including artwork made from diary text.
  void import('./dev/emulatorBackend')
    .then(({ connectEmulatorBackend }) => connectEmulatorBackend(() => { root.unmount(); window.location.reload(); }))
    .then(show, () => root.render(<p role="alert">연결하지 못했어요. 다시 시도해 주세요.</p>));
} else show();
