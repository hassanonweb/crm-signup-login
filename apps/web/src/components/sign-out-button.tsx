'use client';

import { useState } from 'react';

import { postJson } from '@/lib/api-client';
import { navigate } from '@/lib/navigate';

export function SignOutButton() {
  const [failed, setFailed] = useState(false);

  async function signOut(): Promise<void> {
    const result = await postJson('/api/auth/sign-out');
    if (result.ok) navigate('/');
    else setFailed(true);
  }

  return (
    <>
      {failed && <span role="alert">Sign-out failed. Please try again.</span>}
      <button type="button" className="link-button" onClick={() => void signOut()}>
        Sign out
      </button>
    </>
  );
}
