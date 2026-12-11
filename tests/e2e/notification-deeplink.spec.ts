import { test, expect } from '@playwright/test';

test('writer route from Toss notification opens existing writer and back returns home',async({page})=>{
  await page.goto('/write');
  // In the browser preview, Environment.initialURL can be unavailable; /write is the documented fallback.
  const writer=page.getByRole('textbox',{name:'나에게 남길 칭찬'});
  await expect(writer).toBeVisible({timeout:20000});
  await expect(writer).toHaveValue('');
  await page.getByRole('button',{name:'뒤로가기'}).click();
  await expect(writer).not.toBeVisible();
  await expect(page.locator('.home-integrated')).toBeVisible();
});

test('an ordinary app launch still opens home',async({page})=>{
  await page.goto('/');
  await expect(page.locator('.home-integrated')).toBeVisible();
  await expect(page.getByRole('textbox',{name:'나에게 남길 칭찬'})).toHaveCount(0);
});
