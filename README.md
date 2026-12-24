# CRM-backed signup and login

[![CI](https://github.com/hassanonweb/crm-signup-login/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hassanonweb/crm-signup-login/actions/workflows/ci.yml)

A **Next.js** web app and a **NestJS** API. Website forms post to one API endpoint, which validates
the submission and writes it to **GoHighLevel**, the system of record for contacts. Joining also
creates a member account, and members sign in to read gated content.

| App                    | What it does                                                             |
| ---------------------- | ------------------------------------------------------------------------ |
| [`apps/web`](apps/web) | Next.js 16 (App Router): join, sign in, password reset, members area     |
| [`apps/api`](apps/api) | NestJS 12: capture endpoint, accounts, gated content, GoHighLevel client |

- **Capture:** `POST /api/capture` validates, then creates or updates the GoHighLevel contact.
  The CRM token never leaves the server.
- **No duplicates:** emails are trimmed and lowercased before every lookup and write, so
  `A@X.com` updates the existing `a@x.com` contact.
- **Protected fields:** first-touch source and a consent withdrawal are never overwritten.
- **Login and gating:** sign-in, sign-out and password reset. Gated content returns `401` when
  signed out and `403` without an active membership.

## Status

Every requirement and all five acceptance criteria in the brief are implemented and tested. What has
and has not been checked:

| Area                         | Checked by                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------- |
| AC1 to AC5, API              | Acceptance tests over HTTP, on the in-memory store and on Postgres (in CI)       |
| AC1, AC4 and AC5, web pages  | Browser tests with the production web build and the real API                     |
| GoHighLevel client           | Its real HTTP requests, against a server built from GoHighLevel's published spec |
| **Live GoHighLevel account** | **Not tested yet.** Needs an account and a token                                 |
| **Sending reset emails**     | **Not included.** Links are printed to the server log in development             |

The live check is ready to run once there is an account: `npm run ghl:check -w apps/api` (see
[GoHighLevel setup](#gohighlevel-setup)).

## Quick start

Requirements: Node 22.12+, and Docker for Postgres (or any Postgres 14+).

```bash
npm install                                  # both apps; also generates the Prisma client
cp apps/api/.env.example apps/api/.env       # then fill in the GoHighLevel values
docker compose up -d postgres
npm run db:deploy                            # applies migrations
npm run dev                                  # web on http://localhost:3000, API on :4000
```

**No GoHighLevel account or database?** Set `CRM_DRIVER=memory` and `STORE_DRIVER=memory` in
`apps/api/.env` and skip the two database steps. Contacts and members then live in memory. Password
reset links are printed in the terminal (look for `resetUrl`).

```bash
npm run check          # lint + format check + typecheck + API and component tests
npm run test:api       # API tests only; set DATABASE_URL to run them against Postgres as well
npm run test:web       # component tests only
npx -w apps/web playwright install chromium   # once, before the first browser test run
npm run test:e2e       # browser tests: builds the web app and starts both apps itself
```

## Screenshots

| Join, with the API's messages (AC1)                       | Members area                             |
| --------------------------------------------------------- | ---------------------------------------- |
| ![Join form errors](docs/screenshots/join-validation.png) | ![Members](docs/screenshots/members.png) |

| A signed-out visitor opens a gated page (AC5)  | Reset password                                         |
| ---------------------------------------------- | ------------------------------------------------------ |
| ![Signed out](docs/screenshots/signed-out.png) | ![Reset password](docs/screenshots/reset-password.png) |

Gated content, signed in: [screenshot](docs/screenshots/member-content.png). Regenerate them all
with `npm run screenshots -w apps/web`.

### Pages

| Page               | Who can open it                                                                   |
| ------------------ | --------------------------------------------------------------------------------- |
| `/`                | Anyone                                                                            |
| `/join`            | Anyone. `?source=spring-webinar` records where a campaign link came from          |
| `/sign-in`         | Anyone. Members are sent on to the members area                                   |
| `/forgot-password` | Anyone                                                                            |
| `/reset-password`  | Anyone with the emailed link                                                      |
| `/members`         | Active members. Signed out: sent to sign in. No membership: "Membership required" |
| `/members/:slug`   | Same as `/members`                                                                |

Signing out is a button in the header.

## Acceptance criteria

Each criterion is a `describe` block named after it in
[`acceptance.test.ts`](apps/api/test/acceptance/acceptance.test.ts). The tests drive the real NestJS
app over HTTP with an in-memory GoHighLevel fake. When `DATABASE_URL` is set (always in CI), the
whole file runs a second time against Postgres.

| #   | Criterion                                                            | What the test checks                                                                                                                                                 |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1 | A submission missing its email is rejected and the CRM is not called | `422` with `"Email is required."`, and the CRM fake recorded zero calls. Also empty, whitespace-only and non-string emails.                                          |
| AC2 | `A@X.com` for an existing `a@x.com` updates, count unchanged         | One contact before and after, no create call, lookup used `a@x.com`. Also two simultaneous submissions, and joining an existing contact.                             |
| AC3 | A withdrawn contact resubmits with consent ticked                    | Consent is still `withdrawn`, and the update sent to the CRM had no consent field at all. Also for HTML form `consent=on` and on join.                               |
| AC4 | A member resets their password and signs in                          | Full flow through the emailed token, then `200` on gated content. Also: old password rejected, link single-use, old sessions revoked.                                |
| AC5 | A signed-out visitor opens a gated URL                               | `401` with no content in the body and `Cache-Control: private, no-store`. Also after sign-out, with forged or expired cookies, and `403` for a cancelled membership. |

The browser tests in [`apps/web/e2e`](apps/web/e2e/members.spec.ts) repeat AC1, AC4 and AC5 through
the real pages, with the Next.js production build talking to the real API. They also cover joining,
the Back button after signing out, and a member whose membership was cancelled.

[`gohighlevel.test.ts`](apps/api/test/integration/gohighlevel.test.ts) repeats AC1 to AC3 with the
real GoHighLevel client in place of the fake. It talks HTTP to a
[stand-in server](apps/api/test/helpers/ghl-server.ts) that follows
[GoHighLevel's published API spec](https://github.com/GoHighLevel/highlevel-api-docs/blob/main/apps/contacts.json),
including its less obvious rules: unsubscribes stored per channel, upsert matching by phone, lookups
matching additional emails, and tags being replaced on update.

Around them: unit tests for normalisation, validation, the contact write policy, the GoHighLevel
client's requests, retries and errors, the password hasher and tokens, and config validation. A
storage contract suite holds the in-memory and Postgres stores to the same behaviour.

## Test results

Real output, captured on Node 22 with the in-memory store. `npm run evidence`
([`acceptance-evidence.ts`](apps/api/scripts/acceptance-evidence.ts)) sends the same requests as the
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
  {"id":"ffe11fff-18d5-43fb-ab7f-5fd9fc8b765a","consent":"unknown","tags":[],"email":"a@x.com","firstName":"Old","firstTouchSource":"ads"}

> POST /api/capture
> {"email":"  A@X.com ","firstName":"Ada","source":"newsletter"}
< 202
< {"message":"Thanks, we have your details."}

CRM calls: 2
  {"method":"findContactByEmail","email":"a@x.com"}
  {"method":"updateContact","id":"ffe11fff-18d5-43fb-ab7f-5fd9fc8b765a","write":{"email":"a@x.com","lastTouchSource":"newsletter","firstName":"Ada"}}
CRM contacts after: 1
  {"id":"ffe11fff-18d5-43fb-ab7f-5fd9fc8b765a","consent":"unknown","tags":[],"email":"a@x.com","firstName":"Ada","firstTouchSource":"ads","lastTouchSource":"newsletter"}
```

### AC3

- **Given / When:** A contact who withdrew consent resubmits with consent ticked
- **Then:** Consent stays withdrawn
- **Expected:** `202`, stored consent is still `withdrawn`, and the update sent no `consent` field
- **Actual:**

```text
CRM contact before:
  {"id":"fbf35ff6-eb70-472a-b1ee-04658d800acd","consent":"withdrawn","tags":[],"email":"a@x.com"}

> POST /api/capture
> {"email":"a@x.com","consent":true,"source":"webinar"}
< 202
< {"message":"Thanks, we have your details."}

CRM calls: 2
  {"method":"findContactByEmail","email":"a@x.com"}
  {"method":"updateContact","id":"fbf35ff6-eb70-472a-b1ee-04658d800acd","write":{"email":"a@x.com","lastTouchSource":"webinar","firstTouchSource":"webinar"}}
CRM contact after:
  {"id":"fbf35ff6-eb70-472a-b1ee-04658d800acd","consent":"withdrawn","tags":[],"email":"a@x.com","lastTouchSource":"webinar","firstTouchSource":"webinar"}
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

`npx vitest run --reporter=verbose test/acceptance/acceptance.test.ts`, in `apps/api`

```text
RUN  v5.1.2 D:/assessment/crm-assessment/apps/api

 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > is rejected with a message, and the CRM is not called 447ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats an empty email the same way 44ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats a whitespace-only email the same way 35ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > treats an email of the wrong type the same way 25ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC1: a submission missing its email > also stops a join submission before it reaches the CRM or creates an account 39ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > updates the existing contact and leaves the count unchanged 31ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > looks the contact up by the normalised email 34ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > creates exactly one contact when the same new email arrives twice at once 45ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC2: A@X.com is submitted for an existing a@x.com > links a joining member to the existing contact instead of creating one 40ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn 28ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn when the box arrives from an HTML form as "on" 29ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > keeps consent withdrawn when the contact joins as a member 27ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC3: a contact who withdrew consent resubmits with consent ticked > never overwrites the first-touch source either 22ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > can open gated content 89ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > no longer accepts the old password, and the reset link only works once 75ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC4: a member resets their password and signs in > signs the member out of sessions opened before the reset 73ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused 19ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused after signing out 41ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused for every gated URL, including ones that do not exist 27ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > is refused with a forged or expired session cookie 33ms
 ✓ test/acceptance/acceptance.test.ts > acceptance criteria (memory store) > AC5: a signed-out visitor opens a gated content URL > refuses a signed-in account whose membership is not active 32ms

 Test Files  1 passed (1)
      Tests  21 passed (21)
   Start at  23:37:05
   Duration  4.43s (import 63%, tests 30%, transform 7%)
```

AC1 to AC3 through the real GoHighLevel client,
`npx vitest run --reporter=verbose test/integration/gohighlevel.test.ts`, in `apps/api`

```text
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC1: a missing email sends nothing to GoHighLevel 220ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > creates a new contact with its sources, consent and member tag 77ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC2: updates the existing contact, keeping its tags and first-touch source 44ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC2: a match on an additional email does not replace the primary email 33ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC3: a withdrawal through the consent field survives a ticked box 26ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC3: a withdrawal through an email unsubscribe survives a ticked box 50ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC3: a withdrawal through a permanent email opt-out survives a ticked box 71ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC3: a withdrawal through Do Not Disturb survives a ticked box 66ms
 ✓ test/integration/gohighlevel.test.ts > capture through the real GoHighLevel client > AC3: protected fields survive when upsert finds the contact by phone 81ms
 Test Files  1 passed (1)
      Tests  9 passed (9)
```

Whole API suite, `npm run test:api`:

```text
 Test Files  10 passed (10)
      Tests  120 passed (120)
```

In CI the storage-backed tests run on Postgres as well, which brings the total to 150.

Web app, `npm run test:web`:

```text
 Test Files  3 passed (3)
      Tests  36 passed (36)
```

Browser tests, `npm run test:e2e`:

```text
  ok 1 [e2e] › e2e/members.spec.ts:14:1 › join: creates the CRM contact and opens the members area (2.2s)
  ok 2 [e2e] › e2e/members.spec.ts:39:1 › AC1: a missing email is refused with a message, and the CRM is not called (679ms)
  ok 3 [e2e] › e2e/members.spec.ts:54:1 › AC4: a member resets their password, signs in and reads gated content (3.2s)
  ok 4 [e2e] › e2e/members.spec.ts:82:3 › AC5: gated pages › refuse a signed-out visitor, then open after signing in (1.8s)
  ok 5 [e2e] › e2e/members.spec.ts:102:3 › AC5: gated pages › are not shown by the Back button after signing out (1.4s)
  ok 6 [e2e] › e2e/members.spec.ts:114:3 › AC5: gated pages › refuse a signed-in visitor whose membership is not active (1.8s)
  ok 7 [e2e] › e2e/members.spec.ts:126:1 › the browser only talks to its own origin (1.2s)
  7 passed (42.5s)
```

## How duplicates are matched

1. **One normalisation rule, in one place.** [`normaliseEmail`](apps/api/src/domain/email.ts) trims and
   lowercases. The submission schema applies it before anything else, so every later step (CRM
   lookup, CRM write, member account, sign-in, reset) sees the same key. It deliberately does not
   strip Gmail dots or `+tags`, because those are different mailboxes at most providers.
2. **Look up, then decide.** The capture service asks GoHighLevel for the contact with
   `GET /contacts/search/duplicate?locationId=…&email=…`. If one exists it is updated with
   `PUT /contacts/{id}`; otherwise it is created.
3. **Creates go through upsert.** New contacts use `POST /contacts/upsert`, so if another server
   created the same email a moment earlier, GoHighLevel merges instead of duplicating. Upsert can
   also match someone by phone, so consent, first-touch source and tags are sent only after its
   answer says whether the contact is new.
4. **The primary email is left alone.** GoHighLevel also finds contacts by their additional emails.
   Updates never send the email back, so a match on one of those cannot replace the primary one.
5. **No racing with yourself.** Within one process, submissions for the same email run one after
   another ([`KeyedLock`](apps/api/src/lib/keyed-lock.ts)), so a double-clicked button cannot create two
   contacts. Across several servers, step 3 is the backstop.
6. **The fake does not help.** The in-memory CRM matches emails byte for byte, so the AC2 test
   only passes because our code normalised the email, not because the fake was lenient.

Member accounts use the same normalised email with a unique index in Postgres, so the database
itself refuses a second account for the same person.

## Data model

GoHighLevel owns everything about the person as a contact. Postgres owns only what must never live
in a CRM: password hashes and session state.

### GoHighLevel contact

| Field                            | Where in GoHighLevel                   | Rule                                                                                                                                                              |
| -------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`                          | built-in                               | Normalised. The match key. Set on new contacts, never changed by an update.                                                                                       |
| `firstName`, `lastName`, `phone` | built-in                               | Updated only when the form sends a value, so a short form never blanks out a longer one.                                                                          |
| first-touch source               | custom field + built-in `source`       | **Protected.** Written only while empty. `source` is set on new contacts only.                                                                                    |
| last-touch source                | custom field                           | Updated on every submission.                                                                                                                                      |
| consent status                   | custom field (`granted` / `withdrawn`) | **Protected.** A ticked box can grant; nothing a form sends can undo `withdrawn`. An email unsubscribe or Do Not Disturb on the contact also counts as withdrawn. |
| `member` tag                     | tags                                   | Added on join through `POST /contacts/{id}/tags`, which adds without replacing other tags.                                                                        |

Withdrawals come from the CRM side (an unsubscribe, a GoHighLevel workflow, or staff), never from
a form. An unticked consent box means "no change", not "withdraw", because forms often leave the
box out entirely.

The protection lives in one pure module, [`contact-policy.ts`](apps/api/src/domain/contact-policy.ts).
`planContactWrite` decides what may be sent, and a protected field is protected by never being sent.
The GoHighLevel client applies the same rule again if an upsert turns out to match an existing
contact. GoHighLevel's PUT overwrites whatever it receives, and the in-memory fake behaves the same
way, so the tests would catch a protected field slipping through.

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
| GET    | `/api/content[/:slug]`             |                                                                                  | Public content                                                                                                                                                  |
| GET    | `/api/members/content[/:slug]`     |                                                                                  | Gated content. `401` signed out, `403` without membership                                                                                                       |
| GET    | `/health`                          |                                                                                  | `200`                                                                                                                                                           |

Capture, sign-in and password reset answer `429` after too many attempts from one address, and every
endpoint that takes a body answers `422` when it is invalid.

The capture endpoint accepts JSON and plain HTML form posts (`application/x-www-form-urlencoded`,
where a ticked checkbox arrives as `on`). Errors always have the shape
`{ "error": { "code", "message", "fields"? } }`, so a form can show the message next to the field.

```bash
# Join through the web app's address, then read gated content with the cookie
curl -c jar -H 'content-type: application/json' \
  -d '{"email":"Ada@Example.com","password":"correct horse battery","consent":true,"source":"join-page"}' \
  localhost:3000/api/capture
curl -b jar localhost:3000/api/members/content/member-guide
```

## Design decisions

**Stack.** TypeScript throughout, on Node 22. The API is NestJS 12 with Prisma, Postgres and Zod,
tested with Vitest and Supertest. The web app is Next.js 16 with React 19, tested with Testing
Library and Playwright. Nest suits an API with a security boundary: the gate is a guard, validation
is a pipe, and every error response comes from one exception filter.

**One origin for the browser.** The browser only talks to the web app. [`proxy.ts`](apps/web/src/proxy.ts)
passes `/api/*` through to the API, so the session cookie is first-party and the web app needs
no CORS. The web app has no CRM credentials at all; only the API process does.

**The API decides, the web app displays.** Validation rules live only in the API, and forms show the
messages it returns next to each field. Members' pages are rendered on the server by calling the API
with the visitor's cookie on every request
([`getGated`](apps/web/src/lib/api-server.ts)): `401` redirects to sign-in and back afterwards, `403`
explains that a membership is needed. A refused page never receives the content, so there is nothing
to find in its HTML. The return address after sign-in is limited to the members area, so it cannot be
used to send people to another site.

**API modules and ports.** Each feature is a module (`auth`, `capture`, `content`) and so is each
outside dependency (`crm`, `members`, `mail`). Services ask for a small interface by injection
token, such as `CrmClient`, not for GoHighLevel. [`CrmModule`](apps/api/src/crm/crm.module.ts) picks
[`GoHighLevelClient`](apps/api/src/crm/gohighlevel/client.ts) or, for credential-free local runs,
[`InMemoryCrm`](apps/api/src/crm/in-memory-crm.ts). Storage works the same way (`Store`, with Prisma and
in-memory versions). [`AppModule.register(config)`](apps/api/src/app.module.ts) takes its config as an
argument and never reads the environment, so the tests run the real app and swap in fakes with
`overrideProvider`. The business rules in `domain/` do not import Nest at all.

**The gate.** [`ActiveMemberGuard`](apps/api/src/auth/member.guards.ts) covers the whole members' content
controller. It marks the response private before deciding, then refuses with `401` or `403` before
any content is looked up.

**Order of operations on capture.** Validate, then write the CRM, then create the member. Nothing
invalid reaches the CRM (AC1), and an account is never created for a contact the CRM does not have.
If GoHighLevel is down, the form gets a `502` with a retry message and no account is created.

**GoHighLevel client.** API v2 with a Private Integration token and the `Version` header. Each call
has a timeout. `429` and `5xx` responses and network errors are retried with exponential backoff,
honouring `Retry-After`; other `4xx` responses fail at once. Errors carry the upstream status but
never the token or the request and response bodies. It uses four calls: `GET /contacts/search/duplicate`,
`POST /contacts/upsert`, `PUT /contacts/{id}` and `POST /contacts/{id}/tags`.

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
   unsubscribes. An email unsubscribe or Do Not Disturb is already read as a withdrawal either way.

**Live check.** With those values in `apps/api/.env`, run `npm run ghl:check -w apps/api`
([`ghl-live-check.ts`](apps/api/scripts/ghl-live-check.ts)). It needs no database. It puts one test
contact through AC1 to AC3 using the real app and the real account, then deletes that contact. Use a
test sub-account if yours has workflows that react to new contacts. This has been rehearsed against
the stand-in server, but not yet run against a live account.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and every pull
request, as four parallel jobs:

- **quality:** ESLint (type-aware, plus the Next.js and React rules), Prettier check, `tsc --noEmit`
  and production builds of both apps.
- **test:** starts Postgres 16, applies the migrations, checks the Prisma schema and migrations
  agree, then runs the full API suite with coverage on both stores and uploads the report.
- **web:** component tests.
- **e2e:** Playwright against the production build of the web app and the real API.

The test helpers refuse to run in CI without `DATABASE_URL`, so the Postgres half of the suite
cannot be skipped by accident. Dependabot keeps npm packages and Actions up to date.

## Project layout

```
apps/
  api/                     NestJS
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
    scripts/                 evidence for "Test results", live GoHighLevel check
    test/
      acceptance/            AC1 to AC5, end to end over HTTP
      integration/           HTTP behaviour, GoHighLevel client over HTTP, store contract
      helpers/               test app with fakes, GoHighLevel stand-in server
      unit/                  pure logic, GoHighLevel client, security primitives, config
      e2e-server.ts          the API with fakes, for the web app's browser tests
  web/                     Next.js
    src/
      proxy.ts               passes /api/* to the API
      app/                   pages: home, join, sign-in, forgot-password, reset-password, members
      components/            forms and header
      lib/                   API access from the server and the browser, form handling, safe redirects
    test/                    component tests, gate and redirect rules
    e2e/                     Playwright browser tests, README screenshots
docs/screenshots/
```

## Trade-offs and next steps

- **Live GoHighLevel run.** The client follows the published API spec but has not been run against a
  live account. The live check above is the first thing to do before real use.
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
- **Client IP for rate limits.** The API trusts one proxy (`TRUST_PROXY=true`) because the web app
  sits in front of it. In production, put a load balancer or CDN that sets `X-Forwarded-For` in front
  of the web app, and keep the API off the public internet. Otherwise a client could fake its IP.
