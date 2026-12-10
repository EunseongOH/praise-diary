import { test, expect } from '@playwright/test';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const fixture = {
  entries: [{ id: 'setting-test', entryDate: today, createdAt: today + 'T00:00:00Z', body: '칭찬 기록' }],
  reflections: [], ideas: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion: true,
};

async function openSettings(page: import('@playwright/test').Page) {
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(data => sessionStorage.setItem('praise-diary:prototype:v1', JSON.stringify(data)), fixture);
  await page.goto('/');
  await page.getByRole('button', { name: '설정', exact: true }).click();
}

for (const width of [320, 390, 430]) {
  test('settings are grouped, usable and stable at ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await openSettings(page);
    await expect(page.locator('.settings-section')).toHaveCount(3);
    await expect(page.getByRole('heading', { name: '기록과 사용 환경' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '내 기록' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '서비스' })).toBeVisible();
    await expect(page.getByText('알림 기능은 앱인토스 정책 확인')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '문의하기', exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('settings-' + width + '.png'), fullPage: true });

    for (const row of await page.locator('.setting-row,.setting-switch-row').all()) {
      const geometry = await row.evaluate(el => ({
        height: el.getBoundingClientRect().height,
        gap: getComputedStyle(el).gap,
        padding: getComputedStyle(el).paddingLeft,
      }));
      expect(geometry.height).toBeGreaterThanOrEqual(48);
      expect(geometry.gap).toBe('8px');
      expect(geometry.padding).toBe('12px');
    }

    const toggle = page.getByRole('switch', { name: '작품 움직임 줄이기' });
    await expect(toggle).toBeChecked();
    expect(await page.evaluate(() => document.body.classList.contains('reduce-motion'))).toBe(false);
    await page.locator('.setting-switch-row').click();
    await expect(toggle).not.toBeChecked();
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked();
    expect(await page.locator('.setting-switch-row').evaluate(el => getComputedStyle(el).outlineWidth)).toBe('2px');

    await page.getByRole('button', { name: '하루가 바뀌는 시간' }).click();
    await expect(page.getByRole('heading', { name: '하루를 언제 마무리할까요?' })).toBeVisible();
    await expect(page.getByRole('radio', { name: '자정 (오전 12:00)' })).toBeChecked();
    const three = page.getByRole('radio', { name: '오전 3:00' });
    await three.check();
    await expect(three).toBeChecked();
    // Selecting alone never mutates saved settings, even after leaving.
    await expect(page.getByRole('button', { name: '저장하기' })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('praise-diary:prototype:v1')!).boundaryHour)).toBe(0);
    await page.getByRole('button', { name: '취소' }).click();
    await expect(page.locator('.setting-row__value').first()).toContainText('자정');
    await page.getByRole('button', { name: '하루가 바뀌는 시간' }).click();
    await expect(page.getByRole('radio', { name: '자정 (오전 12:00)' })).toBeChecked();
    await expect(page.getByRole('button', { name: '저장하기' })).toBeDisabled();
    await three.check();
    await page.getByRole('button', { name: '저장하기' }).click();
    await expect(page.locator('.setting-row__value').first()).toContainText('오전 3:00');
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('praise-diary:prototype:v1')!).boundaryHour)).toBe(3);

    await page.getByRole('button', { name: '기록 관리', exact: true }).click();
    await expect(page.getByRole('heading', { name: '데이터와 계정' })).toBeVisible();
    await expect(page.getByText('저장된 칭찬일기')).toBeVisible();
    await page.getByRole('button', { name: '모든 칭찬일기 삭제', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: '취소' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width === 320) {
      await page.evaluate(() => document.documentElement.style.fontSize = '200%');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      await expect(page.getByRole('button', { name: '모든 칭찬일기 삭제', exact: true })).toBeVisible();
    }
  });
}

