import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JoinForm } from '@/components/join-form';
import { navigate } from '@/lib/navigate';

import { apiError, mockApi } from './mock-api';

vi.mock('@/lib/navigate', () => ({ navigate: vi.fn() }));

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Join' }));

describe('JoinForm', () => {
  beforeEach(() => {
    vi.mocked(navigate).mockClear();
  });

  it('sends the form to the capture endpoint, then opens the members area', async () => {
    const api = mockApi(201, { message: 'Welcome! Your membership is active.' });
    render(<JoinForm />);

    await userEvent.type(screen.getByLabelText('First name'), 'Ada');
    await userEvent.type(screen.getByLabelText('Last name'), 'Lovelace');
    await userEvent.type(screen.getByLabelText('Email'), 'Ada@X.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse battery');
    await userEvent.selectOptions(screen.getByLabelText('How did you hear about us?'), 'friend');
    await userEvent.click(screen.getByRole('checkbox'));
    await submit();

    expect(api.sent()).toEqual({
      path: '/api/capture',
      body: {
        email: 'Ada@X.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        password: 'correct horse battery',
        source: 'friend',
        consent: true,
      },
    });
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/members');
  });

  it("AC1: shows the API's message on the email field and moves focus there", async () => {
    mockApi(
      422,
      apiError('VALIDATION_FAILED', 'Email is required.', { email: 'Email is required.' }),
    );
    render(<JoinForm />);

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is required.');
    const email = screen.getByLabelText('Email');
    expect(email).toBeInvalid();
    expect(email).toHaveAccessibleDescription('Email is required.');
    expect(email).toHaveFocus();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves consent unticked, and sends it as false', async () => {
    const api = mockApi(201);
    render(<JoinForm />);

    expect(screen.getByRole('checkbox')).not.toBeChecked();
    await submit();

    expect(api.sent().body).toMatchObject({ consent: false });
  });

  it('keeps the source from a campaign link', async () => {
    const api = mockApi(201);
    render(<JoinForm campaign="spring-webinar" />);

    await submit();

    expect(api.sent().body).toMatchObject({ source: 'spring-webinar' });
  });

  it('offers sign-in and reset when the account already exists', async () => {
    mockApi(409, apiError('CONFLICT', 'An account already exists for this email.'));
    render(<JoinForm />);

    await submit();

    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
    expect(screen.getByRole('link', { name: 'reset your password' })).toBeInTheDocument();
  });

  it('keeps what was typed and explains when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<JoinForm />);

    await userEvent.type(screen.getByLabelText('Email'), 'a@x.com');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't reach the server.");
    expect(screen.getByLabelText('Email')).toHaveValue('a@x.com');
    expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();
  });

  it('sends only one request when the button is clicked twice', async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal('fetch', fetchMock);
    render(<JoinForm />);

    await submit();
    const button = screen.getByRole('button', { name: 'Please wait…' });
    expect(button).toBeDisabled();
    await userEvent.click(button);

    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
