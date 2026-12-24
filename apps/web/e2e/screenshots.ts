import { expect, test } from '@playwright/test';

import { join, signOut } from './helpers';

/** Regenerates the images in the README: npm run screenshots -w apps/web */
test('README screenshots', async ({ page }) => {
  const capture = (name: string) =>
    page.screenshot({
      path: `../../docs/screenshots/${name}.png`,
      animations: 'disabled',
      fullPage: true,
    });

  await page.goto('/join');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('Email is required.').first()).toBeVisible();
  await capture('join-validation');

  await join(page, 'ada@example.com');
  await capture('members');
  await page.getByRole('link', { name: 'Member guide' }).click();
  await expect(page.getByRole('heading', { name: 'Member guide' })).toBeVisible();
  await capture('member-content');

  await signOut(page);
  await page.goto('/members/member-guide');
  await capture('signed-out');
  await page.goto('/reset-password#token=example');
  await capture('reset-password');
});
