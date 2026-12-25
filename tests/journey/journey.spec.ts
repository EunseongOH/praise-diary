import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * The whole journey in the real React app (VITE_JOURNEY_REVIEW build), by clicking like a user, on FAKE isolated
 * scenarios. Graphics are checked on the pixels actually shown (element screenshots), not only in the DOM.
 * Screenshots: artifacts/journey/ (gitignored).
 */
const OUT = 'artifacts/journey';
mkdirSync(OUT, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png` });

/** Share of clearly lit pixels in what is on screen for this element (the page backdrop is #1E1C27). */
async function lit(page: Page, target: Locator): Promise<number> {
  // A clip of the page, not an element screenshot: that waits for the element to stop moving, and the splash artwork
  // breathes for its whole hold, so the capture would land in the fade.
  const png = (await page.screenshot({ clip: (await target.boundingBox())! })).toString('base64');
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 270) n++;
    return n;
  }, png);
}
const noHorizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
async function write(page: Page, body: string) {
  await page.getByLabel('나에게 남길 칭찬').fill(body);
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect(page.locator('.home-integrated')).toBeVisible();
}

/** Designed time of each first-visit scene (src/screens/EntryExperience.tsx), brand excluded: it shares time with sign-in. */
// src/screens/EntryExperience.tsx durations since PR #64 (gather = the 2.5 s day-1..15 growth replay).
const SCENES = [['intro', 1800], ['reveal', 500], ['gather', 2500], ['hold', 1500], ['fade', 500]] as const;

test('느린 기기: 첫 만남의 모든 장면이, 특히 작품이 머무는 장면이 정해진 시간만큼 보인다', async ({ page }) => {
  // A slow phone: the artwork renderer starting up blocks the page for a while. That must not eat later scenes.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.addInitScript(() => {
    const seen: [string, number][] = (window as unknown as { __phases: [string, number][] }).__phases = [];
    new MutationObserver(() => {
      const phase = document.querySelector('.entry-experience')?.getAttribute('data-entry-phase') ?? 'gone';
      if ((seen.length || phase !== 'gone') && seen.at(-1)?.[0] !== phase) seen.push([phase, performance.now()]);
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-entry-phase'] });
  });
  await page.goto('/?journey=new&reset=1');
  await expect(page.getByText('오늘의 작은 칭찬부터 시작해요.')).toBeVisible({ timeout: 60_000 });
  const seen = await page.evaluate(() => (window as unknown as { __phases: [string, number][] }).__phases);
  expect(seen.map(([phase]) => phase)).toEqual(['brand', ...SCENES.map(([phase]) => phase), 'gone']);
  for (const [phase, ms] of SCENES) {
    const at = seen.findIndex(([p]) => p === phase);
    expect(seen[at + 1]![1] - seen[at]![1], `${phase} shown for its full time`).toBeGreaterThanOrEqual(ms - 20);
  }
});

test('신규 사용자: 스플래시 → 소개 → 작품 프리뷰 → 빈 홈 → 첫 기록 → 성장 → 목록·검색 → 도감 → 설정', async ({ page }) => {
  await page.goto('/?journey=new&reset=1');
  const splash = page.locator('.entry-experience');
  await expect(splash.getByRole('heading', { name: '다정록' })).toBeVisible();
  await expect(splash.getByText('오늘도 나에게 다정한 한 줄')).toBeVisible();
  await expect(splash).toBeFocused(); // the skip control is hidden in the brand scene
  await shot(page, '01-splash-brand');
  await expect(splash).toHaveAttribute('data-entry-phase', 'intro', { timeout: 4000 });
  await expect(splash.getByText('하루하루 나에게 건넨 칭찬이 모여')).toBeVisible();
  await shot(page, '02-splash-intro');
  // Since PR #64 the D1→D15 growth replay plays between intro and hold; same waits as tests/onboarding/entry-flow.spec.ts.
  await expect(splash).toHaveAttribute('data-entry-phase', 'gather', { timeout: 8000 });
  await expect(splash.locator('.snowflake-onboarding-growth')).toBeVisible({ timeout: 20_000 });
  await expect(splash).toHaveAttribute('data-entry-phase', 'hold', { timeout: 6500 });
  await page.waitForTimeout(600);
  const preview = splash.locator('.entry-experience__artwork-wrap');
  expect(await lit(page, preview), 'monthly preview snowflake is drawn').toBeGreaterThan(400);
  await shot(page, '03-splash-artwork');
  await expect(splash).toBeHidden({ timeout: 5000 });

  // Empty home with the first-visit hint
  await expect(page.getByText('오늘의 작은 칭찬부터 시작해요.')).toBeVisible();
  await expect(page.locator('.home-artwork-count')).toHaveText('0일의 칭찬');
  await shot(page, '04-home-empty-first-hint');

  // Writer: question, other questions, body, save
  await page.getByRole('button', { name: '첫 칭찬 남기기' }).click();
  await page.getByRole('button', { name: '어떤 칭찬을 남길지 고민되나요?' }).click();
  const first = await page.locator('.ui-prompt-option').first().textContent();
  await page.getByRole('button', { name: '다른 질문 보기' }).click();
  await expect.poll(() => page.locator('.ui-prompt-option').first().textContent()).not.toBe(first);
  await shot(page, '05-writer-prompts');
  await page.locator('.ui-prompt-option').first().click();
  await expect(page.locator('.writer-selected-prompt')).toBeVisible();
  await write(page, '눈 오는 날에도 산책을 다녀온 나를 칭찬해.');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('작은 눈꽃이 피어나기 시작했어요.');
  await expect(page.locator('.home-artwork-title')).toBeFocused();
  await page.waitForTimeout(3000);
  const art = page.locator('.home-artwork-stage .artwork-slot');
  await expect(art).toHaveAttribute('data-written-days', '1');
  const day1 = await lit(page, art);
  expect(day1, 'first snowflake is drawn after the first save').toBeGreaterThan(60);
  await shot(page, '06-home-after-first-save');

  // Same day: density only; another day: growth
  await page.getByRole('button', { name: '칭찬 하나 더 남기기' }).click();
  await write(page, '따뜻한 차를 끓여 천천히 마셨어.');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('눈꽃에 칭찬이 하나 더 쌓였어요.');
  await expect(art).toHaveAttribute('data-written-days', '1');
  const today = Number(await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', day: '2-digit' }).format(new Date())));
  test.skip(today < 2, 'needs an earlier day in this month');
  await page.getByRole('button', { name: '달력으로 보기' }).click();
  await page.getByRole('button', { name: new RegExp(`^\\d+년 \\d+월 ${today - 1}일`) }).first().click();
  await shot(page, '07-home-calendar');
  await page.getByRole('button', { name: /의 칭찬 남기기$/ }).click();
  await write(page, '어려운 메일에 차분히 답장했어.');
  await expect(art).toHaveAttribute('data-written-days', '2');
  await page.waitForTimeout(3500);
  expect(await lit(page, art), 'snowflake grew on a new date').toBeGreaterThan(day1);
  await shot(page, '08-home-after-growth');

  // Archive: list, search (title/body), open, back keeps the search
  await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(page.locator('.archive-screen')).toBeVisible();
  await shot(page, '09-archive');
  await page.getByRole('button', { name: '칭찬 검색하기' }).click();
  await page.getByPlaceholder('칭찬 검색하기').fill('산책');
  const result = page.locator('.archive-search-overlay').getByText('눈 오는 날에도 산책을 다녀온 나를 칭찬해.');
  await expect(result).toBeVisible({ timeout: 3000 });
  await shot(page, '10-archive-search');
  await result.click();
  await expect(page.locator('.diary-paper')).toContainText('눈 오는 날에도 산책');
  await shot(page, '11-detail');
  await page.getByRole('button', { name: '뒤로가기' }).first().click();
  await expect(page.getByPlaceholder('칭찬 검색하기')).toHaveValue('산책');
  await page.getByRole('button', { name: '검색 닫기' }).click();
  await page.getByRole('button', { name: '뒤로가기' }).first().click();

  // Collection: December tile drawn, future locked, detail and back
  await page.getByRole('button', { name: '도감' }).click();
  const tile = page.locator('.month-tile').first();
  await expect(tile).toBeVisible();
  expect(await lit(page, tile), 'collection tile shows the same snowflake').toBeGreaterThan(20);
  await shot(page, '12-collection');
  await tile.click();
  await page.waitForTimeout(2000);
  expect(await lit(page, page.locator('.artwork-slot').first())).toBeGreaterThan(60);
  await shot(page, '13-month-detail');
  await page.getByRole('button', { name: '뒤로가기' }).first().click();
  await expect(page.locator('.collection-screen')).toBeVisible();

  // Settings: boundary with confirm, inquiries, footer and legal pages
  await page.getByRole('button', { name: '홈' }).click();
  await page.getByRole('button', { name: '설정' }).click();
  const footer = page.locator('footer.settings-service-footer');
  await expect(footer).toContainText('운영자 오은성');
  await expect(footer).toContainText("서비스 관련 질문은 설정의 '문의하기'에서 남길 수 있어요.");
  await shot(page, '14-settings');
  await page.getByRole('button', { name: /하루가 바뀌는 시간/ }).click();
  await expect(page.getByRole('button', { name: '저장하기' })).toBeDisabled();
  await page.getByRole('radio', { name: '오전 3:00' }).check();
  await shot(page, '15-boundary');
  await page.getByRole('button', { name: '저장하기' }).click();
  await expect(page.getByText('하루가 바뀌는 시간을 변경했어요.')).toBeVisible();
  await page.getByRole('button', { name: /문의하기/ }).click();
  await expect(page.getByRole('heading', { name: '문의하기' })).toBeVisible();
  await shot(page, '16-support');
  await page.getByRole('button', { name: '뒤로가기' }).first().click();
  await footer.getByRole('button', { name: '개인정보 처리방침' }).click();
  await expect(page.getByRole('heading', { name: '개인정보 처리방침', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '뒤로가기' }).first().click();
  await page.getByRole('button', { name: '기록 관리' }).click();
  await expect(page.getByText('3개')).toBeVisible();
  await shot(page, '17-records');
});

test('재방문·기록 없는 재방문·새로운 달: 짧은 브랜드 또는 이달의 작품 소개 후 홈', async ({ page }) => {
  // A short brand may end in the splash's first frame when the page's own brand screen was already shown long enough
  // (no added wait), so the scenario is recorded when the splash appears instead of polled for.
  await page.addInitScript(() => new MutationObserver(() => {
    const s = document.querySelector('.entry-experience')?.getAttribute('data-entry-scenario');
    if (s) sessionStorage.setItem('qa:last-entry-scenario', s);
  }).observe(document, { subtree: true, childList: true }));
  const shown = () => page.evaluate(() => sessionStorage.getItem('qa:last-entry-scenario'));
  for (const [journey, scenario, days] of [['return', 'return', /\d+일의 칭찬/], ['empty-return', 'empty-return', /0일의 칭찬/], ['new-month', 'new-month', /\d+일의 칭찬/]] as const) {
    await page.goto(`/?journey=${journey}&reset=1`);
    await expect.poll(shown).toBe(scenario);
    if (scenario === 'new-month') {
      await expect(page.getByText('이번 달에도 다정함을 모아서')).toBeVisible({ timeout: 4000 });
      await shot(page, '20-new-month-intro');
    }
    await expect(page.locator('.entry-experience')).toBeHidden({ timeout: 12000 });
    await expect(page.locator('.home-artwork-count')).toHaveText(days);
    // Reloading the same tab is a return visit, not the scenario again.
    await page.evaluate(() => sessionStorage.removeItem('qa:last-entry-scenario'));
    await page.reload();
    await expect.poll(shown).toBe(journey === 'empty-return' ? 'empty-return' : 'return');
  }
});

test('기록 10개: 3D 유리병 → 쪽지 꺼내기 → 원문 카드 → 마음 덧붙이기 → 닫기 → 다시 꺼내기', async ({ page }) => {
  await page.goto('/?journey=ten&reset=1');
  await page.locator('.entry-experience').waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: '꺼내보기' }).click();
  const host = page.locator('.rediscover-visual-host');
  await expect(host).toHaveAttribute('data-active-engine', '3d', { timeout: 8000 });
  await page.waitForTimeout(500);
  expect(await lit(page, host), '3D jar is drawn').toBeGreaterThan(1500);
  await expect(page.locator('[data-engine="shader-3d"]')).toHaveAttribute('data-note-count', '7');
  await shot(page, '30-jar-3d');
  for (const round of [1, 2]) {
    await page.getByRole('button', { name: '칭찬 하나 꺼내보기' }).click();
    const bridge = page.locator('.rediscover-reader-bridge');
    await expect(bridge).toHaveAttribute('data-phase', 'ready', { timeout: 8000 });
    await expect(bridge.getByRole('button', { name: '닫기' })).toBeFocused();
    await expect(bridge.locator('.diary-original')).not.toBeEmpty();
    await shot(page, `31-reader-${round}`);
    if (round === 1) {
      await bridge.getByRole('button', { name: '오늘의 마음 덧붙이기' }).click();
      await bridge.getByLabel('오늘의 마음').fill('다시 읽으니 힘이 난다.');
      await bridge.getByRole('button', { name: /^(남기기|저장|저장하기)$/ }).click();
      await expect(bridge).toContainText('다시 읽으니 힘이 난다.');
    }
    await bridge.getByRole('button', { name: '닫기' }).click();
    await expect(host).toHaveAttribute('data-active-engine', '3d');
    await expect(page.locator('canvas.rediscover-jar__canvas')).toHaveCount(1);
  }
});

test('기록 64개: 병 속 쪽지는 15개까지, 병 안에만 그려짐', async ({ page }) => {
  await page.goto('/?journey=sixty&reset=1');
  await page.locator('.entry-experience').waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: '꺼내보기' }).click();
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d', { timeout: 8000 });
  await expect(page.locator('[data-engine="shader-3d"]')).toHaveAttribute('data-note-count', '15');
  await expect(page.locator('[data-engine="svg-chosen"]')).toHaveAttribute('data-note-count', '15');
  await page.waitForTimeout(500);
  await shot(page, '32-jar-15-notes');
});

test('그래픽 미지원: SVG 유리병으로 같은 꺼내보기와 원문 읽기', async ({ page }) => {
  await page.goto('/?journey=no-gpu&reset=1');
  await page.locator('.entry-experience').waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: '꺼내보기' }).click();
  const host = page.locator('.rediscover-visual-host');
  await expect(host).toHaveAttribute('data-active-engine', 'svg');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await lit(page, host), 'SVG jar is drawn').toBeGreaterThan(1500);
  await shot(page, '33-jar-svg');
  await page.getByRole('button', { name: '칭찬 하나 꺼내보기' }).click();
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready', { timeout: 8000 });
  await shot(page, '34-reader-svg');
});

test('WebGL 컨텍스트 손실: SVG로 이어서 꺼내보기', async ({ page }) => {
  await page.goto('/?journey=ten&reset=1');
  await page.locator('.entry-experience').waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: '꺼내보기' }).click();
  const host = page.locator('.rediscover-visual-host');
  await expect(host).toHaveAttribute('data-active-engine', '3d', { timeout: 8000 });
  await page.evaluate(() => (document.querySelector('canvas.rediscover-jar__canvas') as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(host).toHaveAttribute('data-active-engine', 'svg');
  expect(await lit(page, host)).toBeGreaterThan(1500);
  await page.getByRole('button', { name: '칭찬 하나 꺼내보기' }).click();
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready', { timeout: 8000 });
});

test('움직임 줄이기: 스플래시는 눌러서 넘기고, 꺼내보기는 바로 원문', async ({ page }) => {
  // The splash follows the OS setting; the in-app setting only stills the artwork (f690e7a).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?journey=reduce&reset=1');
  const splash = page.locator('.entry-experience');
  await expect(splash).toHaveAttribute('data-motion', 'off');
  await expect(splash).toHaveAttribute('data-artwork-motion', 'off');
  await page.waitForTimeout(2500);
  await expect(splash).toHaveAttribute('data-entry-phase', 'brand');
  await page.getByRole('button', { name: '다음' }).click();
  await expect(splash).toHaveAttribute('data-entry-phase', 'hold');
  await shot(page, '40-reduce-splash-hold');
  await page.getByRole('button', { name: '홈으로' }).click();
  await expect(splash).toBeHidden();
  await expect(page.locator('[data-snowflake="static"]')).toHaveAttribute('data-live', 'off');
  await page.getByRole('button', { name: '꺼내보기' }).click();
  // Reduced motion shortens the draw but keeps a supported 3D jar (2f3d1e5).
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d');
  await page.getByRole('button', { name: '칭찬 하나 꺼내보기' }).click();
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready', { timeout: 1000 });
  await shot(page, '41-reduce-reader');
});

for (const width of [320, 390, 430]) {
  test(`${width}px · 글자 200%: 주요 화면 가로 넘침 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/?journey=ten&reset=1');
    await page.locator('.entry-experience').waitFor({ state: 'detached', timeout: 5000 });
    for (const zoom of ['100%', '200%']) {
      await page.evaluate(z => { document.documentElement.style.fontSize = z; }, zoom);
      for (const [tab, name] of [['홈', 'home'], ['꺼내보기', 'jar'], ['도감', 'collection']] as const) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        await page.waitForTimeout(400);
        expect(await noHorizontalOverflow(page), `${name} ${width}px ${zoom}`).toBe(true);
        if (zoom === '200%') await shot(page, `50-${width}-${name}-200`);
      }
      await page.getByRole('button', { name: '홈', exact: true }).click();
      await page.getByRole('button', { name: '설정' }).click();
      expect(await noHorizontalOverflow(page), `settings ${width}px ${zoom}`).toBe(true);
      if (zoom === '200%') await shot(page, `50-${width}-settings-200`);
      await page.getByRole('button', { name: '뒤로가기' }).first().click();
    }
  });
}

