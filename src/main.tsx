import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './screens/App';
import { closeView, Environment } from '@apps-in-toss/web-framework';
import { parseLaunchIntent } from './navigation/launch-intent.mjs';
import { Button, EmptyState, Stack } from './components/ui';
import type { DiaryBackend } from './data/backend';
import { WithdrawnAccount } from './data/withdrawnAccount';
import { COPY } from './content/copy';
import { followSafeArea } from './lib/safeArea';
import { dropBootSplash, hasBootSplash, markBootSlow } from './lib/bootSplash';
import { prefetchMonthlyArtwork } from './screens/MonthlyArtworkPreview';
import { themeFor } from './data/themes';
import { koreanClock, monthOf } from './lib/date';
import { installAnalyticsLifecycle, loadDurationBucket, setCampaignAttribution, track } from './analytics/events';
// Fonts ship inside the bundle (same Pretendard 1.3.9 / Gowun Batang files the CDNs served): no request leaves the app
// for a font, so a blocked or slow CDN can't change the look and no visitor address reaches a font host.
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/400.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/components.css';

// Read once, before auth/load finishes. Never use a web pathname to bypass a foreign Toss app URL.
let initialURL: string | undefined;
try { initialURL = Environment.initialURL; } catch { /* Browser preview or unsupported Toss environment. */ }
const initialIntent = parseLaunchIntent(initialURL, window.location.pathname);
setCampaignAttribution(initialURL, window.location.search);
const bootStartedAt=performance.now();
installAnalyticsLifecycle();
// JS entry point, not proof that the first static pixel was painted or the SNS link was clicked.
track('dj_boot_started',{},true);
followSafeArea();
// The splash's artwork is a fixed sample (no diary data): prepared during sign-in, so the introduction never waits for it.
prefetchMonthlyArtwork(themeFor(monthOf(koreanClock(new Date()).date)), matchMedia('(prefers-reduced-motion: reduce)').matches);
const root = createRoot(document.getElementById('root')!);
const show = (backend?: DiaryBackend) => root.render(
  <React.StrictMode><App backend={backend} initialIntent={initialIntent} /></React.StrictMode>,
);
// After an account change or "delete all", the screen is removed at once, and the reload clears all memory, including
// artwork made from diary text.
const restart = () => { root.unmount(); window.location.reload(); };
const closeApp = () => { try { void closeView(); } catch { /* not inside Toss */ } };
/** Replaces the brand screen (index.html) in the same frame it is drawn. Removing it before React has drawn the next
 * screen leaves a blank frame, as App does for the splash. */
function FromBrand({ children }: { children: React.ReactNode }) {
  React.useLayoutEffect(dropBootSplash, []);
  return children;
}
/** Nothing private is shown before sign-in and the account check finish, and a failure never falls back to the demo.
 * At launch the brand screen (index.html) stays up meanwhile; the app's splash replaces it, never a loading screen. */
function connect(load: () => Promise<DiaryBackend>) {
  // Only a retry after an error has no brand screen left.
  if (!hasBootSplash()) root.render(<main className="app-shell"><div className="app-content app-content--no-tabs" role="status"><EmptyState title="기록을 불러오고 있어요."/></div></main>);
  const slow = window.setTimeout(markBootSlow, 2500);
  const settled = () => window.clearTimeout(slow);
  load().then(backend => { settled(); track('dj_app_ready',{has_entries:backend.entryTotal>0?'yes':'no',first_visit:backend.visit.first?'no':'yes',load_duration:loadDurationBucket(performance.now()-bootStartedAt)},true); show(backend); }, error => { settled(); if (error instanceof WithdrawnAccount) return askToRejoin(error, load);
    track('dj_app_connection_failed',{failure:'unavailable'});
    return root.render(<FromBrand><main className="app-shell"><div className="app-content app-content--no-tabs" role="alert">
    <EmptyState title="연결하지 못했어요." description="토스 로그인과 인터넷 연결을 확인한 뒤 다시 시도해 주세요. 연결되기 전에는 칭찬을 저장하지 않아요."
      action={<Button onClick={() => connect(load)}>다시 시도</Button>}/>
  </div></main></FromBrand>); });
}
/** After a withdrawal, starting again is the user's choice, and nothing from before comes back. */
function askToRejoin(account: WithdrawnAccount, load: () => Promise<DiaryBackend>) {
  let busy = false;
  const start = () => {
    if (busy) return;
    busy = true;
    account.rejoin().then(() => connect(load), () => { busy = false; root.render(screen(true)); });
  };
  // After a failure the button signs in again first: a token from before the withdrawal can never start again.
  const screen = (failed = false) => <FromBrand><main className="app-shell"><div className="app-content app-content--no-tabs">
    <EmptyState title={COPY.rejoin.title} description={failed ? COPY.rejoin.failed : COPY.rejoin.body}
      action={<Stack gap="controls"><Button onClick={failed ? () => connect(load) : start}>{COPY.rejoin.start}</Button>
        <Button variant="secondary" onClick={closeApp}>{COPY.withdraw.close}</Button></Stack>}/>
  </div></main></FromBrand>;
  root.render(screen());
}

if (import.meta.env.VITE_DRAFT_SYNC_EMULATOR === '1') {
  // Local emulator tests only.
  connect(() => import('./dev/emulatorBackend').then(({ connectEmulatorBackend }) => connectEmulatorBackend(restart)));
} else if (import.meta.env.VITE_BACKEND === 'firebase') {
  connect(() => import('./data/realBackend').then(({ connectRealBackend }) => connectRealBackend(restart)));
} else show();
