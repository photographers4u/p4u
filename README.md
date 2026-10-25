# Photographers4U

Photographers4U is a Next.js application for photographer onboarding, profile
management, and admin moderation. Photographers can build a draft profile,
complete onboarding, submit for review, and manage approved profile details.
Admins can review photographer submissions and publish approved profiles into
the live directory.


## Stack

- Next.js 16 App Router with React 19 and TypeScript
- Better Auth for email/password auth, magic links, and email verification
- Hono for the `/api` surface
- MongoDB (official `mongodb` driver) with the Better Auth MongoDB adapter
- Resend for transactional email
- ImageKit for image uploads

## Local Setup

1. Copy `.env.sample` to `.env` and fill in the required secrets. Set
   `MONGODB_URI` to your MongoDB Atlas connection string, or keep the default
   to use the local container.
2. Start the local MongoDB replica set with `pnpm db:up` (skip this when using
   Atlas).
3. Install dependencies with `pnpm install`.
4. Create the collections, validators and indexes:

```bash
pnpm db:indexes
```

5. Seed the photographer specialities:

```bash
pnpm db:seed:speciality
```

6. Start the app:

```bash
pnpm dev
```

Open `http://localhost:3000` after the dev server starts.

## Useful Scripts

- `pnpm dev` - run the Next.js dev server
- `pnpm build` - create a production build
- `pnpm typecheck` - run Next.js type generation and TypeScript checking
- `pnpm lint` - run Biome checks
- `pnpm db:up` / `pnpm db:down` - start or stop the local MongoDB replica set
- `pnpm db:indexes` - create collections, `$jsonSchema` validators and indexes
  (idempotent; run on every deploy)
- `pnpm db:seed:speciality` - seed onboarding specialities
- `pnpm db:migrate:from-postgres` - one-time copy of the legacy Postgres
  (Supabase) data into MongoDB (see below)

## Database

MongoDB holds all app data, in one collection per former Postgres table:

| Collection | Holds | References |
| --- | --- | --- |
| `app_user`, `app_session`, `app_account`, `app_verification` | Better Auth data | `userId` -> `app_user` |
| `app_photographer` | Photographer profiles | `userId` -> `app_user` (unique, 1:1) |
| `app_photographer_contact` | Contact details | `photographerId` -> `app_photographer` (unique, 1:1) |
| `app_photographer_speciality` | Photographer <-> speciality join, with `startingPrice` | `photographerId`, `specialityId` |
| `app_photographer_upload` | Portfolio images | `photographerId` |
| `app_speciality` | Speciality catalogue | - |
| `app_bookmark` | Saved photographers | `userId` |
| `app_notification` | In-app notifications | `userId` |
| `app_photographer_event` | Profile views and contact events (dashboards) | `photographerId`, `viewerUserId` (nullable) |

- **Ids** are the original UUID strings, stored in `_id`. Better Auth keeps
  them as strings because `advanced.database.generateId` is a custom
  function (`src/server/auth/index.ts`). Don't remove it.
- **Schema** lives in `src/server/db/schema/*`: the document types, a
  `$jsonSchema` validator (NOT NULL and enum rules) and the indexes (unique
  constraints) for each collection. `pnpm db:indexes` applies them.
- **Relations** are kept normalized. Joins are `$lookup` stages in
  `src/server/db/dal/*`.
- **Cascading deletes** that Postgres foreign keys used to handle are done in
  `src/server/db/helpers/cascade.ts`: `deletePhotographer` removes the
  contact, specialities, uploads and events, and deleting a user (Better
  Auth hook) removes their photographer, sessions, accounts, bookmarks and
  notifications.
- **Transactions** use `withTransaction()` from `src/server/db/index.ts` and
  need a replica set. Atlas provides one, and so does `pnpm db:up`.
  `photographerDal.lockById()` replaces `SELECT ... FOR UPDATE`. Inside a
  transaction, run independent reads with `runAll()` instead of `Promise.all`,
  because MongoDB does not allow parallel operations on one session.

## Migrating existing Postgres (Supabase) data

`scripts/migrate-postgres-to-mongo.ts` copies every `app_*` table and every
column, keeping the original ids. It only reads from Postgres: everything runs
in a single `REPEATABLE READ READ ONLY` transaction.

1. Back up Supabase first, e.g.
   `pg_dump "$LEGACY_POSTGRES_URL" --schema=public -Fc -f backup.dump`.
2. Set `LEGACY_POSTGRES_URL` (and `LEGACY_POSTGRES_SCHEMA`, default `public`)
   plus `MONGODB_URI` in `.env`.
3. Run `pnpm db:migrate:from-postgres --dry-run`. This reads and validates
   every row against the MongoDB validators and unique indexes, and writes
   nothing. Any problem aborts the run.
4. Run `pnpm db:migrate:from-postgres`. It upserts by `_id` (safe to re-run),
   then verifies:
   - row counts match per table
   - every document's checksum matches its source row
   - no former foreign key is orphaned

   It exits non-zero if any check fails. A JSON report is written to
   `scripts/data/migration-report-<timestamp>.json`.
5. **Cutover:**
   - pause writes on the old app
   - re-run with `--prune` to copy the final changes and drop documents
     whose source row was deleted
   - deploy, then resume writes
   - keep the Supabase database untouched for a while as a rollback path

BSON dates have millisecond precision, so the microsecond part of Postgres
timestamps is truncated. The report lists the affected columns.

## Architecture Notes

- Server-rendered pages should read data through
  `src/server/auth/session.ts` and `src/server/services/*` instead of calling
  the app's own HTTP routes.
- `src/server/db/dal/*` owns persistence, `src/server/db/controller/*` owns
  domain rules, and `src/server/api/routes/*` stays focused on validation,
  auth, and HTTP response mapping.
- `src/app/api/[[...route]]/route.ts` is the default Hono-powered API surface
  for domain reads and writes that should be reusable across web and mobile
  clients.
- Direct `src/app/api/*` handlers are reserved for intentional exceptions such
  as Better Auth adapter routes and multipart/provider upload endpoints. Those
  handlers should still delegate domain logic to `src/server/services/*`.
- Photographer moderation uses explicit workflow states:
  `draft`, `submitted`, `approved`, `rejected`, `on_hold`, and
  `pending_verification` (imported or admin-created profiles awaiting
  verification).

## Product Areas

- Photographer onboarding and approved-profile management
- Admin moderation queue for photographer submissions
- Public photographer directory with saved-profile bookmarks
- Auth flows for verification, password reset, and email changes
