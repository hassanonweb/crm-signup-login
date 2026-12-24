# CRM-backed signup and login

[![CI](https://github.com/hassanonweb/crm-signup-login/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hassanonweb/crm-signup-login/actions/workflows/ci.yml)

A NestJS API. Website forms post to one server endpoint, which validates the submission and writes
it to **GoHighLevel**, the system of record for contacts. Joining also creates a member account,
and members sign in to read gated content.

- **Capture:** `POST /api/capture` validates, then creates or updates the GoHighLevel contact.
  The CRM token never leaves the server.
- **No duplicates:** emails are trimmed and lowercased before every lookup and write, so
  `A@X.com` updates the existing `a@x.com` contact.
- **Protected fields:** first-touch source and a consent withdrawal are never overwritten.
- **Login and gating:** sign-in, sign-out and password reset. Gated content returns `401` when
  signed out and `403` without an active membership.

## Quick start

Requirements: Node 22+, and Docker for Postgres (or any Postgres 14+).

```bash
cp .env.example .env
docker compose up -d postgres
npm install           # also generates the Prisma client
npm run db:deploy     # applies migrations
npm run dev           # http://localhost:3000
```

To try it with no GoHighLevel account and no database, set `CRM_DRIVER=memory` and
`STORE_DRIVER=memory` in `.env`. Contacts and members then live in memory, and reset links are
printed to the server log.

```bash
npm run check          # lint + format check + typecheck + tests, the same gates CI runs
npm test               # tests only (in-memory store)
DATABASE_URL=... npm test   # tests again against Postgres as well
npm run test:coverage
```

## Acceptance criteria

Each criterion is a `describe` block named after it in
[`test/acceptance/acceptance.test.ts`](test/acceptance/acceptance.test.ts). The tests drive the
real NestJS app over HTTP with an in-memory GoHighLevel fake. When `DATABASE_URL` is set (always
in CI), the whole file runs a second time against Postgres.

| #   | Criterion                                                            | What the test checks                                                                                                                                                 |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1 | A submission missing its email is rejected and the CRM is not called | `422` with `"Email is required."`, and the CRM fake recorded zero calls. Also empty, whitespace-only and non-string emails.                                          |
| AC2 | `A@X.com` for an existing `a@x.com` updates, count unchanged         | One contact before and after, no create call, lookup used `a@x.com`. Also two simultaneous submissions, and joining an existing contact.                             |
| AC3 | A withdrawn contact resubmits with consent ticked                    | Consent is still `withdrawn`, and the update sent to the CRM had no consent field at all. Also for HTML form `consent=on` and on join.                               |
| AC4 | A member resets their password and signs in                          | Full flow through the emailed token, then `200` on gated content. Also: old password rejected, link single-use, old sessions revoked.                                |
| AC5 | A signed-out visitor opens a gated URL                               | `401` with no content in the body and `Cache-Control: private, no-store`. Also after sign-out, with forged or expired cookies, and `403` for a cancelled membership. |

Around them: unit tests for normalisation, validation and the contact write policy, the
GoHighLevel client against a mocked `fetch` (request shapes, retries, no token in errors), the
password hasher and tokens, config validation, and a storage contract suite that holds the
in-memory and Postgres stores to the same behaviour.

## Test results

Real output, captured on Node 22 with the in-memory store. `npm run evidence`
([`scripts/acceptance-evidence.ts`](scripts/acceptance-evidence.ts)) sends the same requests as the
main test for each criterion, through the same app and CRM fake, and prints what came back. `>` is
the request and `<` is the response. Contact ids are random, so they differ on each run. In AC4 the
member has already joined, and the one-time reset token is replaced with a placeholder.

### AC1

- **Given / When:** A submission is missing its email
- **Then:** It is rejected with a message, and the CRM isn't called
- **Expected:** `422` with `Email is required.`, and zero CRM calls
- **Actual:**

```text
> POST /api/capture
> {"firstName":"Ada","source":"footer","consent":true}
< 422
< {"error":{"code":"VALIDATION_FAILED","message":"Email is required.","fields":{"email":"Email is required."}}}

CRM calls: 0
CRM contacts: 0
```

### AC2

- **Given / When:** A@X.com is submitted for an existing a@x.com
- **Then:** The contact is updated, and the count is unchanged
- **Expected:** `202`, one contact before and after, an update and no create
- **Actual:**

```text
CRM contacts before: 1
  {"id":"bff80c98-0d59-4dbb-9b6b-e75381184dd0","consent":"unknown","tags":[],"email":"a@x.com","firstName":"Old","firstTouchSource":"ads"}

> POST /api/capture
> {"email":"  A@X.com ","firstName":"Ada","source":"newsletter"}
< 202
< {"message":"Thanks, we have your details."}

CRM calls: 2
  {"method":"findContactByEmail","email":"a@x.com"}
  {"method":"updateContact","id":"bff80c98-0d59-4dbb-9b6b-e75381184dd0","write":{"email":"a@x.com","lastTouchSource":"newsletter","firstName":"Ada"}}
CRM contacts after: 1
  {"id":"bff80c98-0d59-4dbb-9b6b-e75381184dd0","consent":"unknown","tags":[],"email":"a@x.com","firstName":"Ada","firstTouchSource":"ads","lastTouchSource":"newsletter"}
```

### AC3

- **Given / When:** A contact who withdrew consent resubmits with consent ticked
- **Then:** Consent stays withdrawn
- **Expected:** `202`, stored consent is still `withdrawn`, and the update sent no `consent` field
- **Actual:**

```text
CRM contact before:
  {"id":"73dc714b-bed7-43dc-aa4a-805552b06310","consent":"withdrawn","tags":[],"email":"a@x.com"}

> POST /api/capture
> {"email":"a@x.com","consent":true,"source":"webinar"}
< 202
< {"message":"Thanks, we have your details."}

CRM calls: 2
  {"method":"findContactByEmail","email":"a@x.com"}
  {"method":"updateContact","id":"73dc714b-bed7-43dc-aa4a-805552b06310","write":{"email":"a@x.com","lastTouchSource":"webinar","firstTouchSource":"webinar"}}
CRM contact after:
  {"id":"73dc714b-bed7-43dc-aa4a-805552b06310","consent":"withdrawn","tags":[],"email":"a@x.com","lastTouchSource":"webinar","firstTouchSource":"webinar"}
```

### AC4

- **Given / When:** A member resets their password and signs in
- **Then:** Access to gated content works
- **Expected:** `202`, `200`, `200`, then `200` with the gated content
- **Actual:**

```text
> POST /api/auth/password-reset
> {"email":"Member@X.com"}
< 202
< {"message":"If an account exists for that email, we have sent a link to reset the password."}

> POST /api/auth/password-reset/confirm
> {"token":"<token from the email>","password":"a brand new passphrase"}
< 200
< {"message":"Your password has been changed. Please sign in."}

> POST /api/auth/sign-in
> {"email":"member@x.com","password":"a brand new passphrase"}
< 200
< {"member":{"email":"member@x.com","membershipStatus":"ACTIVE"}}

> GET /api/members/content/member-guide
< 200
< {"item":{"slug":"member-guide","title":"Member guide","body":"Members-only guide to getting the most out of your membership.","access":"members"}}
```

### AC5

- **Given / When:** A signed-out visitor opens a gated content URL
- **Then:** Access is refused
- **Expected:** `401`, no gated content in the body, and the response is not cacheable
- **Actual:**

```text
> GET /api/members/content/member-guide
< 401
< Cache-Control: private, no-store
< {"error":{"code":"AUTHENTICATION_REQUIRED","message":"Please sign in to view this content."}}
```

### Test run

`npx vitest run --reporter=verbose test/acceptance/acceptance.test.ts`

```text
RUN  v5.1.2 D:/assessment/crm-assessment

 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > is rejected with a message, and the CRM is not called 233ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats an empty email the same way 24ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats a whitespace-only email the same way 21ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats an email of the wrong type the same way 15ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > also stops a join submission before it reaches the CRM or creates an account 26ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > updates the existing contact and leaves the count unchanged 20ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > looks the contact up by the normalised email 16ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > creates exactly one contact when the same new email arrives twice at once 30ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > links a joining member to the existing contact instead of creating one 29ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn 14ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn when the box arrives from an HTML form as "on" 15ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn when the contact joins as a member 17ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > never overwrites the first-touch source either 12ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > can open gated content 50ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > no longer accepts the old password, and the reset link only works once 50ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > signs the member out of sessions opened before the reset 40ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused 12ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused after signing out 31ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused for every gated URL, including ones that do not exist 17ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused with a forged or expired session cookie 31ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > refuses a signed-in account whose membership is not active 23ms

 Test Files  1 passed (1)
      Tests  21 passed (21)
   Start at  21:34:31
   Duration  2.45s (import 56%, tests 35%, transform 9%)
```

Whole suite, `npm test`:

```text
 Test Files  9 passed (9)
      Tests  110 passed (110)
```

CI also runs the storage-backed tests against Postgres, so its total is higher.

## How duplicates are matched

1. **One normalisation rule, in one place.** [`normaliseEmail`](src/domain/email.ts) trims and
   lowercases. The submission schema applies it before anything else, so every later step (CRM
   lookup, CRM write, member account, sign-in, reset) sees the same key. It deliberately does not
   strip Gmail dots or `+tags`, because those are different mailboxes at most providers.
2. **Look up, then decide.** The capture service asks GoHighLevel for the contact with
   `GET /contacts/search/duplicate?locationId=…&email=…`. If one exists it is updated with
   `PUT /contacts/{id}`; otherwise it is created.
3. **Creates go through upsert.** New contacts use `POST /contacts/upsert`, so if another server
   created the same email a moment earlier, GoHighLevel merges instead of duplicating.
4. **No racing with yourself.** Within one process, submissions for the same email run one after
   another ([`KeyedLock`](src/lib/keyed-lock.ts)), so a double-clicked button cannot create two
   contacts. Across several servers, step 3 is the backstop.
5. **The fake does not help.** The in-memory CRM matches emails byte for byte, so the AC2 test
   only passes because our code normalised the email, not because the fake was lenient.

Member accounts use the same normalised email with a unique index in Postgres, so the database
itself refuses a second account for the same person.

## Data model

GoHighLevel owns everything about the person as a contact. Postgres owns only what must never live
in a CRM: password hashes and session state.

### GoHighLevel contact

| Field                            | Where in GoHighLevel                   | Rule                                                                                                                                      |
| -------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `email`                          | built-in                               | Normalised. The match key.                                                                                                                |
| `firstName`, `lastName`, `phone` | built-in                               | Updated only when the form sends a value, so a short form never blanks out a longer one.                                                  |
| first-touch source               | custom field + built-in `source`       | **Protected.** Written only while empty. `source` is set on create only.                                                                  |
| last-touch source                | custom field                           | Updated on every submission.                                                                                                              |
| consent status                   | custom field (`granted` / `withdrawn`) | **Protected.** A ticked box can grant; nothing a form sends can undo `withdrawn`. Do Not Disturb on the contact also counts as withdrawn. |
| `member` tag                     | tags                                   | Added on join through `POST /contacts/{id}/tags`, which adds without replacing other tags.                                                |

Withdrawals come from the CRM side (an unsubscribe, a GoHighLevel workflow, or staff), never from
a form. An unticked consent box means "no change", not "withdraw", because forms often leave the
box out entirely.

The protection lives in one pure function, [`planContactWrite`](src/domain/contact-policy.ts).
It decides what may be sent, and a protected field is protected by never being sent. GoHighLevel's
PUT overwrites whatever it receives, and the in-memory fake behaves the same way, so the tests
would catch a protected field slipping through.

### Postgres (Prisma)

```
members                       sessions                      password_reset_tokens
-----------------------       -----------------------       -----------------------
id              PK            id           PK               id           PK
email           UNIQUE        token_hash   UNIQUE           token_hash   UNIQUE
password_hash                 member_id    FK -> members    member_id    FK -> members
crm_contact_id  INDEX         expires_at                    expires_at
membership_status             created_at                    used_at      (null = unused)
created_at, updated_at                                      created_at
```

- `membership_status` is `ACTIVE` on join. Anything else (for example `CANCELLED` after a lapsed
  payment) is refused at the gate with `403`.
- Sessions and reset tokens store only a SHA-256 of the random token, so a database leak gives no
  usable session or reset link.
- Deleting a member cascades to their sessions and reset tokens.

## API

| Method | Path                               | Body                                                                             | Result                                                                                                                                                          |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/capture`                     | `email`, `firstName?`, `lastName?`, `phone?`, `source?`, `consent?`, `password?` | `202` for a lead. `201` and a session cookie when `password` is present (join). `409` if the account exists. `422` on validation. `502` if GoHighLevel is down. |
| POST   | `/api/auth/sign-in`                | `email`, `password`                                                              | `200` and a session cookie, or `401`                                                                                                                            |
| POST   | `/api/auth/sign-out`               |                                                                                  | `204`, session deleted                                                                                                                                          |
| GET    | `/api/auth/me`                     |                                                                                  | `200` with the member, or `401`                                                                                                                                 |
| POST   | `/api/auth/password-reset`         | `email`                                                                          | Always `202`                                                                                                                                                    |
| POST   | `/api/auth/password-reset/confirm` | `token`, `password`                                                              | `200`, or `400` for a bad, used or expired token                                                                                                                |
| GET    | `/api/content/:slug`               |                                                                                  | Public content                                                                                                                                                  |
| GET    | `/api/members/content[/:slug]`     |                                                                                  | Gated content. `401` signed out, `403` without membership                                                                                                       |
| GET    | `/health`                          |                                                                                  | `200`                                                                                                                                                           |

The capture endpoint accepts JSON and plain HTML form posts (`application/x-www-form-urlencoded`,
where a ticked checkbox arrives as `on`). Errors always have the shape
`{ "error": { "code", "message", "fields"? } }`, so a form can show the message next to the field.

```bash
# Join, then read gated content with the cookie
curl -c jar -H 'content-type: application/json' \
  -d '{"email":"Ada@Example.com","password":"correct horse battery","consent":true,"source":"join-page"}' \
  localhost:3000/api/capture
curl -b jar localhost:3000/api/members/content/member-guide
```

## Design decisions

**Stack.** NestJS 12 on Node 22 with TypeScript, Prisma and Postgres, Zod for validation, Vitest
and Supertest for tests. Nest runs on its default Express adapter. The task is an API with a
security boundary and no pages, which suits Nest: the gate is a guard, validation is a pipe, and
every error response comes from one exception filter.

**Modules and ports.** Each feature is a module (`auth`, `capture`, `content`) and so is each
outside dependency (`crm`, `members`, `mail`). Services ask for a small interface by injection
token, such as `CrmClient`, not for GoHighLevel. [`CrmModule`](src/crm/crm.module.ts) picks
[`GoHighLevelClient`](src/crm/gohighlevel/client.ts) or, for credential-free local runs,
[`InMemoryCrm`](src/crm/in-memory-crm.ts). Storage works the same way (`Store`, with Prisma and
in-memory versions). [`AppModule.register(config)`](src/app.module.ts) takes its config as an
argument and never reads the environment, so the tests run the real app and swap in fakes with
`overrideProvider`. The business rules in `domain/` do not import Nest at all.

**The gate.** [`ActiveMemberGuard`](src/auth/member.guards.ts) covers the whole members' content
controller. It marks the response private before deciding, then refuses with `401` or `403` before
any content is looked up.

**Order of operations on capture.** Validate, then write the CRM, then create the member. Nothing
invalid reaches the CRM (AC1), and an account is never created for a contact the CRM does not have.
If GoHighLevel is down, the form gets a `502` with a retry message and no account is created.

**GoHighLevel client.** API v2 with a Private Integration token and the `Version` header. Each call
has a timeout. `429` and `5xx` responses and network errors are retried with exponential backoff,
honouring `Retry-After`; other `4xx` responses fail at once. Errors carry the upstream status but
never the token or the request and response bodies.

**Auth.**

- Passwords are hashed with scrypt from Node's standard library (no native build step). Hashes record
  their own cost parameters, so the cost can be raised later without breaking old passwords.
- Sessions are opaque random tokens in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` with the
  `__Host-` prefix in production. Server-side sessions, rather than JWTs, make sign-out and "sign
  out everywhere after a reset" immediate.
- Password reset never reveals whether an email has an account. Tokens last 30 minutes, work once
  (an atomic conditional update in Postgres), and a successful reset revokes every session and
  every other reset link. The token sits in the URL fragment so it stays out of server logs.
- Sign-in answers the same for an unknown email and a wrong password, and runs a hash comparison
  in both cases so timing does not tell them apart.
- Capture, sign-in and reset are rate limited per IP. CORS allows only the configured site origins,
  and only on the capture endpoint. Helmet sets the usual security headers.

**Configuration** is validated once at startup with Zod. Missing GoHighLevel settings are all listed
together, and unsafe production settings (in-memory drivers, insecure cookies) stop the server
from starting.

## GoHighLevel setup

1. In the sub-account, create three custom contact fields: **First touch source** (text),
   **Last touch source** (text) and **Consent status** (text, or single option with `granted` and
   `withdrawn`). Put their ids in the `GHL_FIELD_*` variables.
2. Create a Private Integration with the `contacts.readonly` and `contacts.write` scopes and put the
   token in `GHL_API_TOKEN`, with the sub-account id in `GHL_LOCATION_ID`.
3. Optionally, add a workflow that sets **Consent status** to `withdrawn` when a contact
   unsubscribes. Do Not Disturb is already read as a withdrawal either way.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and every pull
request:

- **quality:** ESLint (type-aware rules), Prettier check, `tsc --noEmit` and a production build.
- **test:** starts Postgres 16, applies the migrations, checks the Prisma schema and migrations
  agree, then runs the full suite with coverage on both stores and uploads the report.

The test helpers refuse to run in CI without `DATABASE_URL`, so the Postgres half of the suite
cannot be skipped by accident. Dependabot keeps npm packages and Actions up to date.

## Project layout

```
src/
  main.ts                entry point: config, startup, graceful shutdown
  app.module.ts          root module
  app.setup.ts           app-wide middleware, shared by main.ts and the tests
  config/env.ts          validated environment
  common/                injection tokens, error filter, Zod pipe, rate limits, request log
  domain/                pure rules: email normalisation, submission schema, contact write policy, errors
  capture/               capture controller and service (validate -> CRM -> member)
  auth/                  auth controller and service, member guards, session cookie, scrypt hasher, tokens
  content/               public and members-only controllers, static content catalog
  crm/                   CrmClient port, GoHighLevel v2 client and mapper, in-memory fake
  members/               Store port, Prisma and in-memory stores
  mail/                  Mailer port, log mailer, in-memory outbox for tests
  lib/                   logger, per-email lock
prisma/                  schema and migrations
scripts/                 prints the evidence under "Test results"
test/
  acceptance/            AC1 to AC5, end to end over HTTP
  integration/           HTTP behaviour, store contract (memory and Postgres)
  unit/                  pure logic, GoHighLevel client, security primitives, config
```

## Trade-offs and next steps

- **Email delivery.** The only mailer writes reset links to the log, so production config refuses
  to start until a real provider is added behind the `Mailer` interface (Resend, SES, or sending
  through GoHighLevel's conversations API).
- **Rate limits** are kept in memory per process. With several servers they need a shared store
  such as Redis.
- **Membership status** is local and set to active on join. If memberships are paid, a billing
  webhook would update it and keep the `member` tag in GoHighLevel in step.
- **Email verification** before granting membership is not part of the brief and is not done here.
- **Consent history.** The CRM holds the current status. A full audit trail (who changed it, when,
  from which form) would be a small append-only table or GoHighLevel notes.
- **Front end.** The brief is about the endpoint and the gate, so there are no pages here. A site's
  reset page would read `token` from the link's fragment and post it to
  `/api/auth/password-reset/confirm`.
