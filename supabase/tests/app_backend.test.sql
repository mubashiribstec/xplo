-- Security tests for supabase/migrations/20261207000100_app_backend.sql and the
-- migrations after it (20261207000200_remove_escrow_checks.sql).
--
-- Runs inside one transaction that is always rolled back, so it is safe on the
-- live database: supabase/tests/run.sh (local/CI) and the live check both
-- wrap it. Every test writes a row to t_results; the runner prints them.
--
-- Accounts used (all created here, all rolled back):
--   alice@app-test.invalid  seller, BASIC tier
--   bob@app-test.invalid    second account: must not touch alice's things
--   carol@app-test.invalid  existing website profile, signs in through the app later
--   dave@app-test.invalid   existing website profile; mallory signs up with
--                           this address but never confirms it
--   erin@app-test.invalid   website admin: must never get a Supabase Auth login

create temp table t_results (n serial, name text, ok boolean, info text);
create temp table t_vars (k text primary key, v text);
grant all on t_results, t_vars to public;
grant usage on all sequences in schema pg_temp to public;

create function pg_temp.check(p_name text, p_ok boolean, p_info text default null) returns void
language sql as $$ insert into t_results (name, ok, info) values (p_name, coalesce(p_ok, false), p_info) $$;

create function pg_temp.v(p_k text) returns text language sql as $$ select v from t_vars where k = p_k $$;

create function pg_temp.setv(p_k text, p_v text) returns void language sql as $$
  insert into t_vars values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;

