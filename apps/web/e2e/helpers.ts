import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

import { CONTROL_URL } from './urls';

export const PASSWORD = 'correct horse battery';
export const uniqueEmail = () => `${randomUUID()}@x.com`;

export async function join(page: Page, email: string): Promise<void> {
  await page.goto('/join');
  await page.getByLabel('First name').fill('Ada');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByRole('heading', { name: 'Members area' })).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
}

async function control(path: string, params: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(`${CONTROL_URL}${path}?${new URLSearchParams(params).toString()}`, {
    method: 'POST',
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

export interface Contact {
  email: string;
  firstName?: string;
  firstTouchSource?: string;
  consent: string;
  tags: string[];
}

/** What the CRM fake has stored and how often it was called. */
export const crm = () => control('/crm') as Promise<{ calls: number; contacts: Contact[] }>;

/** The path and token of the latest reset link emailed to this address. */
export async function resetLink(email: string): Promise<string> {
  const { resetUrl } = (await control('/last-reset-mail', { email })) as { resetUrl: string };
  const { pathname, hash } = new URL(resetUrl);
  return pathname + hash;
}

export const cancelMembership = (email: string) => control('/cancel-membership', { email });
