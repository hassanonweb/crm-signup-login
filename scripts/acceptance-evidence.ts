/**
 * Prints the "Test results" evidence in the README: npm run evidence
 *
 * Sends the same requests as the main test of each acceptance criterion, through the same app
 * and fakes (test/helpers), and prints what actually came back as Markdown. Each outcome is
 * asserted too, so a wrong result stops the script instead of being printed.
 */
import assert from 'node:assert/strict';

import { createInMemoryStore } from '../src/members/in-memory-store.js';
import { buildTestApp, GATED_URL, join, type TestApp } from '../test/helpers/test-app.js';

type Browser = ReturnType<TestApp['browser']>;

const lines: string[] = [];
const print = (...text: string[]) => lines.push(...text);

function start(id: string, givenWhen: string, then: string, expected: string): Promise<TestApp> {
  print(`### ${id}`, '', `- **Given / When:** ${givenWhen}`, `- **Then:** ${then}`);
  print(`- **Expected:** ${expected}`, '- **Actual:**', '', '```text');
  return buildTestApp(createInMemoryStore());
}

const end = () => print('```', '');

/** Sends one request and prints it with the real response. Secrets are replaced when printed. */
async function send(
  browser: Browser,
  method: 'GET' | 'POST',
  path: string,
  options: { body?: object; hide?: string; showHeader?: string } = {},
) {
  const { body, hide, showHeader } = options;
  const res = await (method === 'GET' ? browser.get(path) : browser.post(path).send(body));

  print(`> ${method} ${path}`);
  if (body) {
    const sent = JSON.stringify(body);
    print(`> ${hide ? sent.replace(hide, '<token from the email>') : sent}`);
  }
  print(`< ${res.status}`);
  if (showHeader) print(`< ${showHeader}: ${res.get(showHeader) ?? '(none)'}`);
  print(`< ${res.text}`, '');
  return res;
}

function printCrmCalls(t: TestApp): void {
  print(`CRM calls: ${t.crm.calls.length}`);
  for (const call of t.crm.calls) print(`  ${JSON.stringify(call)}`);
}

async function ac1(): Promise<void> {
  const t = await start(
    'AC1',
    'A submission is missing its email',
    "It is rejected with a message, and the CRM isn't called",
    '`422` with `Email is required.`, and zero CRM calls',
  );
  const res = await send(t.browser(), 'POST', '/api/capture', {
    body: { firstName: 'Ada', source: 'footer', consent: true },
  });
  printCrmCalls(t);
  print(`CRM contacts: ${t.crm.count()}`);
  end();

  assert.equal(res.status, 422);
  assert.match(res.text, /Email is required\./);
  assert.equal(t.crm.calls.length, 0);
  assert.equal(t.crm.count(), 0);
}

async function ac2(): Promise<void> {
  const t = await start(
    'AC2',
    'A@X.com is submitted for an existing a@x.com',
    'The contact is updated, and the count is unchanged',
    '`202`, one contact before and after, an update and no create',
  );
  const { id } = t.crm.seed({ email: 'a@x.com', firstName: 'Old', firstTouchSource: 'ads' });
  print(`CRM contacts before: ${t.crm.count()}`, `  ${JSON.stringify(t.crm.get(id))}`, '');
  const res = await send(t.browser(), 'POST', '/api/capture', {
    body: { email: '  A@X.com ', firstName: 'Ada', source: 'newsletter' },
  });
  printCrmCalls(t);
  print(`CRM contacts after: ${t.crm.count()}`, `  ${JSON.stringify(t.crm.get(id))}`);
  end();

  assert.equal(res.status, 202);
  assert.equal(t.crm.count(), 1);
  assert.deepEqual(
    t.crm.calls.map((call) => call.method),
    ['findContactByEmail', 'updateContact'],
  );
  assert.equal(t.crm.get(id)?.firstName, 'Ada');
}

async function ac3(): Promise<void> {
  const t = await start(
    'AC3',
    'A contact who withdrew consent resubmits with consent ticked',
    'Consent stays withdrawn',
    '`202`, stored consent is still `withdrawn`, and the update sent no `consent` field',
  );
  const { id } = t.crm.seed({ email: 'a@x.com', consent: 'withdrawn' });
  print('CRM contact before:', `  ${JSON.stringify(t.crm.get(id))}`, '');
  const res = await send(t.browser(), 'POST', '/api/capture', {
    body: { email: 'a@x.com', consent: true, source: 'webinar' },
  });
  printCrmCalls(t);
  print('CRM contact after:', `  ${JSON.stringify(t.crm.get(id))}`);
  end();

  assert.equal(res.status, 202);
  assert.equal(t.crm.get(id)?.consent, 'withdrawn');
  const update = t.crm.calls.find((call) => call.method === 'updateContact');
  assert.ok(update && !('consent' in update.write));
}

async function ac4(): Promise<void> {
  const t = await start(
    'AC4',
    'A member resets their password and signs in',
    'Access to gated content works',
    '`202`, `200`, `200`, then `200` with the gated content',
  );
  await join(t, { email: 'member@x.com' });

  const browser = t.browser();
  const password = 'a brand new passphrase';
  const requested = await send(browser, 'POST', '/api/auth/password-reset', {
    body: { email: 'Member@X.com' },
  });
  const token = t.mailer.lastTo('member@x.com')?.token;
  assert.ok(token);
  const confirmed = await send(browser, 'POST', '/api/auth/password-reset/confirm', {
    body: { token, password },
    hide: token,
  });
  const signedIn = await send(browser, 'POST', '/api/auth/sign-in', {
    body: { email: 'member@x.com', password },
  });
  const content = await send(browser, 'GET', GATED_URL);
  lines.pop(); // the blank line after the last response
  end();

  assert.deepEqual(
    [requested, confirmed, signedIn, content].map((res) => res.status),
    [202, 200, 200, 200],
  );
  assert.match(content.text, /Member guide/);
}

async function ac5(): Promise<void> {
  const t = await start(
    'AC5',
    'A signed-out visitor opens a gated content URL',
    'Access is refused',
    '`401`, no gated content in the body, and the response is not cacheable',
  );
  const res = await send(t.browser(), 'GET', GATED_URL, { showHeader: 'Cache-Control' });
  lines.pop();
  end();

  assert.equal(res.status, 401);
  assert.doesNotMatch(res.text, /Members-only/);
  assert.equal(res.get('Cache-Control'), 'private, no-store');
}

for (const run of [ac1, ac2, ac3, ac4, ac5]) await run();
process.stdout.write(`${lines.join('\n').trimEnd()}\n`);
