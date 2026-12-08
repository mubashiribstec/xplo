# Supabase: the mobile app's backend

The Xplosale app talks to Supabase directly (Auth, database API, Storage,
Realtime) with the public key only. The website keeps using Prisma. Both use
the same database, the same storage buckets and the same accounts.

| Path | What it is |
| --- | --- |
| `../prisma/migrations/20261207000000_mobile_app_tables` | `User.authUserId`, `app_config`, `push_tokens`, `push_outbox` (Prisma owns tables) |
| `migrations/20261207000100_app_backend.sql` | RLS policies, column grants, write functions, auth link, storage policies, push triggers |
| `functions/push/` | Edge Function that sends queued pushes through Firebase Cloud Messaging |
| `tests/` | Security tests (99 checks) and a runner for plain Postgres |

## How access works

- **Reads:** `anon`/`authenticated` can `SELECT` only the columns granted in the
  migration, and RLS policies decide which rows. Visitors see live listings,
  jobs, shops, regions and public profile fields (name, photo, badges).
  Phone numbers, emails, CNIC hashes, password hashes, TOTP data, chats,
  notifications, reports and push tokens are never readable by anyone else.
  Ask for columns explicitly (`select=id,title,...`): `select=*` on a table with
  column grants (`User`, `Company`, `Shop`, `SellerProfile`, ...) is refused.
- **Writes:** the API roles cannot `INSERT`, `UPDATE` or `DELETE` any table.
  The app calls functions (`/rest/v1/rpc/...`) that apply the website's rules:
  `create_listing`, `update_listing`, `set_listing_status`, `renew_listing`,
  `delete_listing`, `add_listing_image`, `remove_listing_image`,
  `report_listing`, `save_listing`, `unsave_listing`, `start_chat`,
  `send_message`, `mark_notifications_read`, `set_my_resume`, `apply_to_job`,
  `create_job`, `set_job_status`, `register_push_token`,
  `unregister_push_token`, `get_my_profile`, `update_my_profile`,
  `admin_set_listing_status`, `delete_my_account`. Errors come back with a short code in `message`
  (`listing_limit`, `forbidden`, `invalid_input`, ...) and readable text in
  `details`.
- **Accounts:** a Supabase Auth user is linked to a `User` row by confirmed
  email (trigger on `auth.users`). An existing website account keeps its ID;
  a new person gets a new `User` row. Unconfirmed sign-ups link nothing.
  An admin's email is never linked: admins sign in to the website with
  password + TOTP, so signing in to the app with one fails (`admin_account`),
  and a linked profile promoted to admin is unlinked.
- **Account deletion** (Play requires it in the app): `delete_my_account('DELETE')`
  mirrors the website's rules. It refuses the Super Admin and admins (open
  shop orders do not block it: they are only enquiries now), then removes the person's rows
  and their Supabase Auth user. Supabase does not allow deleting storage
  files from SQL, so the app calls `delete_my_account('DELETE', true)` first
  (checks only), deletes the person's own files through the Storage API,
  then calls `delete_my_account('DELETE')`.
- **Storage:** same buckets as the website. Uploads only into the caller's own
  folders; nothing can be overwritten; visitors cannot upload.
  `xplosale-public/listings/<listingId>/<uuid>.webp`,
  `xplosale-public/shops/<shopId>/...`, `xplosale-public/avatars/<auth uid>/...`,
  `xplosale-private/chat/<roomId>/...`, `xplosale-private/resumes/<User.id>/<uuid>.pdf`.
- **Push:** every `Notification` row for a user with a registered device is
  queued in `push_outbox`; `pg_net` wakes the `push` function, which sends it
  through FCM. Listing approval (PENDING_REVIEW to ACTIVE, from the admin panel
  or anywhere else) now creates a `LISTING_APPROVED` notification.

## Applying to a database

Run the Prisma migrations first, then the SQL file (it is safe to run again,
and should be re-run after new Prisma migrations so new tables get RLS):

```sh
pnpm exec prisma migrate deploy
psql "$DATABASE_URL" -f supabase/migrations/20261207000100_app_backend.sql
```

Then set the two per-project settings (public URLs, not secrets):

```sql
insert into private.settings (key, value) values
  ('functions_base_url',  'https://<project-ref>.supabase.co/functions/v1'),
  ('storage_public_base', 'https://<project-ref>.supabase.co/storage/v1/object/public')
on conflict (key) do update set value = excluded.value;
```

Deploy the function with JWT verification off (the database calls it):
`supabase functions deploy push --no-verify-jwt`. It does nothing until the
`FCM_SERVICE_ACCOUNT` secret (the Firebase service-account JSON) is set in the
Supabase dashboard under Edge Functions → Secrets. Never commit that file.

## Tests

```sh
TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/empty_db supabase/tests/run.sh
```

The runner builds a throwaway database (Prisma migrations, a small stand-in for
Supabase's `auth`/`storage` schemas, the app backend SQL twice), then runs
`tests/app_backend.test.sql` inside a transaction that is rolled back. The same
test file was also run against the live project inside a rolled-back
transaction.
