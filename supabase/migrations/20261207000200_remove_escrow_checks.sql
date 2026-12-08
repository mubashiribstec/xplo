-- Remove escrow from the app backend, and keep admins out of Supabase Auth
-- (design v4, sections 6.2 and 7.3).
--
-- Apply this BEFORE prisma/migrations/20261207120000_remove_escrow_and_payments,
-- which drops "EscrowTransaction". The functions below stop reading it.
--
-- 1. delete_listing(): no escrow check (Xplosale holds no money, so there is
--    no open escrow that could block a delete).
-- 2. delete_my_account(): no escrow checks, and open shop orders no longer
--    block deletion: shop orders are only enquiries now. The person's shops'
--    old orders are still removed first (their items reference products with
--    ON DELETE RESTRICT).
-- 3. link_auth_user(): refuses to link a "User" whose role is ADMIN. Admins
--    sign in to the website with a password and TOTP; private.is_admin() only
--    checks the role, so a Supabase Auth session for an admin would get admin
--    rights with no second factor. Signing in to the app with an admin email
--    now fails instead.
-- 4. A "User" promoted to ADMIN while linked to a Supabase Auth login is
--    unlinked, so the promotion cannot open the same gap.
--
-- Idempotent: safe to run again. Grants on the replaced functions are kept by
-- CREATE OR REPLACE.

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

  -- Admins use the website admin panel (password + TOTP). A Supabase Auth
  -- session has no second factor, so an admin profile is never linked to one:
  -- signing in to the app with an admin's email fails here.
  if exists (select 1 from public."User"
             where lower(email) = lower(new.email) and role = 'ADMIN') then
    perform private.fail('admin_account', 'Admin accounts cannot sign in to the app. Use the admin panel.');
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

create or replace function public.delete_listing(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public."User" := private.require_user();
  l public."Listing" := private.owned_listing(p_id);
begin
  delete from public."Listing" where id = l.id;
end $$;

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
  delete from public."JobPosting" where "postedByUserId" = v_me;
  delete from public."Company" where "ownerId" = v_me;
  -- Old orders of this person's shops reference shop products (RESTRICT).
  -- Orders are only enquiries now, so open ones no longer block deletion.
  delete from public."ShopOrder" where "shopId" = any (v_shops);

  delete from public."User" where id = v_me;   -- everything else cascades
  delete from auth.users where id = v_auth;    -- sessions and identities cascade
  return jsonb_build_object('deleted', true);
end $$;

create or replace function private.unlink_new_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'ADMIN' and new."authUserId" is not null then
    new."authUserId" := null;
  end if;
  return new;
end $$;

drop trigger if exists app_unlink_new_admin on public."User";
create trigger app_unlink_new_admin
  before insert or update of role, "authUserId" on public."User"
  for each row execute function private.unlink_new_admin();

revoke all on function private.unlink_new_admin() from public, anon, authenticated;
