/**
 * The real API on a port, with the same fakes the API tests use, for the browser tests in
 * apps/web/e2e. A second port lets those tests read the CRM fake and the outbox, and cancel a
 * membership, which nothing in the real API can do. Never part of the build.
 */
import { createServer } from 'node:http';

import { createInMemoryStore } from '../src/members/in-memory-store.js';

import { buildTestApp } from './helpers/test-app.js';

const { app, crm, mailer, store } = await buildTestApp(createInMemoryStore());

async function control(path: string, email: string): Promise<unknown> {
  switch (path) {
    case '/health':
      return { status: 'ok' };
    case '/crm':
      return { calls: crm.calls.length, contacts: crm.all() };
    case '/last-reset-mail':
      return mailer.lastTo(email);
    case '/cancel-membership': {
      const member = await store.members.findByEmail(email);
      if (member) await store.members.updateMembershipStatus(member.id, 'CANCELLED');
      return member && { email };
    }
    default:
      return undefined;
  }
}

app.listen(Number(process.env.API_PORT ?? 4100));
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  void control(url.pathname, url.searchParams.get('email') ?? '').then((result) => {
    res.writeHead(result ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result ?? null));
  });
}).listen(Number(process.env.CONTROL_PORT ?? 4101));