test('failed local preference saves retain original values and display persistent errors', async ({ page }) => {
  await openSettings(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new Error('simulated storage failure'); };
  });
  const toggle = page.getByRole('switch', { name: '작품 움직임 줄이기' });
  await expect(toggle).toBeChecked();
  await page.locator('.setting-switch-row').click();
  await expect(toggle).toBeChecked();
  await expect(page.locator('.settings-feedback--error')).toContainText('변경하지 못했어요');

  await page.getByRole('button', { name: '하루가 바뀌는 시간' }).click();
  await page.getByRole('radio', { name: '오전 1:00' }).check();
  await expect(page.getByRole('radio', { name: '오전 1:00' })).toBeChecked();
  await page.getByRole('button', { name: '저장하기' }).click();
  await expect(page.getByRole('alert')).toContainText('저장하지 못했어요');
  await expect(page.getByRole('radio', { name: '오전 1:00' })).toBeChecked();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(page.locator('.setting-row__value').first()).toContainText('자정');
});

test('settings inquiry replaces the usage guide and is not falsely sent in sandbox', async ({ page }) => {
  await openSettings(page);
  await expect(page.getByRole('button', { name: '이용 안내', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '문의하기', exact: true }).click();
  await expect(page.getByRole('heading', { name: '문의하기' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '문의 내용' })).toBeVisible();
  await expect(page.getByRole('button', { name: '문의 보내기' })).toBeDisabled();
  await expect(page.getByText('테스트 화면에서는 문의가 실제로 접수되지 않아요.')).toBeVisible();
});

test('back without saving discards selection even after changing it twice', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('button', { name: '하루가 바뀌는 시간' }).click();
  await page.getByRole('radio', { name: '오전 2:00' }).check();
  await page.getByRole('radio', { name: '오전 4:00' }).check();
  await expect(page.getByRole('button', { name: '저장하기' })).toBeEnabled();
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await expect(page.locator('.setting-row__value').first()).toContainText('자정');
  await page.getByRole('button', { name: '하루가 바뀌는 시간' }).click();
  await expect(page.getByRole('radio', { name: '자정 (오전 12:00)' })).toBeChecked();
  await expect(page.getByRole('button', { name: '저장하기' })).toBeDisabled();
});

test('settings footer stays readable, links work and no placeholder is misrepresented', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openSettings(page);
  const footer = page.locator('.settings-service-footer');
  await expect(footer).toBeVisible();
  await expect(footer.getByText('다정록', { exact: true })).toBeVisible();
  await expect(footer.getByText('운영자 오은성')).toBeVisible();
  await expect(footer.getByText("서비스 관련 질문은 설정의 '문의하기'에서 남길 수 있어요.")).toBeVisible();
  const terms = footer.getByRole('button', { name: '이용약관', exact: true });
  const privacy = footer.getByRole('button', { name: '개인정보 처리방침', exact: true });
  for (const link of [terms, privacy]) {
    const height = await link.evaluate(el => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  // Browser focus-visible is keyboard-modality dependent; programmatic .focus() is not equivalent to Tab.
  await privacy.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(privacy).toBeFocused();
  await expect(privacy).toHaveCSS('outline-style', 'solid');
  await privacy.click();
  await expect(page.getByRole('heading', { name: '개인정보 처리방침', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await terms.click();
  await expect(page.getByRole('heading', { name: '이용약관', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(footer).toBeVisible();
});

test('terms and privacy contact controls navigate straight to the in-app inquiry', async ({ page }) => {
  await openSettings(page);
  const links = page.locator('footer.settings-service-footer');
  for (const kind of ['이용약관', '개인정보 처리방침']) {
    await links.getByRole('button', { name: kind, exact: true }).click();
    await expect(page.getByRole('heading', { name: kind, exact: true })).toBeVisible();
   // The complete in-app document is the only legal view: no external browser trap.
   await expect(page.getByRole('link', { name: '웹에서 전문 보기' })).toHaveCount(0);
    await page.getByRole('button', { name: '문의하기로 이동' }).first().click();
    await expect(page.getByRole('heading', { name: '문의하기' })).toBeVisible();
    await page.getByRole('button', { name: '뒤로가기' }).click();
    await page.getByRole('button', { name: '뒤로가기' }).click();
  }
});
