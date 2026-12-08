-- MedFlow AI - Step A of hospital-wise security: verify_user_login now also returns a signed JWT (hospital_id + role claims).
-- Safe to run more than once. RUN THIS BEFORE 20261208b_rls_hospital_scope.sql.
--
-- BEFORE running: put your Supabase JWT secret in the table below.
--   Dashboard > Project Settings > API > JWT Secret  ("legacy" HS256 secret; if you only see JWT Signing Keys,
--   enable/keep the legacy secret, otherwise PostgREST will reject tokens signed here).
--   insert into public.app_secrets(name, value) values ('jwt_secret', '<PASTE JWT SECRET>')
--   on conflict (name) do update set value = excluded.value;
-- (This file creates the table first; run it once, then insert the secret, then run it again or just test a login.)

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.app_secrets (name text primary key, value text not null);
revoke all on public.app_secrets from anon, authenticated;
alter table public.app_secrets enable row level security;   -- no policy = nobody but the service role / postgres

create or replace function public._mf_b64url(p bytea) returns text language sql immutable as $$
  select translate(rtrim(encode(p, 'base64'), '='), E'+/\n', '-_')
$$;

create or replace function public._mf_sign_jwt(p_claims jsonb, p_secret text) returns text
language plpgsql immutable set search_path = public, extensions as $$
declare h text; b text; s text;
begin
  h := public._mf_b64url(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8'));
  b := public._mf_b64url(convert_to(p_claims::text, 'utf8'));
  s := public._mf_b64url(hmac(convert_to(h || '.' || b, 'utf8'), convert_to(p_secret, 'utf8'), 'sha256'));
  return h || '.' || b || '.' || s;
end $$;

-- Mint a 60-minute JWT for an app_users row. Returns null (login still works, data access does not) when no secret is set.
create or replace function public._mf_mint_jwt(u public.app_users) returns text
language plpgsql stable security definer set search_path = public, extensions as $$
declare sec text; now_s bigint := extract(epoch from now())::bigint;
begin
  select value into sec from public.app_secrets where name = 'jwt_secret';
  if sec is null or sec = '' or u.id is null then return null; end if;
  return public._mf_sign_jwt(jsonb_build_object(
    'aud', 'authenticated', 'role', 'authenticated',
    'sub', u.id::text, 'iat', now_s, 'exp', now_s + 3600,
    'hospital_id', coalesce(u.facility_id, ''),
    'app_role', u.role,
    'role_key', coalesce(u.role_key, public._mf_default_role_key(u.role), ''),
    'taluka', coalesce(u.taluka_id, ''), 'district', coalesce(u.district_id, ''), 'region', coalesce(u.region_id, '')
  ), sec);
end $$;

-- Keep the original login logic as an internal function and expose a wrapper under the old name.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'verify_user_login')
     and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = '_mf_verify_user_login_core') then
    alter function public.verify_user_login(text, text, text) rename to _mf_verify_user_login_core;
  end if;
end $$;

create or replace function public.verify_user_login(p_user_id text, p_password text, p_facility_id text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; u public.app_users;
begin
  r := public._mf_verify_user_login_core(p_user_id, p_password, p_facility_id);
  if coalesce((r ->> 'ok')::boolean, false) is not true then return r; end if;
  u := public._mf_session_user(r ->> 'token');
  if u.id is null then return r; end if;
  return r || jsonb_build_object('jwt', public._mf_mint_jwt(u), 'jwt_expires_in', 3600);
end $$;

-- The browser refreshes its JWT with the (revocable) session token; a logged-out / disabled user gets nothing.
create or replace function public.refresh_db_jwt(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u public.app_users;
begin
  u := public._mf_session_user(p_token);
  if u.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  return jsonb_build_object('ok', true, 'jwt', public._mf_mint_jwt(u), 'jwt_expires_in', 3600);
end $$;

-- Pre-login lookups (the browser has no JWT yet, and anon can no longer read hospitals / hospital_settings).
-- Exact, case-insensitive match only (the old ilike allowed % wildcards = hospital enumeration).
create or replace function public.resolve_hospital(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare c text := btrim(coalesce(p_code, '')); v_id text; v_name text; v_code text;
begin
  if c = '' or length(c) > 80 then return null; end if;
  select hs.hospital_id::text, hs.hospital_code::text into v_id, v_code
    from public.hospital_settings hs where lower(hs.hospital_code::text) = lower(c) limit 1;
  if v_id is null then
    select h.id::text, h.code::text into v_id, v_code from public.hospitals h where lower(h.code::text) = lower(c) limit 1;
  end if;
  if v_id is null then
    select h.id::text, h.code::text into v_id, v_code from public.hospitals h where lower(h.name::text) = lower(c) limit 1;
  end if;
  if v_id is null and c ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select h.id::text, h.code::text into v_id, v_code from public.hospitals h where h.id::text = lower(c) limit 1;
  end if;
  if v_id is null then return null; end if;
  select h.name::text into v_name from public.hospitals h where h.id::text = v_id limit 1;
  return jsonb_build_object('id', v_id, 'name', coalesce(v_name, ''), 'code', coalesce(v_code, c));
end $$;

-- Lab list (category per lab) used right after login to preselect the lab category. Needs a valid session token.
create or replace function public.login_lab_list(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare u public.app_users; v jsonb;
begin
  u := public._mf_session_user(p_token);
  if u.id is null or u.facility_id is null then return '[]'::jsonb; end if;
  select coalesce(hs.labs::jsonb, '[]'::jsonb) into v from public.hospital_settings hs where hs.hospital_id::text = u.facility_id limit 1;
  return coalesce(v, '[]'::jsonb);
end $$;

revoke all on function public._mf_b64url(bytea), public._mf_sign_jwt(jsonb, text), public._mf_mint_jwt(public.app_users),
  public._mf_verify_user_login_core(text, text, text) from public, anon, authenticated;
revoke all on function public.verify_user_login(text, text, text), public.refresh_db_jwt(text),
  public.resolve_hospital(text), public.login_lab_list(text) from public;
grant execute on function public.verify_user_login(text, text, text), public.refresh_db_jwt(text),
  public.resolve_hospital(text), public.login_lab_list(text) to anon, authenticated;
