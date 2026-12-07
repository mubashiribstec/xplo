-- Xplosale mobile app: Supabase as the backend.
--
-- The app talks to Supabase directly (Auth, PostgREST, Storage, Realtime)
-- with the public anon key. Everything below is what makes that safe:
--
--   1. Supabase Auth users are linked to the existing "User" rows by email
--      (same IDs, so web and app share one account).
--   2. anon/authenticated lose every table privilege, then get back only
--      SELECT on the columns the app needs; Row Level Security policies decide
--      which rows.
--   3. The app never writes tables directly. Every write is a SECURITY DEFINER
--      function that applies the same rules as the website's API routes
--      (validation, limits, bans, status transitions).
--   4. Storage: uploads only into the caller's own folders; nothing public can
--      write.
--   5. Push: notifications go to a push_outbox; the `push` Edge Function sends
--      them through FCM.
--
-- The website keeps using Prisma as `postgres`/`prisma`, which bypass RLS, so
-- nothing here changes how the site works.
--
-- Requires prisma/migrations/20261207000000_mobile_app_tables to be applied
-- first. Idempotent: safe to run again.

-- ─── 0. Extensions, private schema, settings ────────────────────────────────

-- pg_net lets the database call the push Edge Function. (Local test databases
-- provide a stand-in `net` schema instead; see supabase/tests/supabase-shim.sql.)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- Non-secret, per-project settings (functions URL, storage public base URL).
-- Filled in per environment; see supabase/README.md.
create table if not exists private.settings (
  key   text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated;

-- Functions created by postgres in public are not callable by the API roles
-- unless granted below.
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema private revoke execute on functions from public, anon, authenticated;

-- ─── 1. Helpers ─────────────────────────────────────────────────────────────

-- cuid-shaped id (25 chars, starts with "c"), like Prisma's @default(cuid()).
create or replace function private.new_id() returns text
language sql volatile set search_path = '' as $$
  select 'c' || left(replace(gen_random_uuid()::text, '-', ''), 24)
$$;

create or replace function private.setting(p_key text) returns text
language sql stable security definer set search_path = '' as $$
  select value from private.settings where key = p_key
$$;

-- The "User".id of the signed-in caller, or null.
create or replace function private.app_user_id() returns text
language sql stable security definer set search_path = '' as $$
  select u.id from public."User" u where u."authUserId" = auth.uid()
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select u.role = 'ADMIN'
       and (u."bannedAt" is null or (u."bannedUntil" is not null and u."bannedUntil" <= now()))
    from public."User" u where u."authUserId" = auth.uid()
  ), false)
$$;

create or replace function private.my_seller_profile_id() returns text
language sql stable security definer set search_path = '' as $$
  select sp.id from public."SellerProfile" sp
  join public."User" u on u.id = sp."userId"
  where u."authUserId" = auth.uid()
$$;

create or replace function private.is_banned(u public."User") returns boolean
language sql stable set search_path = '' as $$
  select u."bannedAt" is not null and (u."bannedUntil" is null or u."bannedUntil" > now())
$$;

-- The caller's "User" row; raises if signed out or suspended.
create or replace function private.require_user() returns public."User"
language plpgsql stable security definer set search_path = '' as $$
declare
  u public."User";
begin
  select * into u from public."User" where "authUserId" = auth.uid();
  if u.id is null then
    raise exception using errcode = '28000', message = 'not_signed_in', detail = 'Sign in first.';
  end if;
  if private.is_banned(u) then
    raise exception using errcode = '42501', message = 'account_suspended', detail = 'Your account is suspended.';
  end if;
  return u;
end $$;

-- Mirrors src/lib/tier.ts getUserTier.
create or replace function private.user_tier(u public."User") returns text
language sql stable set search_path = '' as $$
  select case
    when u.role in ('ADMIN', 'PARTNER') or u."isPartner" then 'PARTNER'
    when u."hasVerifiedBadge" or u."verificationStatus" = 'VERIFIED' then 'VERIFIED'
    else 'BASIC'
  end
$$;