test('1월 검수 패널: 주소를 치지 않고 날 수를 골라 그 상태를 연다', async ({ page }) => {
  await page.goto('/?journey=january&days=0&reset=1&host=toss');
  await page.getByRole('button', { name: '1월 검수' }).click();
  await page.getByRole('combobox', { name: '이미 쓴 날' }).click();
  await page.getByRole('option', { name: '14일 · 다음 저장 = 15일째 완성 연출' }).click();
  await page.getByRole('button', { name: '이 상태로 열기' }).click();
  await expect(page.locator('.home-artwork-stage canvas').first()).toBeAttached({ timeout: 20_000 });
  await expect(page.getByText('14일의 칭찬')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('host')).toBe('toss');
});

test('1월 자라는 모습: 하루씩 넘기고, 15일째는 완성 문구까지, 이어서 보기는 다음 날로 간다', async ({ page }) => {
  await page.goto('/?journey=january&days=9&reset=1');
  await page.getByRole('button', { name: '1월 검수' }).click();
  await page.getByRole('button', { name: '1~31일 자라는 모습 보기' }).click();
  const tour = page.getByRole('dialog', { name: '1월 작품이 자라는 모습' }), days = tour.getByRole('slider', { name: '며칠째' });
  await expect(tour).toHaveAttribute('data-phase', 'settled', { timeout: 20_000 });
  await expect(tour.getByText('칭찬 한 줄이 붉은 양털 한 올이 되었어요.')).toBeVisible();
  await tour.getByRole('button', { name: '1일째부터 이어서 보기' }).click();
  await expect(tour).toHaveAttribute('data-day', '3', { timeout: 20_000 });
  await tour.getByRole('button', { name: '멈추기' }).click();
  await days.fill('15');
  await expect(tour.getByText('칭찬을 남겼어요.')).toBeVisible();
  await expect(tour.getByText('한 올 한 올 모은 다정함이 붉은 양과 해가 되었어요.')).toBeVisible({ timeout: 30_000 });
  await tour.getByRole('button', { name: '다음 날' }).click();
  await expect(tour).toHaveAttribute('data-day', '16');
  await days.fill('31');
  await expect(tour.getByRole('button', { name: '다음 날' })).toBeDisabled();
  await tour.getByRole('button', { name: '닫기' }).click();
  await expect(page.locator('.home-artwork-stage canvas').first()).toBeVisible();
  await expect(page.getByText('9일의 칭찬')).toBeVisible(); // nothing was saved
});
