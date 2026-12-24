import { expect, test } from '@playwright/test';

import {
  cancelMembership,
  crm,
  join,
  PASSWORD,
  resetLink,
  signIn,
  signOut,
  uniqueEmail,
} from './helpers';

test('join: creates the CRM contact and opens the members area', async ({ page }) => {
  const email = uniqueEmail();
  await page.goto('/join?source=spring-webinar');
  await page.getByLabel('First name').fill('Ada');
  await page.getByLabel('Email', { exact: true }).fill(email.toUpperCase());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Join' }).click();

  await expect(page).toHaveURL('/members');
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole('link', { name: 'Member guide' }).click();
  await expect(page.getByText('Members-only guide')).toBeVisible();

  const { contacts } = await crm();
  expect(contacts.filter((contact) => contact.email === email)).toEqual([
    expect.objectContaining({
      firstName: 'Ada',
      firstTouchSource: 'spring-webinar',
      consent: 'granted',
      tags: ['member'],
    }),
  ]);
});

test('AC1: a missing email is refused with a message, and the CRM is not called', async ({
  page,
}) => {
  const before = await crm();
  await page.goto('/join');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).click();

  await expect(page.getByLabel('Email', { exact: true })).toHaveAccessibleDescription(
    'Email is required.',
  );
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
  expect((await crm()).calls).toBe(before.calls);
});

test('AC4: a member resets their password, signs in and reads gated content', async ({ page }) => {
  const email = uniqueEmail();
  const newPassword = 'a brand new passphrase';
  await join(page, email);
  await signOut(page);

  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toContainText('we have sent a link');

  await page.goto(await resetLink(email));
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('alert').first()).toContainText('at least 10 characters');
  await page.getByLabel('New password').fill(newPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('status')).toContainText('Your password has been changed.');

  await signIn(page, email, PASSWORD);
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await signIn(page, email, newPassword);
  await page.getByRole('link', { name: 'Member guide' }).click();
  await expect(page.getByText('Members-only guide')).toBeVisible();
});

test.describe('AC5: gated pages', () => {
  test('refuse a signed-out visitor, then open after signing in', async ({ page, request }) => {
    const email = uniqueEmail();
    await join(page, email);
    await signOut(page);

    // The raw response, as a crawler or curl would see it.
    const raw = await request.get('/members/member-guide', { maxRedirects: 0 });
    expect(raw.status()).toBe(307);
    expect(raw.headers().location).toBe('/sign-in?next=%2Fmembers%2Fmember-guide');
    expect(await raw.text()).not.toContain('Members-only');

    await page.goto('/members/member-guide');
    await expect(page).toHaveURL('/sign-in?next=%2Fmembers%2Fmember-guide');
    await expect(page.getByText('Please sign in to view this content.')).toBeVisible();

    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL('/members/member-guide');
    await expect(page.getByText('Members-only guide')).toBeVisible();
  });

  test('are not shown by the Back button after signing out', async ({ page }) => {
    await join(page, uniqueEmail());
    await page.getByRole('link', { name: 'Member guide' }).click();
    await expect(page.getByText('Members-only guide')).toBeVisible();
    await signOut(page);

    await page.goBack();

    await expect(page).toHaveURL(/\/sign-in\?next=/);
    await expect(page.getByText('Members-only guide')).toBeHidden();
  });

  test('refuse a signed-in visitor whose membership is not active', async ({ page }) => {
    const email = uniqueEmail();
    await join(page, email);
    await cancelMembership(email);

    await page.goto('/members/member-guide');

    await expect(page.getByRole('heading', { name: 'Membership required' })).toBeVisible();
    expect(await page.content()).not.toContain('Members-only');
  });
});

test('the browser only talks to its own origin', async ({ page, baseURL }) => {
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));

  await join(page, uniqueEmail());
  await signOut(page);

  expect([...origins]).toEqual([baseURL]);
  const [cookie] = await page.context().cookies();
  expect(cookie).toBeUndefined();
});