-- Mirrors src/lib/marketplace-categories.ts toMarketplaceCategory.
create or replace function private.marketplace_category(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p in ('Vehicles', 'Mobiles', 'Electronics', 'Property', 'Home & Living',
               'Appliances', 'Fashion', 'Gaming', 'Other') then p
    else case lower(btrim(coalesce(p, '')))
      when 'real_estate' then 'Property'
      when 'property'    then 'Property'
      when 'cars'        then 'Vehicles'
      when 'vehicles'    then 'Vehicles'
      when 'mobiles'     then 'Mobiles'
      when 'electronics' then 'Electronics'
      else null
    end
  end
$$;

create or replace function private.fail(p_code text, p_detail text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_code, detail = p_detail;
end $$;

-- Strict jsonb readers: wrong types become a clean validation error.
create or replace function private.j_num(p jsonb, k text) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or not (p ? k) or jsonb_typeof(p -> k) = 'null' then return null; end if;
  if jsonb_typeof(p -> k) <> 'number' then
    perform private.fail('invalid_input', k || ' must be a number.');
  end if;
  return (p ->> k)::numeric;
end $$;

create or replace function private.j_int(p jsonb, k text) returns integer
language plpgsql immutable set search_path = '' as $$
declare v numeric := private.j_num(p, k);
begin
  if v is null then return null; end if;
  if v <> trunc(v) then perform private.fail('invalid_input', k || ' must be a whole number.'); end if;
  return v::integer;
end $$;

create or replace function private.j_bool(p jsonb, k text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or not (p ? k) or jsonb_typeof(p -> k) = 'null' then return null; end if;
  if jsonb_typeof(p -> k) <> 'boolean' then
    perform private.fail('invalid_input', k || ' must be true or false.');
  end if;
  return (p ->> k)::boolean;
end $$;

create or replace function private.j_text(p jsonb, k text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or not (p ? k) or jsonb_typeof(p -> k) = 'null' then return null; end if;
  if jsonb_typeof(p -> k) <> 'string' then
    perform private.fail('invalid_input', k || ' must be text.');
  end if;
  return btrim(p ->> k);
end $$;

-- ─── 2. Link Supabase Auth users to "User" profiles ─────────────────────────
-- Runs when an auth user is created or confirms their email. Only confirmed
-- emails are linked (Google sign-in is confirmed at once; email/password after
-- the confirmation link), so nobody can claim an existing profile by signing
-- up with someone else's address.

create or replace function private.link_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id     text;
  v_name   text;
  v_avatar text;
begin
  if new.email is null or new.email_confirmed_at is null then
    return new;
  end if;
  if exists (select 1 from public."User" where "authUserId" = new.id) then
    return new;
  end if;

  v_name   := left(nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')), ''), 100);
  v_avatar := nullif(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'), '');

  update public."User"
     set "authUserId"    = new.id,
         "emailVerified" = coalesce("emailVerified", new.email_confirmed_at),
         name            = coalesce(name, v_name),
         image           = coalesce(image, v_avatar),
         "updatedAt"     = now()
   where lower(email) = lower(new.email)
     and "authUserId" is null
  returning id into v_id;

  if v_id is null then
    insert into public."User" (id, email, "emailVerified", name, image, "authUserId", "updatedAt")
    values (private.new_id(), lower(new.email), new.email_confirmed_at, v_name, v_avatar, new.id, now());
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_link on auth.users;
create trigger on_auth_user_link
  after insert or update of email_confirmed_at, email on auth.users
  for each row execute function private.link_auth_user();

-- ─── 3. Privileges: start from nothing ──────────────────────────────────────

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- RLS on for every table in public, including ones added later by Prisma
-- (re-run this file after new migrations). With RLS on and no policy, a table
-- is closed to the API. The website's database role bypasses RLS.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and not rowsecurity loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- Public profile fields only. Phone, email, CNIC hash, TOTP, password hash,
-- addresses and ban details are never readable through the API; the owner
-- gets their own through get_my_profile().
grant select (id, name, image, username, "hasVerifiedBadge", "isPartner",
              "hasShopkeeperBadge", "verificationStatus", "createdAt")
  on public."User" to anon, authenticated;

grant select on public."Region"       to anon, authenticated;
grant select on public."Plan"         to anon, authenticated;
grant select on public.app_config     to anon, authenticated;

grant select (id, "userId", "agentTier", bio, "sellerRatingAvg", "sellerRatingCount",
              "responseRate", "lastActiveAt", badges)
  on public."SellerProfile" to anon, authenticated;

grant select on public."Listing"      to anon, authenticated;
grant select on public."ListingImage" to anon, authenticated;
grant select on public."JobPosting"   to anon, authenticated;
grant select on public."ShopProduct"  to anon, authenticated;

grant select (id, name, industry, size, "websiteUrl", "logoUrl", "regionId",
              "verifiedEmployer", "createdAt")
  on public."Company" to anon, authenticated;

-- Shop payment details stay readable: buyers pay sellers directly.
grant select (id, "ownerUserId", name, slug, category, type, description, "addressLine",
              "regionId", "countryCode", website, "contactPhone", lat, lng, status,
              "verifiedShop", featured, "bannerUrl", "createdAt", "updatedAt",
              "bankName", "bankAccountTitle", "bankAccountNumber", "jazzcashNumber",
              "easipaisaNumber", "acceptsCash", "acceptsDelivery", "deliveryNotes",
              "workingHours")
  on public."Shop" to anon, authenticated;

-- Signed-in only.
grant select on public."ChatRoom"         to authenticated;
grant select on public."Message"          to authenticated;
grant select on public."Notification"     to authenticated;
grant select on public."SavedListing"     to authenticated;
grant select on public."ListingReport"    to authenticated;
grant select (id, "userId", headline, summary, "currentRoleTitle", "openToWork",
              "expectedSalaryMin", "expectedSalaryMax", currency)
  on public."JobSeekerProfile" to authenticated;
grant select (id, "jobPostingId", status, "coverLetter", "createdAt")
  on public."Application" to authenticated;

-- ─── 4. Row Level Security policies ─────────────────────────────────────────

do $$
declare r record;
begin
  -- Drop this file's earlier policies so re-running gives one clean set.
  for r in select schemaname, tablename, policyname from pg_policies
           where (schemaname = 'public' or schemaname = 'storage') and policyname like 'app:%'
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

create policy "app: public profiles" on public."User"
  for select to anon, authenticated using (true);
create policy "app: regions" on public."Region"
  for select to anon, authenticated using (true);
create policy "app: plans" on public."Plan"
  for select to anon, authenticated using (true);
create policy "app: app config" on public.app_config
  for select to anon, authenticated using (true);
create policy "app: seller profiles" on public."SellerProfile"
  for select to anon, authenticated using (true);
create policy "app: companies" on public."Company"
  for select to anon, authenticated using (true);

create policy "app: live listings" on public."Listing"
  for select to anon, authenticated
  using (status in ('ACTIVE', 'SOLD'));
create policy "app: own listings" on public."Listing"
  for select to authenticated
  using ("sellerProfileId" = private.my_seller_profile_id());
create policy "app: admins see all listings" on public."Listing"
  for select to authenticated using (private.is_admin());

-- Images follow their listing's visibility (the Listing policies apply inside).
create policy "app: listing images" on public."ListingImage"
  for select to anon, authenticated
  using (exists (select 1 from public."Listing" l where l.id = "listingId"));

create policy "app: live jobs" on public."JobPosting"
  for select to anon, authenticated using (status = 'ACTIVE');
create policy "app: own jobs" on public."JobPosting"
  for select to authenticated using ("postedByUserId" = private.app_user_id());
create policy "app: admins see all jobs" on public."JobPosting"
  for select to authenticated using (private.is_admin());

create policy "app: live shops" on public."Shop"
  for select to anon, authenticated using (status = 'ACTIVE');
create policy "app: own shops" on public."Shop"
  for select to authenticated using ("ownerUserId" = private.app_user_id());
create policy "app: admins see all shops" on public."Shop"
  for select to authenticated using (private.is_admin());

create policy "app: shop products" on public."ShopProduct"
  for select to anon, authenticated
  using (
    (not "isHidden" and exists (select 1 from public."Shop" s where s.id = "shopId" and s.status = 'ACTIVE'))
    or exists (select 1 from public."Shop" s where s.id = "shopId" and s."ownerUserId" = private.app_user_id())
  );

create policy "app: my chat rooms" on public."ChatRoom"
  for select to authenticated
  using (private.app_user_id() in ("participantAId", "participantBId"));

create policy "app: messages in my rooms" on public."Message"
  for select to authenticated
  using (exists (select 1 from public."ChatRoom" r where r.id = "roomId"));

create policy "app: my notifications" on public."Notification"
  for select to authenticated using ("userId" = private.app_user_id());

create policy "app: my saved listings" on public."SavedListing"
  for select to authenticated using ("userId" = private.app_user_id());

create policy "app: my reports" on public."ListingReport"
  for select to authenticated using ("reporterId" = private.app_user_id());
create policy "app: admins see reports" on public."ListingReport"
  for select to authenticated using (private.is_admin());

create policy "app: my job seeker profile" on public."JobSeekerProfile"
  for select to authenticated using ("userId" = private.app_user_id());

create policy "app: my applications" on public."Application"
  for select to authenticated using ("applicantUserId" = private.app_user_id());

-- push_tokens / push_outbox: no policies, no grants. Functions only.

-- Realtime: new messages and notifications stream to the app (RLS applies).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'Message') then
      alter publication supabase_realtime add table public."Message";
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'Notification') then
      alter publication supabase_realtime add table public."Notification";
    end if;
  end if;
end $$;

-- ─── 5. Write functions (the app's only way to change data) ─────────────────

-- 5.1 Profile ---------------------------------------------------------------

create or replace function public.get_my_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u       public."User";
  v_tier  text;
  v_sp    text;
  v_count integer;
begin
  select * into u from public."User" where "authUserId" = auth.uid();
  if u.id is null then
    perform private.fail('not_signed_in', 'Sign in first.');
  end if;
  v_tier := private.user_tier(u);
  select id into v_sp from public."SellerProfile" where "userId" = u.id;
  select count(*) into v_count from public."Listing"
   where "sellerProfileId" = v_sp and status in ('DRAFT', 'PENDING_REVIEW', 'ACTIVE');
  return jsonb_build_object(
    'id', u.id,
    'name', u.name,
    'email', u.email,
    'phone', u.phone,
    'image', u.image,
    'city', u.city,
    'languagePref', u."languagePref",
    'role', u.role,
    'tier', v_tier,
    'verificationStatus', u."verificationStatus",
    'hasVerifiedBadge', u."hasVerifiedBadge",
    'banned', private.is_banned(u),
    'sellerProfileId', v_sp,
    'openListings', v_count,
    'listingLimit', case v_tier when 'BASIC' then 2 when 'VERIFIED' then 20 else null end,
    'canPostJobs', u.role in ('PARTNER', 'ADMIN')
                   and exists (select 1 from public."EmployerProfile" e where e."userId" = u.id),
    'hasResume', exists (select 1 from public."JobSeekerProfile" j where j."userId" = u.id and j."resumeUrl" is not null),
    'createdAt', u."createdAt"
  );
end $$;

create or replace function public.update_my_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u      public."User" := private.require_user();
  v_name text := private.j_text(p, 'name');
  v_city text := private.j_text(p, 'city');
  v_lang text := private.j_text(p, 'languagePref');
  v_img  text := private.j_text(p, 'image');
  v_base text := private.setting('storage_public_base');
begin
  if p ? 'name' and (v_name is null or length(v_name) not between 1 and 100) then
    perform private.fail('invalid_input', 'Name must be 1 to 100 characters.');
  end if;
  if v_city is not null and length(v_city) > 100 then
    perform private.fail('invalid_input', 'City is too long.');
  end if;
  if v_lang is not null and v_lang not in ('en', 'ur') then
    perform private.fail('invalid_input', 'Language must be en or ur.');
  end if;
  -- Only a photo the caller uploaded to their own avatar folder.
  if v_img is not null and (v_base is null
       or not starts_with(v_img, v_base || '/xplosale-public/avatars/' || auth.uid()::text || '/')
       or substr(v_img, length(v_base || '/xplosale-public/avatars/' || auth.uid()::text || '/') + 1)
            !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$') then
    perform private.fail('invalid_input', 'Upload the photo to your avatar folder first.');
  end if;

  update public."User" set
    name           = case when p ? 'name' then v_name else name end,
    city           = case when p ? 'city' then v_city else city end,
    "languagePref" = coalesce(v_lang, "languagePref"),
    image          = case when p ? 'image' then v_img else image end,
    "updatedAt"    = now()
  where id = u.id;
  return public.get_my_profile();
end $$;

-- 5.2 Listings ----------------------------------------------------------------

create or replace function private.check_listing_fields(p jsonb, p_partial boolean) returns void
language plpgsql set search_path = '' as $$
declare
  v_title text := private.j_text(p, 'title');
  v_desc  text := private.j_text(p, 'description');
  v_price numeric := private.j_num(p, 'price');
begin
  if (not p_partial or p ? 'title') and (v_title is null or length(v_title) not between 5 and 200) then
    perform private.fail('invalid_input', 'Title must be 5 to 200 characters.');
  end if;
  if (not p_partial or p ? 'description') and (v_desc is null or length(v_desc) not between 20 and 5000) then
    perform private.fail('invalid_input', 'Description must be 20 to 5000 characters.');
  end if;
  if (not p_partial or p ? 'price') and (v_price is null or v_price <= 0) then
    perform private.fail('invalid_input', 'Price must be more than 0.');
  end if;
  if p ? 'regionId' and (private.j_text(p, 'regionId') is null
       or not exists (select 1 from public."Region" r where r.id = private.j_text(p, 'regionId'))) then
    perform private.fail('invalid_input', 'Pick a location.');
  end if;
  if private.j_text(p, 'propertyType') is not null
     and private.j_text(p, 'propertyType') not in ('HOUSE', 'APARTMENT', 'PLOT', 'COMMERCIAL', 'OTHER') then
    perform private.fail('invalid_input', 'Unknown property type.');
  end if;
  if coalesce(private.j_int(p, 'beds'), 1) <= 0 or coalesce(private.j_int(p, 'baths'), 1) <= 0 then
    perform private.fail('invalid_input', 'Beds and baths must be more than 0.');
  end if;
  if coalesce(private.j_num(p, 'areaValue'), 1) <= 0 then
    perform private.fail('invalid_input', 'Area must be more than 0.');
  end if;
  if length(coalesce(private.j_text(p, 'areaUnit'), '')) > 20 then
    perform private.fail('invalid_input', 'Area unit is too long.');
  end if;
  if private.j_text(p, 'condition') is not null
     and private.j_text(p, 'condition') not in ('NEW', 'USED', 'REFURBISHED') then
    perform private.fail('invalid_input', 'Unknown condition.');
  end if;
  if private.j_text(p, 'sellerType') is not null
     and private.j_text(p, 'sellerType') not in ('PRIVATE', 'BUSINESS') then
    perform private.fail('invalid_input', 'Unknown seller type.');
  end if;
  if coalesce(private.j_num(p, 'deliveryCost'), 0) < 0 then
    perform private.fail('invalid_input', 'Delivery cost cannot be negative.');
  end if;
  perform private.j_num(p, 'lat'), private.j_num(p, 'lng'),
          private.j_bool(p, 'negotiable'), private.j_bool(p, 'urgent'),
          private.j_bool(p, 'deliveryAvailable');
end $$;

-- Mirrors POST /api/listings: creates a DRAFT; submit_listing sends it for review.
create or replace function public.create_listing(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u       public."User" := private.require_user();
  v_tier  text := private.user_tier(u);
  v_limit integer := case private.user_tier(u) when 'BASIC' then 2 when 'VERIFIED' then 20 else null end;
  v_cat   text;
  v_sp    text;
  v_open  integer;
  v_id    text := private.new_id();
begin
  if 'MARKETPLACE' = any (u."bannedSections") then
    perform private.fail('banned_section', 'You are not allowed to post in the marketplace.');
  end if;
  if not (p ? 'regionId') then
    perform private.fail('invalid_input', 'Pick a location.');
  end if;
  perform private.check_listing_fields(p, false);

  v_cat := private.marketplace_category(coalesce(private.j_text(p, 'category'), 'Property'));
  if v_cat is null then
    perform private.fail('invalid_input', 'Unknown category.');
  end if;
  if v_cat = any (u."bannedMarketplaceCategories") then
    perform private.fail('banned_category', 'You are not allowed to post in this category.');
  end if;

  insert into public."SellerProfile" (id, "userId") values (private.new_id(), u.id)
  on conflict ("userId") do nothing;
  select id into v_sp from public."SellerProfile" where "userId" = u.id;

  -- Serialise this seller's creates so two parallel calls can't beat the limit.
  perform pg_advisory_xact_lock(hashtext('create_listing:' || v_sp));

  if (select count(*) from public."Listing"
      where "sellerProfileId" = v_sp and "createdAt" > now() - interval '1 hour') >= 10 then
    perform private.fail('rate_limited', 'Too many listings created. Please try again later.');
  end if;

  select count(*) into v_open from public."Listing"
   where "sellerProfileId" = v_sp and status in ('DRAFT', 'PENDING_REVIEW', 'ACTIVE');
  if v_limit is not null and v_open >= v_limit then
    perform private.fail('listing_limit',
      format('%s accounts can have %s open listings. Verify your account for more.', initcap(v_tier), v_limit));
  end if;

  insert into public."Listing" (
    id, "sellerProfileId", category, title, description, price, "regionId",
    "propertyType", beds, baths, "areaValue", "areaUnit", lat, lng, condition,
    negotiable, urgent, "sellerType", "deliveryAvailable", "deliveryCost",
    status, "expiresAt", "updatedAt"
  ) values (
    v_id, v_sp, v_cat, private.j_text(p, 'title'), private.j_text(p, 'description'),
    private.j_num(p, 'price'), private.j_text(p, 'regionId'),
    private.j_text(p, 'propertyType')::public."PropertyType",
    private.j_int(p, 'beds'), private.j_int(p, 'baths'),
    private.j_num(p, 'areaValue')::double precision, private.j_text(p, 'areaUnit'),
    private.j_num(p, 'lat')::double precision, private.j_num(p, 'lng')::double precision,
    private.j_text(p, 'condition'),
    coalesce(private.j_bool(p, 'negotiable'), true),
    coalesce(private.j_bool(p, 'urgent'), false),
    coalesce(private.j_text(p, 'sellerType'), 'PRIVATE'),
    coalesce(private.j_bool(p, 'deliveryAvailable'), false),
    private.j_num(p, 'deliveryCost'),
    'DRAFT',
    now() + make_interval(days => case v_tier when 'BASIC' then 7 else 30 end),
    now()
  );
  return v_id;
end $$;

-- Locks and returns a listing the caller owns (or any listing, for admins).
create or replace function private.owned_listing(p_id text) returns public."Listing"
language plpgsql security definer set search_path = '' as $$
declare
  l public."Listing";
begin
  select * into l from public."Listing" where id = p_id for update;
  if l.id is null then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if l."sellerProfileId" is distinct from private.my_seller_profile_id() and not private.is_admin() then
    perform private.fail('forbidden', 'This is not your listing.');
  end if;
  return l;
end $$;

-- Mirrors PATCH /api/listings/[id] (field edits; price drops notify savers).
create or replace function public.update_listing(p_id text, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u       public."User" := private.require_user();
  l       public."Listing" := private.owned_listing(p_id);
  v_price numeric := private.j_num(p, 'price');
begin
  perform private.check_listing_fields(p, true);

  if v_price is not null and l.price > v_price then
    insert into public."ListingPriceHistory" (id, "listingId", "oldPrice", "newPrice")
    values (private.new_id(), l.id, l.price, v_price);
    insert into public."Notification" (id, "userId", kind, payload)
    select private.new_id(), s."userId", 'PRICE_DROP',
           jsonb_build_object('listingId', l.id, 'title', l.title, 'oldPrice', l.price,
                              'newPrice', v_price, 'currency', l.currency)
    from public."SavedListing" s where s."listingId" = l.id;
  end if;

  update public."Listing" set
    title               = coalesce(private.j_text(p, 'title'), title),
    description         = coalesce(private.j_text(p, 'description'), description),
    price               = coalesce(v_price, price),
    "regionId"          = coalesce(private.j_text(p, 'regionId'), "regionId"),
    "propertyType"      = coalesce(private.j_text(p, 'propertyType')::public."PropertyType", "propertyType"),
    beds                = coalesce(private.j_int(p, 'beds'), beds),
    baths               = coalesce(private.j_int(p, 'baths'), baths),
    "areaValue"         = coalesce(private.j_num(p, 'areaValue')::double precision, "areaValue"),
    "areaUnit"          = coalesce(private.j_text(p, 'areaUnit'), "areaUnit"),
    lat                 = coalesce(private.j_num(p, 'lat')::double precision, lat),
    lng                 = coalesce(private.j_num(p, 'lng')::double precision, lng),
    condition           = coalesce(private.j_text(p, 'condition'), condition),
    negotiable          = coalesce(private.j_bool(p, 'negotiable'), negotiable),
    urgent              = coalesce(private.j_bool(p, 'urgent'), urgent),
    "sellerType"        = coalesce(private.j_text(p, 'sellerType'), "sellerType"),
    "deliveryAvailable" = coalesce(private.j_bool(p, 'deliveryAvailable'), "deliveryAvailable"),
    "deliveryCost"      = coalesce(private.j_num(p, 'deliveryCost'), "deliveryCost"),
    "updatedAt"         = now()
  where id = l.id;
end $$;

-- Owner status changes, same transitions the website allows.
create or replace function public.set_listing_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  l public."Listing" := private.owned_listing(p_id);
begin
  if not (
       (l.status = 'DRAFT'    and p_status = 'PENDING_REVIEW')
    or (l.status = 'REJECTED' and p_status = 'DRAFT')
    or (l.status = 'ACTIVE'   and p_status = 'SOLD')
    or (l.status = 'SOLD'     and p_status = 'ACTIVE')
    or (l.status = 'EXPIRED'  and p_status = 'ACTIVE')
  ) then
    perform private.fail('invalid_transition', 'This status change is not allowed.');
  end if;
  update public."Listing" set status = p_status::public."ListingStatus", "updatedAt" = now()
  where id = l.id;
end $$;

-- Mirrors the "renew" action: ACTIVE or EXPIRED listings get a fresh expiry.
create or replace function public.renew_listing(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  l public."Listing" := private.owned_listing(p_id);
  s public."User";
begin
  if l.status not in ('ACTIVE', 'EXPIRED') then
    perform private.fail('invalid_transition', 'Only active or expired listings can be renewed.');
  end if;
  select usr.* into s from public."User" usr
  join public."SellerProfile" sp on sp."userId" = usr.id where sp.id = l."sellerProfileId";
  update public."Listing" set
    "expiresAt" = now() + make_interval(days => case private.user_tier(s) when 'BASIC' then 7 else 30 end),
    "renewedAt" = now(),
    "updatedAt" = now()
  where id = l.id;
end $$;

create or replace function public.delete_listing(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  l public."Listing" := private.owned_listing(p_id);
begin
  if exists (select 1 from public."EscrowTransaction" e
             where e."listingId" = l.id and e.status in ('HELD', 'DISPUTED')) then
    perform private.fail('conflict', 'This listing has an open dispute and cannot be deleted yet.');
  end if;
  delete from public."Listing" where id = l.id;
end $$;

-- Photos are uploaded to Storage first (xplosale-public/listings/<id>/<uuid>.webp,
-- the same folder the website uses), then registered here.
create or replace function public.add_listing_image(p_listing_id text, p_key text, p_width integer, p_height integer)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  u     public."User" := private.require_user();
  l     public."Listing" := private.owned_listing(p_listing_id);
  v_id  text := private.new_id();
  v_ord integer;
begin
  if p_key !~ ('^listings/' || l.id || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$') then
    perform private.fail('invalid_input', 'Invalid image key.');
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    perform private.fail('invalid_input', 'Invalid image size.');
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'xplosale-public' and o.name = p_key) then
    perform private.fail('invalid_input', 'Upload the photo first.');
  end if;
  if (select count(*) from public."ListingImage" where "listingId" = l.id) >= 10 then
    perform private.fail('image_limit', 'Maximum 10 images per listing.');
  end if;
  if exists (select 1 from public."ListingImage" where "listingId" = l.id and url = p_key) then
    perform private.fail('invalid_input', 'This photo is already on the listing.');
  end if;
  select coalesce(max("order") + 1, 0) into v_ord from public."ListingImage" where "listingId" = l.id;
  insert into public."ListingImage" (id, "listingId", url, "order", width, height)
  values (v_id, l.id, p_key, v_ord, p_width, p_height);
  return v_id;
end $$;

create or replace function public.remove_listing_image(p_image_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u   public."User" := private.require_user();
  v_l text;
begin
  select "listingId" into v_l from public."ListingImage" where id = p_image_id;
  if v_l is null then
    perform private.fail('not_found', 'Photo not found.');
  end if;
  perform private.owned_listing(v_l);
  delete from public."ListingImage" where id = p_image_id;
end $$;

-- Mirrors POST /api/listings/[id]/report (5 reports per hour).
create or replace function public.report_listing(p_listing_id text, p_reason text, p_details text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  l public."Listing";
  v_rows integer;
begin
  if p_reason is null or p_reason not in ('SPAM', 'FRAUD', 'MISLEADING', 'PROHIBITED', 'DUPLICATE', 'OTHER') then
    perform private.fail('invalid_input', 'Pick a reason.');
  end if;
  if length(coalesce(p_details, '')) > 500 then
    perform private.fail('invalid_input', 'Details must be 500 characters or fewer.');
  end if;
  select * into l from public."Listing" where id = p_listing_id;
  if l.id is null or l.status <> 'ACTIVE' then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  if l."sellerProfileId" = private.my_seller_profile_id() then
    perform private.fail('forbidden', 'You cannot report your own listing.');
  end if;
  if (select count(*) from public."ListingReport"
      where "reporterId" = u.id and "createdAt" > now() - interval '1 hour') >= 5 then
    perform private.fail('rate_limited', 'Too many reports. Please try again later.');
  end if;
  insert into public."ListingReport" (id, "listingId", "reporterId", reason, details)
  values (private.new_id(), l.id, u.id, p_reason::public."ReportReason", nullif(btrim(p_details), ''))
  on conflict ("listingId", "reporterId") do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

create or replace function public.save_listing(p_listing_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  v_rows integer;
begin
  if not exists (select 1 from public."Listing" where id = p_listing_id and status in ('ACTIVE', 'SOLD')) then
    perform private.fail('not_found', 'Listing not found.');
  end if;
  insert into public."SavedListing" (id, "userId", "listingId")
  values (private.new_id(), u.id, p_listing_id)
  on conflict ("userId", "listingId") do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    update public."Listing" set "savedCount" = "savedCount" + 1 where id = p_listing_id;
  end if;
end $$;

create or replace function public.unsave_listing(p_listing_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  v_rows integer;
begin
  delete from public."SavedListing" where "userId" = u.id and "listingId" = p_listing_id;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    update public."Listing" set "savedCount" = greatest("savedCount" - 1, 0) where id = p_listing_id;
  end if;
end $$;

-- Admin moderation from the app (the website's admin panel does the same).
create or replace function public.admin_set_listing_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    perform private.fail('forbidden', 'Admins only.');
  end if;
  if p_status not in ('ACTIVE', 'REJECTED', 'PENDING_REVIEW', 'EXPIRED') then
    perform private.fail('invalid_input', 'Unknown status.');
  end if;
  update public."Listing" set status = p_status::public."ListingStatus", "updatedAt" = now() where id = p_id;
  if not found then
    perform private.fail('not_found', 'Listing not found.');
  end if;
end $$;

-- 5.3 Chat --------------------------------------------------------------------

-- Mirrors POST /api/chat/rooms: LISTING and SHOP_INQUIRY rooms only.
create or replace function public.start_chat(p_context_type text, p_context_id text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u       public."User" := private.require_user();
  v_other text;
  v_a     text;
  v_b     text;
  v_room  text;
begin
  if p_context_type = 'LISTING' then
    select sp."userId" into v_other from public."Listing" l
    join public."SellerProfile" sp on sp.id = l."sellerProfileId"
    where l.id = p_context_id and l.status = 'ACTIVE';
  elsif p_context_type = 'SHOP_INQUIRY' then
    select s."ownerUserId" into v_other from public."Shop" s
    where s.id = p_context_id and s.status = 'ACTIVE';
  else
    perform private.fail('invalid_input', 'Unknown chat type.');
  end if;
  if v_other is null then
    perform private.fail('not_found', 'Not found or no longer available.');
  end if;
  if v_other = u.id then
    perform private.fail('invalid_input', 'You cannot message yourself.');
  end if;

  v_a := least(u.id, v_other);
  v_b := greatest(u.id, v_other);
  insert into public."ChatRoom" (id, "contextType", "contextId", "participantAId", "participantBId")
  values (private.new_id(), p_context_type::public."ChatContext", p_context_id, v_a, v_b)
  on conflict ("contextType", "contextId", "participantAId", "participantBId") do nothing;
  select id into v_room from public."ChatRoom"
   where "contextType" = p_context_type::public."ChatContext" and "contextId" = p_context_id
     and "participantAId" = v_a and "participantBId" = v_b;
  return v_room;
end $$;

-- Mirrors POST /api/chat/rooms/[id]/messages (60 per minute, 4000 chars).
-- p_attachment_key: an object already uploaded to xplosale-private/chat/<roomId>/.
create or replace function public.send_message(p_room_id text, p_body text, p_attachment_key text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  u       public."User";
  r       public."ChatRoom";
  v_body  text := btrim(coalesce(p_body, ''));
  v_id    text := private.new_id();
  v_other text;
begin
  select * into u from public."User" where "authUserId" = auth.uid();
  if u.id is null then
    perform private.fail('not_signed_in', 'Sign in first.');
  end if;
  select * into r from public."ChatRoom" where id = p_room_id;
  if r.id is null or u.id not in (r."participantAId", r."participantBId") then
    perform private.fail('not_found', 'Chat not found.');
  end if;
  -- Suspended users may still write to support.
  if private.is_banned(u) and r."contextType" <> 'ADMIN_DM' then
    perform private.fail('account_suspended', 'Your account is suspended.');
  end if;
  if p_attachment_key is null and length(v_body) = 0 then
    perform private.fail('invalid_input', 'Write a message.');
  end if;
  if length(v_body) > 4000 then
    perform private.fail('invalid_input', 'Messages can be up to 4000 characters.');
  end if;
  if p_attachment_key is not null and (
       p_attachment_key !~ ('^chat/' || r.id || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png|pdf)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'xplosale-private' and o.name = p_attachment_key)) then
    perform private.fail('invalid_input', 'Upload the attachment first.');
  end if;
  if (select count(*) from public."Message"
      where "senderId" = u.id and "createdAt" > now() - interval '1 minute') >= 60 then
    perform private.fail('rate_limited', 'Too many messages. Wait a moment.');
  end if;

  insert into public."Message" (id, "roomId", "senderId", body, kind, metadata)
  values (v_id, r.id, u.id, v_body,
          case when p_attachment_key is null then 'TEXT' else 'ATTACHMENT' end::public."MessageKind",
          case when p_attachment_key is null then null else jsonb_build_object('key', p_attachment_key) end);

  v_other := case when r."participantAId" = u.id then r."participantBId" else r."participantAId" end;
  insert into public."Notification" (id, "userId", kind, payload)
  values (private.new_id(), v_other, 'MESSAGE',
          jsonb_build_object('roomId', r.id, 'messageId', v_id, 'senderName', coalesce(u.name, ''),
                             'preview', left(case when v_body = '' then 'Attachment' else v_body end, 100)));
  return v_id;
end $$;

create or replace function public.mark_notifications_read(p_ids text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me text := private.app_user_id();
begin
  if v_me is null then
    perform private.fail('not_signed_in', 'Sign in first.');
  end if;
  update public."Notification" set "readAt" = now()
  where "userId" = v_me and "readAt" is null and (p_ids is null or id = any (p_ids));
end $$;

-- 5.4 Jobs --------------------------------------------------------------------

-- A resume uploaded to xplosale-private/resumes/<User.id>/<uuid>.pdf (the
-- website's own resume folder) becomes the caller's resume.
create or replace function public.set_my_resume(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
begin
  if p_key !~ ('^resumes/' || u.id || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'xplosale-private' and o.name = p_key) then
    perform private.fail('invalid_input', 'Upload the PDF first.');
  end if;
  insert into public."JobSeekerProfile" (id, "userId", "resumeUrl")
  values (private.new_id(), u.id, p_key)
  on conflict ("userId") do update set "resumeUrl" = excluded."resumeUrl";
end $$;

-- Mirrors POST /api/jobs/[id]/apply.
create or replace function public.apply_to_job(p_job_id text, p_cover_letter text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u      public."User" := private.require_user();
  js     public."JobSeekerProfile";
  j      public."JobPosting";
  v_app  text := private.new_id();
  v_room text;
  v_a    text;
  v_b    text;
  v_rows integer;
begin
  if length(coalesce(p_cover_letter, '')) > 2000 then
    perform private.fail('invalid_input', 'Cover letter must be 2000 characters or fewer.');
  end if;
  select * into js from public."JobSeekerProfile" where "userId" = u.id;
  if js.id is null or js."resumeUrl" is null then
    perform private.fail('resume_required', 'Upload a resume first.');
  end if;
  if (select count(*) from public."Application"
      where "applicantUserId" = u.id and "createdAt" > now() - interval '1 hour') >= 30 then
    perform private.fail('rate_limited', 'Too many applications submitted. Please try again later.');
  end if;
  if private.user_tier(u) = 'BASIC' and (select count(*) from public."Application"
      where "applicantUserId" = u.id and "createdAt" >= date_trunc('day', now())) >= 10 then
    perform private.fail('daily_limit', 'Daily application limit reached (10 a day for Basic accounts).');
  end if;
  select * into j from public."JobPosting" where id = p_job_id;
  if j.id is null then
    perform private.fail('not_found', 'Job not found.');
  end if;
  if j.status <> 'ACTIVE' then
    perform private.fail('closed', 'This job is not accepting applications.');
  end if;
  if j."postedByUserId" = u.id then
    perform private.fail('invalid_input', 'You cannot apply to your own job.');
  end if;

  insert into public."Application" (id, "jobPostingId", "jobSeekerId", "applicantUserId", "resumeUrl",
                                    "coverLetter", status, "currentStageId")
  values (v_app, j.id, js.id, u.id, js."resumeUrl", nullif(btrim(p_cover_letter), ''), 'APPLIED',
          (select ps.id from public."PipelineStage" ps
           where ps."companyId" = j."companyId" and ps."isInitial" order by ps."order" limit 1))
  on conflict ("jobPostingId", "jobSeekerId") do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    perform private.fail('already_applied', 'You have already applied to this job.');
  end if;

  v_a := least(u.id, j."postedByUserId");
  v_b := greatest(u.id, j."postedByUserId");
  insert into public."ChatRoom" (id, "contextType", "contextId", "participantAId", "participantBId")
  values (private.new_id(), 'JOB_APPLICATION', j.id, v_a, v_b)
  on conflict ("contextType", "contextId", "participantAId", "participantBId") do nothing;
  select id into v_room from public."ChatRoom"
   where "contextType" = 'JOB_APPLICATION' and "contextId" = j.id
     and "participantAId" = v_a and "participantBId" = v_b;

  insert into public."Message" (id, "roomId", "senderId", body, kind, metadata)
  values (private.new_id(), v_room, u.id, 'Application submitted', 'SYSTEM',
          jsonb_build_object('applicationId', v_app));
  insert into public."Notification" (id, "userId", kind, payload)
  values (private.new_id(), j."postedByUserId", 'JOB_APPLIED',
          jsonb_build_object('jobId', j.id, 'jobTitle', j.title,
                             'applicantName', coalesce(u.name, ''), 'roomId', v_room));
  return jsonb_build_object('applicationId', v_app, 'roomId', v_room);
end $$;

-- Mirrors POST /api/jobs: verified employers (PARTNER/ADMIN) only, plan limits
-- and credits, created as DRAFT; publish with set_job_status(id, 'ACTIVE').
create or replace function public.create_job(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u        public."User" := private.require_user();
  ep       public."EmployerProfile";
  c        public."Company";
  v_key    text;
  v_limit  integer;
  v_active integer;
  v_region text := private.j_text(p, 'regionId');
  v_id     text := private.new_id();
  v_title  text := private.j_text(p, 'title');
  v_desc   text := private.j_text(p, 'description');
  v_smin   integer := private.j_int(p, 'salaryMin');
  v_smax   integer := private.j_int(p, 'salaryMax');
begin
  select * into ep from public."EmployerProfile" where "userId" = u.id;
  if ep.id is null then
    perform private.fail('not_employer', 'Set up your company on the website first.');
  end if;
  if 'JOBS' = any (u."bannedSections") then
    perform private.fail('banned_section', 'You are not allowed to post jobs.');
  end if;
  if u.role not in ('PARTNER', 'ADMIN') then
    perform private.fail('not_verified_employer', 'Your company must be verified before posting jobs.');
  end if;
  if v_title is null or length(v_title) not between 5 and 200 then
    perform private.fail('invalid_input', 'Title must be 5 to 200 characters.');
  end if;
  if v_desc is null or length(v_desc) not between 20 and 10000 then
    perform private.fail('invalid_input', 'Description must be 20 to 10000 characters.');
  end if;
  if coalesce(v_smin, 1) <= 0 or coalesce(v_smax, 1) <= 0 then
    perform private.fail('invalid_input', 'Salary must be more than 0.');
  end if;
  if coalesce(private.j_text(p, 'remoteType'), 'ONSITE') not in ('ONSITE', 'HYBRID', 'REMOTE') then
    perform private.fail('invalid_input', 'Unknown work type.');
  end if;
  if private.j_text(p, 'employmentType') is not null and private.j_text(p, 'employmentType')
     not in ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE') then
    perform private.fail('invalid_input', 'Unknown employment type.');
  end if;
  if private.j_text(p, 'experienceLevel') is not null and private.j_text(p, 'experienceLevel')
     not in ('ENTRY', 'MID', 'SENIOR', 'LEAD') then
    perform private.fail('invalid_input', 'Unknown experience level.');
  end if;
  if length(coalesce(private.j_text(p, 'city'), '')) > 100 or length(coalesce(private.j_text(p, 'country'), '')) > 100
     or length(coalesce(private.j_text(p, 'postCode'), '')) > 20 or length(coalesce(private.j_text(p, 'companyAddress'), '')) > 300 then
    perform private.fail('invalid_input', 'An address field is too long.');
  end if;
  if v_region is null then
    v_region := 'remote-worldwide-xps01';
  end if;
  if not exists (select 1 from public."Region" where id = v_region) then
    perform private.fail('invalid_input', 'Pick a location.');
  end if;

  select * into c from public."Company" where id = ep."companyId" for update;
  if c."jobPlanKey" = 'MONTHLY' and (c."jobPlanExpiresAt" is null or c."jobPlanExpiresAt" >= now()) then
    v_key := 'MONTHLY'; v_limit := c."jobPostLimit";
  elsif c."jobPlanKey" = 'MONTHLY' then
    v_key := 'FREE'; v_limit := 3;   -- expired monthly plan (FREE_POST_LIMIT)
  else
    v_key := 'FREE'; v_limit := c."jobPostLimit";
  end if;
  select count(*) into v_active from public."JobPosting"
   where "companyId" = c.id and status in ('ACTIVE', 'DRAFT');
  if v_active >= v_limit then
    if c."jobPostCredits" > 0 then
      update public."Company" set "jobPostCredits" = "jobPostCredits" - 1 where id = c.id;
    else
      perform private.fail('job_limit', format('Your %s plan allows %s open job posts.', lower(v_key), v_limit));
    end if;
  end if;

  insert into public."JobPosting" (id, "companyId", "postedByUserId", title, description, "regionId",
    "remoteType", "employmentType", "experienceLevel", "salaryMin", "salaryMax", currency,
    country, city, "postCode", "companyAddress", status, "expiresAt", "updatedAt")
  values (v_id, c.id, u.id, v_title, v_desc, v_region,
    coalesce(private.j_text(p, 'remoteType'), 'ONSITE')::public."RemoteType",
    private.j_text(p, 'employmentType')::public."EmploymentType",
    private.j_text(p, 'experienceLevel')::public."ExperienceLevel",
    v_smin, v_smax, coalesce(private.j_text(p, 'currency'), 'PKR'),
    private.j_text(p, 'country'), private.j_text(p, 'city'), private.j_text(p, 'postCode'),
    private.j_text(p, 'companyAddress'), 'DRAFT', now() + interval '60 days', now());
  return v_id;
end $$;

create or replace function public.set_job_status(p_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  j public."JobPosting";
begin
  select * into j from public."JobPosting" where id = p_id for update;
  if j.id is null or (j."postedByUserId" <> u.id and not private.is_admin()) then
    perform private.fail('not_found', 'Job not found.');
  end if;
  if not private.is_admin() and not (j.status = 'DRAFT' and p_status = 'ACTIVE')
     and not (j.status = 'ACTIVE' and p_status = 'CLOSED') then
    perform private.fail('invalid_transition', 'This status change is not allowed.');
  end if;
  update public."JobPosting" set status = p_status::public."JobStatus", "updatedAt" = now() where id = j.id;
end $$;

-- 5.5 Push tokens ---------------------------------------------------------------

create or replace function public.register_push_token(p_token text, p_platform text default 'android') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me text := private.app_user_id();
begin
  if v_me is null then
    perform private.fail('not_signed_in', 'Sign in first.');
  end if;
  if p_token is null or length(p_token) not between 20 and 4096 or p_platform not in ('android', 'ios') then
    perform private.fail('invalid_input', 'Invalid push token.');
  end if;
  -- A device belongs to whoever signed in on it last.
  insert into public.push_tokens (id, user_id, token, platform, updated_at)
  values (private.new_id(), v_me, p_token, p_platform, now())
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end $$;

create or replace function public.unregister_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_tokens where token = p_token and user_id = private.app_user_id();
end $$;

-- 5.6 Account deletion (Play requires in-app deletion) -------------------------
-- Mirrors DELETE /api/account on the website. Storage files cannot be removed from
-- SQL on Supabase, so the app calls this with p_dry_run => true first, then deletes
-- the person's own files through the Storage API, then calls it for real.

create or replace function public.delete_my_account(p_confirm text, p_dry_run boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me    text := private.app_user_id();
  v_auth  uuid := auth.uid();
  v_user  public."User";
  v_shops text[];
begin
  if v_me is null then
    perform private.fail('not_signed_in', 'Sign in first.');
  end if;
  if p_confirm is distinct from 'DELETE' then
    perform private.fail('invalid_input', 'Type DELETE to confirm.');
  end if;
  select * into v_user from public."User" where id = v_me;
  if v_user."isSuperAdmin" then
    perform private.fail('forbidden', 'The Super Admin account cannot be deleted.');
  end if;
  if v_user.role = 'ADMIN' then
    perform private.fail('forbidden', 'Admin accounts are removed from the admin panel, not the app.');
  end if;

  select coalesce(array_agg(s.id), '{}') into v_shops from public."Shop" s where s."ownerUserId" = v_me;
  if exists (select 1 from public."ShopOrder" o
             where o.status in ('PENDING', 'PAYMENT_SUBMITTED', 'CONFIRMED', 'PREPARING', 'READY')
               and (o."customerId" = v_me or o."shopId" = any (v_shops))) then
    perform private.fail('open_orders', 'You have open shop orders. Complete or cancel them before deleting your account.');
  end if;
  if exists (select 1 from public."EscrowTransaction" e
             where e.status in ('HELD', 'DISPUTED') and v_me in (e."buyerId", e."sellerId")) then
    perform private.fail('open_reservation', 'You have an active reservation or dispute. Resolve it before deleting your account.');
  end if;

  if p_dry_run then
    return jsonb_build_object('deleted', false, 'canDelete', true);
  end if;

  -- Rows that point at this person with ON DELETE RESTRICT.
  delete from public."ChatRoom" where v_me in ("participantAId", "participantBId");   -- messages cascade
  delete from public."Message" where "senderId" = v_me;
  delete from public."ListingReport" where "reporterId" = v_me;
  delete from public."ListingQuestion" where "askerId" = v_me;
  delete from public."ListingReview" where "authorId" = v_me;
  delete from public."SellerReview" where "authorId" = v_me;
  delete from public."InviteToApply" where v_me in ("candidateUserId", "senderUserId");
  delete from public."CandidateNote" where "authorId" = v_me;
  delete from public."TestAssignment" where "assignedByUserId" = v_me;
  delete from public."EscrowTransaction" where v_me in ("buyerId", "sellerId");       -- closed ones only remain
  delete from public."JobPosting" where "postedByUserId" = v_me;
  delete from public."Company" where "ownerId" = v_me;
  -- Closed orders of this person's shops reference shop products (RESTRICT).
  delete from public."ShopOrder" where "shopId" = any (v_shops);

  delete from public."User" where id = v_me;   -- everything else cascades
  delete from auth.users where id = v_auth;    -- sessions and identities cascade
  return jsonb_build_object('deleted', true);
end $$;

-- ─── 6. Triggers: approvals and push ─────────────────────────────────────────

-- Listing approved (by the website admin panel or admin_set_listing_status).
create or replace function private.on_listing_approved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'PENDING_REVIEW' and new.status = 'ACTIVE' then
    insert into public."Notification" (id, "userId", kind, payload)
    select private.new_id(), sp."userId", 'LISTING_APPROVED',
           jsonb_build_object('listingId', new.id, 'title', new.title)
    from public."SellerProfile" sp where sp.id = new."sellerProfileId";
  end if;
  return new;
end $$;

drop trigger if exists app_listing_approved on public."Listing";
create trigger app_listing_approved
  after update of status on public."Listing"
  for each row execute function private.on_listing_approved();

-- Every notification for someone with the app installed becomes a push.
create or replace function private.on_notification_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ur    boolean;
  v_title text;
  v_body  text;
  v_data  jsonb;
  p       jsonb := coalesce(new.payload, '{}'::jsonb);
begin
  if not exists (select 1 from public.push_tokens t where t.user_id = new."userId") then
    return new;
  end if;
  select u."languagePref" = 'ur' into v_ur from public."User" u where u.id = new."userId";

  case new.kind
    when 'MESSAGE' then
      v_title := coalesce(nullif(p ->> 'senderName', ''), case when v_ur then 'نیا پیغام' else 'New message' end);
      v_body  := coalesce(p ->> 'preview', '');
      v_data  := jsonb_build_object('type', 'chat', 'roomId', p ->> 'roomId');
    when 'LISTING_APPROVED' then
      v_title := case when v_ur then 'آپ کا اشتہار لائیو ہے' else 'Your ad is live' end;
      v_body  := coalesce(p ->> 'title', '');
      v_data  := jsonb_build_object('type', 'listing', 'listingId', p ->> 'listingId');
    when 'JOB_APPLIED' then
      v_title := case when v_ur then 'نئی درخواست' else 'New job application' end;
      v_body  := coalesce(p ->> 'jobTitle', '');
      v_data  := case when p ? 'roomId' then jsonb_build_object('type', 'chat', 'roomId', p ->> 'roomId')
                      else jsonb_build_object('type', 'job', 'jobId', p ->> 'jobId') end;
    when 'PRICE_DROP' then
      v_title := case when v_ur then 'قیمت کم ہو گئی' else 'Price drop' end;
      v_body  := coalesce(p ->> 'title', '');
      v_data  := jsonb_build_object('type', 'listing', 'listingId', p ->> 'listingId');
    when 'OFFER' then
      v_title := case when v_ur then 'نئی پیشکش' else 'New offer' end;
      v_body  := coalesce(p ->> 'title', '');
      v_data  := case when p ? 'roomId' then jsonb_build_object('type', 'chat', 'roomId', p ->> 'roomId')
                      else jsonb_build_object('type', 'notifications') end;
    else
      v_title := 'Xplosale';
      v_body  := case when v_ur then 'آپ کے لیے ایک نئی اطلاع ہے' else 'You have a new notification' end;
      v_data  := jsonb_build_object('type', 'notifications');
  end case;

  insert into public.push_outbox (id, user_id, title, body, data)
  values (private.new_id(), new."userId", left(v_title, 100), left(v_body, 200),
          jsonb_strip_nulls(v_data || jsonb_build_object('notificationId', new.id)));
  return new;
end $$;

drop trigger if exists app_notification_push on public."Notification";
create trigger app_notification_push
  after insert on public."Notification"
  for each row execute function private.on_notification_push();

-- Wake the `push` Edge Function. It re-reads the outbox row with its own key,
-- so the request carries no secret and cannot inject content. Never blocks
-- the insert: if this fails, the next call sweeps the row up.
create or replace function private.on_push_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := private.setting('functions_base_url');
begin
  if v_url is not null then
    begin
      perform net.http_post(
        url     := v_url || '/push',
        body    := jsonb_build_object('id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json')
      );
    exception when others then
      null;
    end;
  end if;
  return new;
end $$;

drop trigger if exists app_push_outbox on public.push_outbox;
create trigger app_push_outbox
  after insert on public.push_outbox
  for each row execute function private.on_push_outbox();

-- ─── 7. Storage policies ──────────────────────────────────────────────────────
-- Buckets stay as they are: xplosale-public (public read) and xplosale-private.
-- Folders, same as the website uses:
--   xplosale-public/listings/<listingId>/<uuid>.<ext>   listing photos (listing owner)
--   xplosale-public/shops/<shopId>/<uuid>.<ext>         shop images (shop owner)
--   xplosale-public/avatars/<auth uid>/<uuid>.<ext>     profile photos (self)
--   xplosale-private/chat/<roomId>/<uuid>.<ext>         chat attachments (room members)
--   xplosale-private/resumes/<User.id>/<uuid>.pdf       resumes (self)
-- No update policies: nothing can be overwritten. Anonymous users cannot write.

create or replace function private.owns_listing(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."Listing" l
                 where l.id = p_id and l."sellerProfileId" = private.my_seller_profile_id())
$$;

create or replace function private.owns_shop(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."Shop" s where s.id = p_id and s."ownerUserId" = private.app_user_id())
$$;

create or replace function private.in_room(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."ChatRoom" r
                 where r.id = p_id and private.app_user_id() in (r."participantAId", r."participantBId"))
$$;

create policy "app: upload listing photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'xplosale-public'
    and name ~ '^listings/[A-Za-z0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$'
    and private.owns_listing(split_part(name, '/', 2))
  );
create policy "app: delete listing photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'xplosale-public' and split_part(name, '/', 1) = 'listings'
         and private.owns_listing(split_part(name, '/', 2)));

create policy "app: upload shop images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'xplosale-public'
    and name ~ '^shops/[A-Za-z0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$'
    and private.owns_shop(split_part(name, '/', 2))
  );

create policy "app: upload own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'xplosale-public'
    and name ~ '^avatars/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$'
    and split_part(name, '/', 2) = auth.uid()::text
  );
create policy "app: delete own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'xplosale-public' and split_part(name, '/', 1) = 'avatars'
         and split_part(name, '/', 2) = auth.uid()::text);

create policy "app: upload chat attachments" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'xplosale-private'
    and name ~ '^chat/[A-Za-z0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png|pdf)$'
    and private.in_room(split_part(name, '/', 2))
  );
create policy "app: read chat attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'xplosale-private' and split_part(name, '/', 1) = 'chat'
         and private.in_room(split_part(name, '/', 2)));

create policy "app: upload own resume" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'xplosale-private'
    and name ~ '^resumes/[A-Za-z0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and split_part(name, '/', 2) = private.app_user_id()
  );
create policy "app: read own resume" on storage.objects
  for select to authenticated
  using (bucket_id = 'xplosale-private' and split_part(name, '/', 1) = 'resumes'
         and split_part(name, '/', 2) = private.app_user_id());
create policy "app: delete own resume" on storage.objects
  for delete to authenticated
  using (bucket_id = 'xplosale-private' and split_part(name, '/', 1) = 'resumes'
         and split_part(name, '/', 2) = private.app_user_id());
create policy "app: delete own chat attachments" on storage.objects
  for delete to authenticated
  using (bucket_id = 'xplosale-private' and split_part(name, '/', 1) = 'chat'
         and owner_id = auth.uid()::text);
create policy "app: delete shop images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'xplosale-public' and split_part(name, '/', 1) = 'shops'
         and private.owns_shop(split_part(name, '/', 2)));

-- ─── 8. Function privileges ────────────────────────────────────────────────────

revoke execute on all functions in schema private from public, anon, authenticated;
-- Helpers used inside RLS policies must be callable by the API roles.
grant execute on function private.app_user_id(), private.is_admin(), private.my_seller_profile_id(),
                          private.owns_listing(text), private.owns_shop(text), private.in_room(text)
  to anon, authenticated;

revoke execute on function
  public.get_my_profile(), public.update_my_profile(jsonb),
  public.create_listing(jsonb), public.update_listing(text, jsonb), public.set_listing_status(text, text),
  public.renew_listing(text), public.delete_listing(text),
  public.add_listing_image(text, text, integer, integer), public.remove_listing_image(text),
  public.report_listing(text, text, text), public.save_listing(text), public.unsave_listing(text),
  public.admin_set_listing_status(text, text),
  public.start_chat(text, text), public.send_message(text, text, text), public.mark_notifications_read(text[]),
  public.set_my_resume(text), public.apply_to_job(text, text), public.create_job(jsonb), public.set_job_status(text, text),
  public.register_push_token(text, text), public.unregister_push_token(text),
  public.delete_my_account(text, boolean)
  from public, anon;

grant execute on function
  public.get_my_profile(), public.update_my_profile(jsonb),
  public.create_listing(jsonb), public.update_listing(text, jsonb), public.set_listing_status(text, text),
  public.renew_listing(text), public.delete_listing(text),
  public.add_listing_image(text, text, integer, integer), public.remove_listing_image(text),
  public.report_listing(text, text, text), public.save_listing(text), public.unsave_listing(text),
  public.admin_set_listing_status(text, text),
  public.start_chat(text, text), public.send_message(text, text, text), public.mark_notifications_read(text[]),
  public.set_my_resume(text), public.apply_to_job(text, text), public.create_job(jsonb), public.set_job_status(text, text),
  public.register_push_token(text, text), public.unregister_push_token(text),
  public.delete_my_account(text, boolean)
  to authenticated;

-- ─── 9. Version gate rows (no ads, no demo data: just the app version) ──────────

insert into public.app_config (platform, min_supported_version_code, latest_version_code, latest_version_name)
values ('android', 1, 1, '1.0.0'), ('ios', 1, 1, '1.0.0')
on conflict (platform) do nothing;