-- Switch the current role: null = anonymous visitor, email = that signed-in user,
-- 'postgres' = back to the owner (the website's view).
create function pg_temp.act_as(p_who text) returns void language plpgsql as $$
declare v uuid;
begin
  execute 'reset role';
  if p_who = 'postgres' then
    perform set_config('request.jwt.claims', '', true);
  elsif p_who is null then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
  else
    select id into v from auth.users where email = p_who;
    perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end if;
end $$;

-- Passes when p_sql raises an error whose code or message matches p_expect.
create function pg_temp.expect_error(p_name text, p_sql text, p_expect text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform pg_temp.check(p_name, sqlstate = p_expect or sqlerrm ~* p_expect, sqlstate || ' ' || sqlerrm);
    return;
  end;
  perform pg_temp.check(p_name, false, 'expected an error, got none');
end $$;

create function pg_temp.count_of(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || p_sql || ') q' into n;
  return n;
end $$;

grant execute on all functions in schema pg_temp to public;

-- ─── Setup (as owner) ─────────────────────────────────────────────────────────

select pg_temp.act_as('postgres');

insert into public."Region" (id, name, "nameUr", city, slug)
values ('app-test-region', 'App Test', 'ایپ ٹیسٹ', 'Test', 'app-test-region');

-- Existing website profiles (no Supabase Auth user yet).
insert into public."User" (id, email, name, phone, "cnHash", "passwordHash", "updatedAt") values
  ('apptestcarol000000000000', 'carol@app-test.invalid', 'Carol', '+920000000001', 'apptest-cn-hash', 'scrypt:x:y', now()),
  ('apptestdave0000000000000', 'dave@app-test.invalid',  'Dave',  '+920000000002', null, null, now());
insert into public."User" (id, email, name, role, "updatedAt") values
  ('apptesterin0000000000000', 'erin@app-test.invalid', 'Erin', 'ADMIN', now());

-- Sign-ups through Supabase Auth.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000000a', 'alice@app-test.invalid', now(), '{"full_name":"Alice"}'),
  ('00000000-0000-4000-8000-00000000000b', 'bob@app-test.invalid',   now(), '{"full_name":"Bob"}'),
  ('00000000-0000-4000-8000-00000000000c', 'carol@app-test.invalid', now(), '{"full_name":"Someone Else"}'),
  ('00000000-0000-4000-8000-00000000000d', 'dave@app-test.invalid',  null,  '{}');

select pg_temp.setv('alice', (select id from public."User" where "authUserId" = '00000000-0000-4000-8000-00000000000a'));
select pg_temp.setv('bob',   (select id from public."User" where "authUserId" = '00000000-0000-4000-8000-00000000000b'));

-- ─── 1. Account linking ───────────────────────────────────────────────────────

select pg_temp.check('link: new Google/email user gets a profile',
  pg_temp.v('alice') is not null and pg_temp.v('bob') is not null);
select pg_temp.check('link: existing website profile keeps its ID',
  (select "authUserId" from public."User" where id = 'apptestcarol000000000000') = '00000000-0000-4000-8000-00000000000c');
select pg_temp.check('link: existing name is not overwritten',
  (select name from public."User" where id = 'apptestcarol000000000000') = 'Carol');
select pg_temp.check('link: unconfirmed sign-up cannot claim an existing profile',
  (select "authUserId" from public."User" where id = 'apptestdave0000000000000') is null
  and not exists (select 1 from public."User" where "authUserId" = '00000000-0000-4000-8000-00000000000d'));
update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-8000-00000000000d';
select pg_temp.check('link: profile is linked once the email is confirmed',
  (select "authUserId" from public."User" where id = 'apptestdave0000000000000') = '00000000-0000-4000-8000-00000000000d');
select pg_temp.expect_error('link: an admin email cannot sign in to the app',
  $q$insert into auth.users (id, email, email_confirmed_at) values
     ('00000000-0000-4000-8000-00000000000e', 'ERIN@app-test.invalid', now())$q$, 'admin_account');
select pg_temp.check('link: the admin profile stays unlinked',
  (select "authUserId" from public."User" where id = 'apptesterin0000000000000') is null
  and not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-00000000000e'));

-- ─── 2. Anonymous visitor ─────────────────────────────────────────────────────

select pg_temp.act_as(null);

select pg_temp.check('anon: can read regions', pg_temp.count_of('select 1 from public."Region" where id = ''app-test-region''') = 1);
select pg_temp.check('anon: can read app_config', pg_temp.count_of('select 1 from public.app_config') >= 1);
select pg_temp.check('anon: can read public profile fields', pg_temp.count_of('select id, name, image from public."User"') >= 1);
select pg_temp.expect_error('anon: cannot read phone numbers', 'select phone from public."User"', '42501');
select pg_temp.expect_error('anon: cannot read emails', 'select email from public."User"', '42501');
select pg_temp.expect_error('anon: cannot read password hashes', 'select "passwordHash" from public."User"', '42501');
select pg_temp.expect_error('anon: cannot read CNIC hashes', 'select "cnHash" from public."User"', '42501');
select pg_temp.expect_error('anon: cannot read TOTP secrets', 'select "totpSecretEnc" from public."User"', '42501');
select pg_temp.expect_error('anon: cannot select * from User', 'select * from public."User"', '42501');
select pg_temp.expect_error('anon: cannot read messages', 'select * from public."Message"', '42501');
select pg_temp.expect_error('anon: cannot read chat rooms', 'select * from public."ChatRoom"', '42501');
select pg_temp.expect_error('anon: cannot read notifications', 'select * from public."Notification"', '42501');
select pg_temp.expect_error('anon: cannot read reports', 'select * from public."ListingReport"', '42501');
select pg_temp.expect_error('anon: cannot read saved listings', 'select * from public."SavedListing"', '42501');
select pg_temp.expect_error('anon: cannot read applications', 'select * from public."Application"', '42501');
select pg_temp.expect_error('anon: cannot read push tokens', 'select * from public.push_tokens', '42501');
select pg_temp.expect_error('anon: cannot read push outbox', 'select * from public.push_outbox', '42501');
select pg_temp.expect_error('anon: cannot read accounts/sessions', 'select * from public."Account"', '42501');
select pg_temp.expect_error('anon: cannot read shop orders', 'select * from public."ShopOrder"', '42501');
select pg_temp.expect_error('anon: cannot read admin log', 'select * from public."AdminActionLog"', '42501');
select pg_temp.expect_error('anon: cannot insert a listing', $q$insert into public."Listing" (id) values ('x')$q$, '42501');
select pg_temp.expect_error('anon: cannot update listings', $q$update public."Listing" set title = 'x'$q$, '42501');
select pg_temp.expect_error('anon: cannot delete listings', $q$delete from public."Listing"$q$, '42501');
select pg_temp.expect_error('anon: cannot call create_listing',
  $q$select public.create_listing('{}'::jsonb)$q$, '42501');
select pg_temp.expect_error('anon: cannot upload files',
  $q$insert into storage.objects (bucket_id, name) values ('xplosale-public', 'listings/x/00000000-0000-4000-8000-000000000000.webp')$q$,
  '42501|row-level security');
select pg_temp.check('anon: sees only live listings',
  pg_temp.count_of($q$select 1 from public."Listing" where status not in ('ACTIVE', 'SOLD')$q$) = 0);
select pg_temp.check('anon: sees only live jobs',
  pg_temp.count_of($q$select 1 from public."JobPosting" where status <> 'ACTIVE'$q$) = 0);
select pg_temp.check('anon: sees only live shops',
  pg_temp.count_of($q$select id from public."Shop" where status <> 'ACTIVE'$q$) = 0);

-- ─── 3. Alice posts a listing ───────────────────────────────────────────────────

select pg_temp.act_as('alice@app-test.invalid');

select pg_temp.setv('l1', public.create_listing(jsonb_build_object(
  'title', 'Honda City 2018 for sale', 'description', 'Well kept, single owner, all documents clear.',
  'price', 3500000, 'category', 'Vehicles', 'regionId', 'app-test-region', 'condition', 'USED')));
select pg_temp.check('alice: create_listing returns an id', pg_temp.v('l1') is not null);
select pg_temp.check('alice: new listing is a DRAFT she can see',
  pg_temp.count_of(format($q$select 1 from public."Listing" where id = %L and status = 'DRAFT'$q$, pg_temp.v('l1'))) = 1);
select pg_temp.expect_error('alice: validation (short title)',
  $q$select public.create_listing('{"title":"abc","description":"long enough description here","price":10,"regionId":"app-test-region"}')$q$,
  'invalid_input');
select pg_temp.expect_error('alice: validation (price must be a number)',
  $q$select public.create_listing('{"title":"Valid title","description":"long enough description here","price":"10","regionId":"app-test-region"}')$q$,
  'invalid_input');
select pg_temp.expect_error('alice: unknown category rejected',
  $q$select public.create_listing('{"title":"Valid title","description":"long enough description here","price":10,"category":"Weapons","regionId":"app-test-region"}')$q$,
  'invalid_input');
select pg_temp.setv('l2', public.create_listing(jsonb_build_object(
  'title', 'Samsung A54 phone', 'description', 'Box packed with warranty card and charger.',
  'price', 90000, 'category', 'Mobiles', 'regionId', 'app-test-region')));
select pg_temp.expect_error('alice: BASIC tier limit of 2 open listings',
  $q$select public.create_listing('{"title":"Third listing","description":"long enough description here","price":10,"regionId":"app-test-region"}')$q$,
  'listing_limit');

-- Photo: upload into her own listing's folder, then register it.
select pg_temp.setv('img_key', 'listings/' || pg_temp.v('l1') || '/11111111-1111-4111-8111-111111111111.webp');
insert into storage.objects (bucket_id, name) values ('xplosale-public', pg_temp.v('img_key'));
select pg_temp.check('alice: can upload a photo to her listing folder',
  exists (select 1 from t_vars where k = 'img_key'));
select pg_temp.setv('img1', public.add_listing_image(pg_temp.v('l1'), pg_temp.v('img_key'), 800, 600));
select pg_temp.check('alice: photo registered on her listing', pg_temp.v('img1') is not null);
select pg_temp.expect_error('alice: cannot register a photo that was never uploaded',
  format($q$select public.add_listing_image(%L, %L, 10, 10)$q$, pg_temp.v('l1'),
         'listings/' || pg_temp.v('l1') || '/22222222-2222-4222-8222-222222222222.webp'), 'invalid_input');

select public.set_listing_status(pg_temp.v('l1'), 'PENDING_REVIEW');
select pg_temp.expect_error('alice: cannot approve her own listing',
  format($q$select public.set_listing_status(%L, 'ACTIVE')$q$, pg_temp.v('l1')), 'invalid_transition');
select pg_temp.expect_error('alice: cannot call admin moderation',
  format($q$select public.admin_set_listing_status(%L, 'ACTIVE')$q$, pg_temp.v('l1')), 'forbidden');
select pg_temp.expect_error('alice: cannot raise her own role',
  $q$update public."User" set role = 'ADMIN'$q$, '42501');
select pg_temp.check('alice: get_my_profile returns her email and tier',
  (public.get_my_profile() ->> 'email') = 'alice@app-test.invalid' and (public.get_my_profile() ->> 'tier') = 'BASIC');

-- ─── 4. Bob cannot touch Alice's listing ────────────────────────────────────────

select pg_temp.act_as('bob@app-test.invalid');

select pg_temp.check('bob: cannot see alice''s listing under review',
  pg_temp.count_of(format($q$select 1 from public."Listing" where id = %L$q$, pg_temp.v('l1'))) = 0);
select pg_temp.check('bob: cannot see alice''s draft',
  pg_temp.count_of(format($q$select 1 from public."Listing" where id = %L$q$, pg_temp.v('l2'))) = 0);
select pg_temp.expect_error('bob: cannot edit alice''s listing (function)',
  format($q$select public.update_listing(%L, '{"title":"Hacked by bob"}')$q$, pg_temp.v('l1')), 'forbidden');
select pg_temp.expect_error('bob: cannot edit alice''s listing (direct update)',
  format($q$update public."Listing" set title = 'Hacked' where id = %L$q$, pg_temp.v('l1')), '42501');
select pg_temp.expect_error('bob: cannot change alice''s listing status',
  format($q$select public.set_listing_status(%L, 'DRAFT')$q$, pg_temp.v('l2')), 'forbidden');
select pg_temp.expect_error('bob: cannot delete alice''s listing',
  format($q$select public.delete_listing(%L)$q$, pg_temp.v('l1')), 'forbidden');
select pg_temp.expect_error('bob: cannot add photos to alice''s listing',
  format($q$select public.add_listing_image(%L, %L, 10, 10)$q$, pg_temp.v('l1'), pg_temp.v('img_key')), 'forbidden');
select pg_temp.expect_error('bob: cannot remove alice''s photos',
  format($q$select public.remove_listing_image(%L)$q$, pg_temp.v('img1')), 'not_found|forbidden');
select pg_temp.expect_error('bob: cannot upload into alice''s listing folder',
  format($q$insert into storage.objects (bucket_id, name) values ('xplosale-public', %L)$q$,
         'listings/' || pg_temp.v('l1') || '/33333333-3333-4333-8333-333333333333.webp'), '42501|row-level security');
select pg_temp.expect_error('bob: cannot upload into someone else''s avatar folder',
  $q$insert into storage.objects (bucket_id, name) values ('xplosale-public', 'avatars/00000000-0000-4000-8000-00000000000a/44444444-4444-4444-8444-444444444444.webp')$q$,
  '42501|row-level security');
select pg_temp.expect_error('bob: cannot read alice''s email', 'select email from public."User"', '42501');

-- ─── 5. Approval, chat, report, save, push ─────────────────────────────────────

select pg_temp.act_as('postgres');
update public."Listing" set status = 'ACTIVE' where id = pg_temp.v('l1');   -- the website admin approves
select pg_temp.check('approval: alice gets a LISTING_APPROVED notification',
  exists (select 1 from public."Notification" where "userId" = pg_temp.v('alice') and kind = 'LISTING_APPROVED'
          and payload ->> 'listingId' = pg_temp.v('l1')));

select pg_temp.act_as(null);
select pg_temp.check('anon: approved listing is now public',
  pg_temp.count_of(format($q$select 1 from public."Listing" where id = %L$q$, pg_temp.v('l1'))) = 1);
select pg_temp.check('anon: its photo is visible too',
  pg_temp.count_of(format($q$select 1 from public."ListingImage" where "listingId" = %L$q$, pg_temp.v('l1'))) = 1);

select pg_temp.act_as('bob@app-test.invalid');
select public.register_push_token('bob-device-token-0123456789abcdef', 'android');
select pg_temp.setv('room', public.start_chat('LISTING', pg_temp.v('l1')));
select pg_temp.check('bob: can start a chat with the seller', pg_temp.v('room') is not null);
select pg_temp.check('bob: starting again returns the same room',
  public.start_chat('LISTING', pg_temp.v('l1')) = pg_temp.v('room'));
select pg_temp.setv('msg', public.send_message(pg_temp.v('room'), 'Is the price negotiable?'));
select pg_temp.check('bob: can send a message', pg_temp.v('msg') is not null);
select pg_temp.expect_error('bob: empty message rejected',
  format($q$select public.send_message(%L, '   ')$q$, pg_temp.v('room')), 'invalid_input');
select pg_temp.check('bob: report returns true the first time', public.report_listing(pg_temp.v('l1'), 'SPAM', 'test'));
select pg_temp.check('bob: a second report is ignored', not public.report_listing(pg_temp.v('l1'), 'SPAM', null));
select public.save_listing(pg_temp.v('l1'));
select pg_temp.check('bob: saved listing is listed', pg_temp.count_of('select 1 from public."SavedListing"') = 1);
select pg_temp.expect_error('bob: cannot read push tokens directly', 'select * from public.push_tokens', '42501');

select pg_temp.act_as('alice@app-test.invalid');
select pg_temp.check('alice: sees bob''s message',
  pg_temp.count_of(format($q$select 1 from public."Message" where id = %L$q$, pg_temp.v('msg'))) = 1);
select pg_temp.check('alice: got a MESSAGE notification',
  pg_temp.count_of($q$select 1 from public."Notification" where kind = 'MESSAGE'$q$) = 1);
select pg_temp.expect_error('alice: cannot report her own listing',
  format($q$select public.report_listing(%L, 'SPAM')$q$, pg_temp.v('l1')), 'forbidden');
select pg_temp.check('alice: cannot see bob''s saved listings', pg_temp.count_of('select 1 from public."SavedListing"') = 0);
select pg_temp.check('alice: cannot see bob''s report', pg_temp.count_of('select 1 from public."ListingReport"') = 0);
select public.update_listing(pg_temp.v('l1'), '{"price": 3300000}');
select pg_temp.check('alice: can edit her own listing',
  pg_temp.count_of(format($q$select 1 from public."Listing" where id = %L and price = 3300000$q$, pg_temp.v('l1'))) = 1);
select public.send_message(pg_temp.v('room'), 'Yes, a little.');

select pg_temp.act_as('carol@app-test.invalid');
select pg_temp.check('carol: cannot see someone else''s chat room', pg_temp.count_of('select 1 from public."ChatRoom"') = 0);
select pg_temp.check('carol: cannot see someone else''s messages', pg_temp.count_of('select 1 from public."Message"') = 0);
select pg_temp.expect_error('carol: cannot post into someone else''s chat',
  format($q$select public.send_message(%L, 'hello')$q$, pg_temp.v('room')), 'not_found');
select pg_temp.expect_error('carol: cannot upload into someone else''s chat folder',
  format($q$insert into storage.objects (bucket_id, name) values ('xplosale-private', %L)$q$,
         'chat/' || pg_temp.v('room') || '/55555555-5555-4555-8555-555555555555.webp'), '42501|row-level security');
select pg_temp.check('carol: cannot see others'' notifications', pg_temp.count_of('select 1 from public."Notification"') = 0);
select pg_temp.expect_error('carol: not an employer, cannot post a job',
  $q$select public.create_job('{"title":"Driver needed","description":"Full time driver for a family in Lahore."}')$q$,
  'not_employer');
select pg_temp.expect_error('carol: cannot apply without a resume',
  $q$select public.apply_to_job('nonexistent-job')$q$, 'resume_required');

select pg_temp.act_as('bob@app-test.invalid');
select pg_temp.check('bob: got a PRICE_DROP notification for the saved listing',
  pg_temp.count_of($q$select 1 from public."Notification" where kind = 'PRICE_DROP'$q$) = 1);

select pg_temp.act_as('postgres');
select pg_temp.check('push: bob''s notifications were queued for his device',
  (select count(*) from public.push_outbox where user_id = pg_temp.v('bob')) >= 2);
select pg_temp.check('push: nothing queued for alice (no device registered)',
  (select count(*) from public.push_outbox where user_id = pg_temp.v('alice')) = 0);
select pg_temp.check('push: chat push opens the chat',
  exists (select 1 from public.push_outbox where user_id = pg_temp.v('bob') and data ->> 'type' = 'chat'
          and data ->> 'roomId' = pg_temp.v('room')));

-- Suspended accounts cannot write.
update public."User" set "bannedAt" = now() where id = pg_temp.v('alice');
select pg_temp.act_as('alice@app-test.invalid');
select pg_temp.expect_error('suspended: cannot post a listing',
  $q$select public.create_listing('{"title":"Valid title","description":"long enough description here","price":10,"regionId":"app-test-region"}')$q$,
  'account_suspended');

-- ─── 5b. Account deletion ─────────────────────────────────────────────────────

select pg_temp.act_as(null);
select pg_temp.expect_error('anon: cannot call delete_my_account',
  $q$select public.delete_my_account('DELETE')$q$, '42501');

select pg_temp.act_as('postgres');
update public."User" set "isSuperAdmin" = true where id = 'apptestcarol000000000000';
select pg_temp.act_as('carol@app-test.invalid');
select pg_temp.expect_error('delete: the Super Admin is refused',
  $q$select public.delete_my_account('DELETE')$q$, 'forbidden');
select pg_temp.act_as('postgres');
update public."User" set "isSuperAdmin" = false where id = 'apptestcarol000000000000';

-- Shop orders are only enquiries now: open ones, as customer or as shop owner,
-- must not block deletion.
select pg_temp.act_as('postgres');
insert into public."Shop" (id, "ownerUserId", name, slug, category, type, description, "addressLine", "regionId", status, "updatedAt") values
  ('apptest-shop-alice', pg_temp.v('alice'), 'Alice Shop', 'apptest-shop-alice', 'grocery', 'store', 'x', 'x', 'app-test-region', 'ACTIVE', now()),
  ('apptest-shop-bob',   pg_temp.v('bob'),   'Bob Shop',   'apptest-shop-bob',   'grocery', 'store', 'x', 'x', 'app-test-region', 'ACTIVE', now());
insert into public."ShopProduct" (id, "shopId", name, "updatedAt") values
  ('apptest-prod-alice', 'apptest-shop-alice', 'Tea', now()),
  ('apptest-prod-bob',   'apptest-shop-bob',   'Rice', now());
insert into public."ShopOrder" (id, "shopId", "customerId", "deliveryType", "paymentMethod", status, "totalAmount", "updatedAt") values
  ('apptest-order-1', 'apptest-shop-alice', pg_temp.v('bob'),   'PICKUP', 'CASH', 'PENDING',   0, now()),
  ('apptest-order-2', 'apptest-shop-bob',   pg_temp.v('alice'), 'PICKUP', 'CASH', 'CONFIRMED', 0, now());
insert into public."ShopOrderItem" (id, "orderId", "productId", name, "priceSnapshot") values
  ('apptest-item-1', 'apptest-order-1', 'apptest-prod-alice', 'Tea', 0),
  ('apptest-item-2', 'apptest-order-2', 'apptest-prod-bob',   'Rice', 0);

select pg_temp.act_as('bob@app-test.invalid');
select pg_temp.expect_error('delete: needs the word DELETE',
  $q$select public.delete_my_account('yes')$q$, 'invalid_input');
select pg_temp.check('delete: dry run says it can go ahead and deletes nothing',
  (public.delete_my_account('DELETE', true) ->> 'canDelete')::boolean
  and pg_temp.count_of(format($q$select 1 from public."User" where id = %L$q$, pg_temp.v('bob'))) = 1);
select pg_temp.check('delete: bob deletes his own account',
  (public.delete_my_account('DELETE') ->> 'deleted')::boolean);

select pg_temp.act_as('postgres');
select pg_temp.check('delete: bob''s profile is gone',
  not exists (select 1 from public."User" where id = pg_temp.v('bob')));
select pg_temp.check('delete: bob''s sign-in is gone',
  not exists (select 1 from auth.users where email = 'bob@app-test.invalid'));
select pg_temp.check('delete: bob''s reports, saves and devices are gone',
  not exists (select 1 from public."ListingReport" where "reporterId" = pg_temp.v('bob'))
  and not exists (select 1 from public."SavedListing" where "userId" = pg_temp.v('bob'))
  and not exists (select 1 from public.push_tokens where user_id = pg_temp.v('bob')));
select pg_temp.check('delete: alice and her listing are untouched',
  exists (select 1 from public."User" where id = pg_temp.v('alice'))
  and exists (select 1 from public."Listing" where id = pg_temp.v('l1'))
  and exists (select 1 from auth.users where email = 'alice@app-test.invalid'));
select pg_temp.check('delete: open shop orders did not block it, and bob''s shop and orders are gone',
  not exists (select 1 from public."Shop" where id = 'apptest-shop-bob')
  and not exists (select 1 from public."ShopOrder" where id in ('apptest-order-1', 'apptest-order-2')));
select pg_temp.check('delete: alice''s shop and product are untouched',
  exists (select 1 from public."ShopProduct" where id = 'apptest-prod-alice'));

-- A linked profile promoted to admin loses its app login (no admin rights
-- without the website's TOTP).
update public."User" set role = 'ADMIN' where id = 'apptestdave0000000000000';
select pg_temp.check('admin: promoting a linked profile unlinks its app login',
  (select "authUserId" from public."User" where id = 'apptestdave0000000000000') is null);
select pg_temp.act_as('dave@app-test.invalid');
select pg_temp.check('admin: the old app session has no admin rights', not private.is_admin());
select pg_temp.act_as('postgres');

-- ─── 6. Whole-database guarantees ─────────────────────────────────────────────

select pg_temp.act_as('postgres');
select pg_temp.check('db: no app function reads EscrowTransaction',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'private') and p.prosrc ilike '%EscrowTransaction%'),
  (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosrc ilike '%EscrowTransaction%'));
select pg_temp.check('db: RLS is on for every table in public',
  not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity),
  (select string_agg(tablename, ', ') from pg_tables where schemaname = 'public' and not rowsecurity));
select pg_temp.check('db: anon/authenticated cannot write any public table',
  not exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and grantee in ('anon', 'authenticated')
                and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  (select string_agg(distinct table_name || ':' || grantee || ':' || privilege_type, ', ')
   from information_schema.role_table_grants
   where table_schema = 'public' and grantee in ('anon', 'authenticated')
     and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')));
-- Extension functions (pg_trgm's similarity etc.) are excluded: they read no data.
select pg_temp.check('db: anon cannot execute any app function in public',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
                and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
                and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
     and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
                and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')));
select pg_temp.check('db: every app function is SECURITY DEFINER with a fixed search_path',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'private') and p.prosecdef
                and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')));
