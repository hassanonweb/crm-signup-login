import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ForgotPasswordForm } from '@/components/forgot-password-form';
import { ResetPasswordForm } from '@/components/reset-password-form';
import { SignInForm } from '@/components/sign-in-form';
import { SignOutButton } from '@/components/sign-out-button';
import { navigate } from '@/lib/navigate';

import { apiError, mockApi } from './mock-api';

vi.mock('@/lib/navigate', () => ({ navigate: vi.fn() }));

beforeEach(() => {
  vi.mocked(navigate).mockClear();
});

describe('SignInForm', () => {
  it('signs in and goes to the page that was asked for', async () => {
    const api = mockApi(200, { member: { email: 'a@x.com', membershipStatus: 'ACTIVE' } });
    render(<SignInForm next="/members/member-guide" />);

    await userEvent.type(screen.getByLabelText('Email'), 'a@x.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery{Enter}');

    expect(api.sent()).toEqual({
      path: '/api/auth/sign-in',
      body: { email: 'a@x.com', password: 'correct horse battery' },
    });
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/members/member-guide');
  });

  it("shows the API's message for wrong credentials and stays put", async () => {
    mockApi(401, apiError('INVALID_CREDENTIALS', 'Email or password is incorrect.'));
    render(<SignInForm next="/members" />);

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('ForgotPasswordForm', () => {
  it("replaces the form with the API's answer", async () => {
    const message = 'If an account exists for that email, we have sent a link.';
    const api = mockApi(202, { message });
    render(<ForgotPasswordForm />);

    await userEvent.type(screen.getByLabelText('Email'), 'a@x.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByRole('status')).toHaveTextContent(message);
    expect(api.sent()).toEqual({ path: '/api/auth/password-reset', body: { email: 'a@x.com' } });
  });
});

describe('ResetPasswordForm', () => {
  it('sends the token from the link with the new password', async () => {
    window.location.hash = '#token=abc-123_x';
    const api = mockApi(200, { message: 'Your password has been changed. Please sign in.' });
    render(<ResetPasswordForm />);

    await userEvent.type(screen.getByLabelText('New password'), 'a brand new passphrase');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(api.sent()).toEqual({
      path: '/api/auth/password-reset/confirm',
      body: { token: 'abc-123_x', password: 'a brand new passphrase' },
    });
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/sign-in?reset=done');
  });

  it('offers a new link when the token is used or expired', async () => {
    window.location.hash = '#token=used';
    mockApi(400, apiError('INVALID_RESET_TOKEN', 'This reset link is invalid or has expired.'));
    render(<ResetPasswordForm />);

    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired');
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument();
  });

  it('asks for the emailed link when there is no token', () => {
    render(<ResetPasswordForm />);

    expect(screen.getByRole('alert')).toHaveTextContent('needs the link from your reset email');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });
});

describe('SignOutButton', () => {
  it('signs out and leaves the page', async () => {
    const api = mockApi(204);
    render(<SignOutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(api.sent().path).toBe('/api/auth/sign-out');
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/');
  });

  it('says so when it fails, and does not pretend to be signed out', async () => {
    mockApi(500);
    render(<SignOutButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-out failed');
    expect(navigate).not.toHaveBeenCalled();
  });
});
