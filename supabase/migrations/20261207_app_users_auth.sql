-- MedFlow AI - unified authentication, hierarchical provisioning and global unique User ID.
-- Run once in the Supabase SQL editor. Safe to re-run (idempotent).
--
-- Hierarchy enforced here (not only in the UI):
--   RDD            -> issues Temp User ID + 6-digit PIN for FACILITY_ADMIN of CHC / SDH / CIVIL in its region
--   THO            -> issues for FACILITY_ADMIN of PHC in its taluka
--   CDHO           -> read-only, can NOT issue / reset / disable anything
--   FACILITY_ADMIN -> issues for staff (DOCTOR, RECEPTION, NURSING, LAB, PHARMACY, EMERGENCY) of its own facility
-- Every user_id is globally unique, case-insensitive (idx_unique_global_user_id).
-- Passwords are hashed server-side (pgcrypto bcrypt). The browser never reads app_users; it only calls the RPCs below.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1) Tables
-- ---------------------------------------------------------------------------
create table if not exists public.app_users (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  password_hash text,
  temp_pin      text,
  is_activated  boolean not null default false,
  role          text not null,
  facility_id   text,
  taluka_id     text,
  district_id   text,
  region_id     text,
  created_by    uuid
);

-- columns added by this migration (also upgrades a pre-existing table)
alter table public.app_users add column if not exists name            text;
alter table public.app_users add column if not exists role_key        text;         -- desk key used by the shell, e.g. reception_opd, ipd_ward:Male Ward, lab:Pathology
alter table public.app_users add column if not exists is_active       boolean not null default true;
alter table public.app_users add column if not exists failed_attempts int     not null default 0;
alter table public.app_users add column if not exists locked_until    timestamptz;
alter table public.app_users add column if not exists created_at      timestamptz not null default now();
alter table public.app_users add column if not exists activated_at    timestamptz;
alter table public.app_users add column if not exists last_login_at   timestamptz;

alter table public.app_users drop constraint if exists app_users_role_chk;
alter table public.app_users add constraint app_users_role_chk check (role in
  ('RDD','CDHO','THO','FACILITY_ADMIN','DOCTOR','RECEPTION','NURSING','LAB','PHARMACY','EMERGENCY'));
alter table public.app_users drop constraint if exists app_users_facility_chk;
alter table public.app_users add constraint app_users_facility_chk check (role in ('RDD','CDHO','THO') or facility_id is not null);

-- 100% global uniqueness, case-insensitive
create unique index if not exists idx_unique_global_user_id on public.app_users (lower(user_id));
create index if not exists idx_app_users_facility on public.app_users (facility_id);

-- login sessions (opaque token; only its sha256 is stored)
create table if not exists public.app_sessions (
  token_hash text primary key,
  user_uuid  uuid not null references public.app_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists idx_app_sessions_user on public.app_sessions (user_uuid);

-- No direct table access from the browser (anon / authenticated): everything goes through the RPCs.
alter table public.app_users    enable row level security;
alter table public.app_sessions enable row level security;
revoke all on public.app_users    from anon, authenticated;
revoke all on public.app_sessions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Internal helpers (not callable by the browser)
-- ---------------------------------------------------------------------------
create or replace function public._mf_valid_user_id(p text) returns boolean
language sql immutable as $$
  select coalesce(btrim(p) ~ '^[A-Za-z0-9][A-Za-z0-9._@-]{2,39}$', false)
$$;

create or replace function public._mf_gen_pin() returns text
language sql volatile set search_path = public, extensions as $$
  select lpad((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0')
$$;

create or replace function public._mf_err(p_code text, p_msg text) returns jsonb
language sql immutable as $$ select jsonb_build_object('ok', false, 'error', p_code, 'message', p_msg) $$;

create or replace function public._mf_staff_role(p text) returns boolean
language sql immutable as $$ select p in ('DOCTOR','RECEPTION','NURSING','LAB','PHARMACY','EMERGENCY') $$;

create or replace function public._mf_role_key_ok(p_role text, p_key text) returns boolean
language sql immutable as $$
  select case p_role
    when 'FACILITY_ADMIN' then p_key = 'admin'
    when 'DOCTOR'         then p_key = 'doctor'
    when 'PHARMACY'       then p_key = 'pharmacy'
    when 'EMERGENCY'      then p_key = 'reception_emergency'
    when 'RECEPTION'      then p_key in ('reception_opd','reception_admission','reception_dashboard','reception_billing')
    when 'NURSING'        then p_key like 'nursing\_dept:%' or p_key like 'ipd\_ward:%'
    when 'LAB'            then p_key = 'lab' or p_key like 'lab:%'
    else false end
$$;

create or replace function public._mf_default_role_key(p_role text) returns text
language sql immutable as $$
  select case p_role when 'FACILITY_ADMIN' then 'admin' when 'DOCTOR' then 'doctor' when 'PHARMACY' then 'pharmacy'
    when 'EMERGENCY' then 'reception_emergency' when 'RECEPTION' then 'reception_opd' else null end
$$;

-- the facility row (hospital_settings) for a facility id, whatever the id column type is
create or replace function public._mf_facility(p_id text)
returns table (hospital_id text, name text, hospital_code text, facility_type text, taluka text, district text, region text)
language sql stable security definer set search_path = public, extensions as $$
  select hs.hospital_id::text, hs.name::text, hs.hospital_code::text, upper(btrim(hs.facility_type::text)),
         hs.taluka::text, hs.district::text, hs.region::text
  from public.hospital_settings hs where hs.hospital_id::text = p_id limit 1
$$;

-- caller (from session token) -> app_users row; all-null row when the token is missing / expired / user disabled
create or replace function public._mf_session_user(p_token text) returns public.app_users
language plpgsql stable security definer set search_path = public, extensions as $$
declare u public.app_users;
begin
  if p_token is null or p_token = '' then return u; end if;
  select a.* into u
  from public.app_sessions s join public.app_users a on a.id = s.user_uuid
  where s.token_hash = encode(digest(p_token, 'sha256'), 'hex')
    and s.expires_at > now() and a.is_active and a.is_activated;
  return u;
end $$;

-- hierarchy: may `a` manage a FACILITY_ADMIN / staff account with role p_role in facility p_facility ?
create or replace function public._mf_can_manage_in(a public.app_users, p_role text, p_facility text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare f record;
begin
  if a.id is null or p_facility is null then return false; end if;
  if a.role = 'FACILITY_ADMIN' then
    return public._mf_staff_role(p_role) and a.facility_id is not null and a.facility_id = p_facility;
  end if;
  if p_role <> 'FACILITY_ADMIN' then return false; end if;           -- CDHO and every other role fall out here too
  select * into f from public._mf_facility(p_facility);
  if not found then return false; end if;
  if a.role = 'RDD' then
    return f.facility_type in ('CHC','SDH','CIVIL')
       and lower(btrim(coalesce(f.region,''))) = lower(btrim(coalesce(a.region_id,''))) and btrim(coalesce(a.region_id,'')) <> '';
  elsif a.role = 'THO' then
    return f.facility_type = 'PHC'
       and lower(btrim(coalesce(f.taluka,''))) = lower(btrim(coalesce(a.taluka_id,''))) and btrim(coalesce(a.taluka_id,'')) <> ''
       and (btrim(coalesce(a.district_id,'')) = '' or lower(btrim(coalesce(f.district,''))) = lower(btrim(a.district_id)));
  end if;
  return false;                                                        -- CDHO: strictly read-only
end $$;

create or replace function public._mf_can_manage(a public.app_users, t public.app_users) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select t.id is not null and t.id <> a.id and public._mf_can_manage_in(a, t.role, t.facility_id)
$$;

-- ---------------------------------------------------------------------------
-- 3) Public RPCs
-- ---------------------------------------------------------------------------

-- 3a) Is this User ID free anywhere in the system (any hospital, any role)?
create or replace function public.check_user_id_available(p_user_id text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select public._mf_valid_user_id(p_user_id)
     and not exists (select 1 from public.app_users where lower(user_id) = lower(btrim(p_user_id)))
$$;

-- 3b) Issue Temp User ID + 6-digit PIN. Hierarchy is enforced here.
create or replace function public.issue_temp_credentials(
  p_token text, p_temp_user_id text, p_role text, p_facility_id text, p_name text default null, p_role_key text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.app_users; f record; v_uid text := btrim(p_temp_user_id); v_pin text; v_key text; v_id uuid; v_role text := upper(btrim(coalesce(p_role,'')));
begin
  a := public._mf_session_user(p_token);
  if a.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  if a.role = 'CDHO' then return public._mf_err('FORBIDDEN', 'CDHO has read-only access and cannot issue credentials.'); end if;
  if v_role not in ('FACILITY_ADMIN','DOCTOR','RECEPTION','NURSING','LAB','PHARMACY','EMERGENCY') then
    return public._mf_err('INVALID_ROLE', 'Invalid role.');
  end if;
  if not public._mf_can_manage_in(a, v_role, p_facility_id) then
    return public._mf_err('FORBIDDEN', 'You are not allowed to issue this credential for that facility.');
  end if;
  if not public._mf_valid_user_id(v_uid) then
    return public._mf_err('INVALID_USER_ID', 'User ID must be 3-40 characters: letters, digits, dot, dash, underscore or @.');
  end if;
  v_key := coalesce(nullif(btrim(p_role_key), ''), public._mf_default_role_key(v_role));
  if v_key is null or not public._mf_role_key_ok(v_role, v_key) then
    return public._mf_err('INVALID_ROLE_KEY', 'Select a valid desk / ward / lab for this role.');
  end if;
  select * into f from public._mf_facility(p_facility_id);
  if not found then return public._mf_err('FACILITY_NOT_FOUND', 'Facility not found.'); end if;

  v_pin := public._mf_gen_pin();
  begin
    insert into public.app_users (user_id, name, temp_pin, is_activated, role, role_key, facility_id, taluka_id, district_id, region_id, created_by)
    values (v_uid, coalesce(nullif(btrim(p_name), ''), case when v_role = 'FACILITY_ADMIN' then 'Admin' else v_uid end),
            v_pin, false, v_role, v_key, p_facility_id, f.taluka, f.district, f.region, a.id)
    returning id into v_id;
  exception when unique_violation then
    return public._mf_err('USER_ID_TAKEN', 'This User ID is already taken. Please choose a unique User ID.');
  end;
  return jsonb_build_object('ok', true, 'id', v_id, 'user_id', v_uid, 'temp_pin', v_pin, 'role', v_role, 'role_key', v_key,
                            'facility_id', p_facility_id, 'facility_name', f.name, 'hospital_code', f.hospital_code);
end $$;

-- 3c) First-time activation: facility + temp user id + temp PIN -> permanent user id + password
create or replace function public.activate_user_with_pin(
  p_facility_id text, p_temp_user_id text, p_temp_pin text, p_new_user_id text, p_password text
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u public.app_users; v_new text := btrim(p_new_user_id);
begin
  if coalesce(length(p_password), 0) < 8 then
    return public._mf_err('WEAK_PASSWORD', 'Password must be at least 8 characters.');
  end if;
  if not public._mf_valid_user_id(v_new) then
    return public._mf_err('INVALID_USER_ID', 'User ID must be 3-40 characters: letters, digits, dot, dash, underscore or @.');
  end if;
  select * into u from public.app_users
   where facility_id = p_facility_id and lower(user_id) = lower(btrim(p_temp_user_id)) and role not in ('RDD','CDHO','THO')
   for update;
  if not found then return public._mf_err('INVALID_PIN', 'Temporary User ID or PIN is incorrect.'); end if;
  if u.is_activated then return public._mf_err('ALREADY_ACTIVATED', 'This account is already activated. Please log in.'); end if;
  if not u.is_active then return public._mf_err('DISABLED', 'This account is disabled. Contact your admin.'); end if;
  if u.locked_until is not null and u.locked_until > now() then
    return public._mf_err('LOCKED', 'Too many wrong attempts. Try again in 15 minutes.');
  end if;
  if u.temp_pin is null or u.temp_pin <> btrim(coalesce(p_temp_pin, '')) then
    update public.app_users set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where id = u.id;
    return public._mf_err('INVALID_PIN', 'Temporary User ID or PIN is incorrect.');
  end if;
  if lower(v_new) <> lower(u.user_id) and exists (select 1 from public.app_users where lower(user_id) = lower(v_new)) then
    return public._mf_err('USER_ID_TAKEN', 'This User ID is already taken. Please choose a unique User ID.');
  end if;
  begin
    update public.app_users
       set user_id = v_new, password_hash = crypt(p_password, gen_salt('bf')), temp_pin = null, is_activated = true,
           activated_at = now(), failed_attempts = 0, locked_until = null
     where id = u.id;
  exception when unique_violation then
    return public._mf_err('USER_ID_TAKEN', 'This User ID is already taken. Please choose a unique User ID.');
  end;
  return jsonb_build_object('ok', true, 'user_id', v_new);
end $$;

-- 3d) Login. p_facility_id given -> hospital staff / facility admin of that facility.  p_facility_id null -> THO / CDHO / RDD.
create or replace function public.verify_user_login(p_user_id text, p_password text, p_facility_id text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare u public.app_users; ok boolean := false; v_token text; v_fname text; v_fcode text;
begin
  select * into u from public.app_users
   where lower(user_id) = lower(btrim(coalesce(p_user_id, '')))
     and ((p_facility_id is null and role in ('RDD','CDHO','THO'))
       or (p_facility_id is not null and facility_id = p_facility_id and role not in ('RDD','CDHO','THO')))
   for update;
  if not found then return public._mf_err('INVALID_CREDENTIALS', 'Wrong User ID or password.'); end if;
  if u.locked_until is not null and u.locked_until > now() then
    return public._mf_err('LOCKED', 'Too many wrong attempts. Try again in 15 minutes.');
  end if;
  if not u.is_active then return public._mf_err('DISABLED', 'This account is disabled. Contact your admin.'); end if;
  if not u.is_activated or u.password_hash is null then
    return public._mf_err('NOT_ACTIVATED', 'Password not set yet. Use "First-Time User? Set Your Password".');
  end if;

  if u.password_hash like 'sha256$%' then          -- migrated legacy account: verify, then upgrade to bcrypt
    ok := substr(u.password_hash, 8) = encode(digest(coalesce(p_password, ''), 'sha256'), 'hex');
  else
    ok := u.password_hash = crypt(coalesce(p_password, ''), u.password_hash);
  end if;

  if not ok then
    update public.app_users set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where id = u.id;
    return public._mf_err('INVALID_CREDENTIALS', 'Wrong User ID or password.');
  end if;

  update public.app_users set failed_attempts = 0, locked_until = null, last_login_at = now(),
         password_hash = case when password_hash like 'sha256$%' then crypt(p_password, gen_salt('bf')) else password_hash end
   where id = u.id;

  delete from public.app_sessions where expires_at < now();
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.app_sessions (token_hash, user_uuid, expires_at)
  values (encode(digest(v_token, 'sha256'), 'hex'), u.id, now() + interval '12 hours');

  if u.facility_id is not null then select ff.name, ff.hospital_code into v_fname, v_fcode from public._mf_facility(u.facility_id) ff; end if;
  return jsonb_build_object('ok', true, 'token', v_token, 'user', jsonb_build_object(
    'id', u.id, 'user_id', u.user_id, 'name', coalesce(u.name, u.user_id), 'role', u.role, 'role_key', coalesce(u.role_key, public._mf_default_role_key(u.role)),
    'facility_id', u.facility_id, 'facility_name', v_fname, 'hospital_code', v_fcode,
    'taluka', u.taluka_id, 'district', u.district_id, 'region', u.region_id));
end $$;

-- 3e) Logout
create or replace function public.logout_session(p_token text) returns boolean
language sql security definer set search_path = public, extensions as $$
  with d as (delete from public.app_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') returning 1)
  select exists (select 1 from d)
$$;

-- 3f) Accounts the caller may manage (RDD -> CHC/SDH/Civil admins, THO -> PHC admins, FACILITY_ADMIN -> own staff). CDHO -> forbidden.
create or replace function public.list_managed_users(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare a public.app_users; r jsonb;
begin
  a := public._mf_session_user(p_token);
  if a.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  if a.role not in ('RDD','THO','FACILITY_ADMIN') then return public._mf_err('FORBIDDEN', 'Not allowed.'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'user_id', t.user_id, 'name', t.name, 'role', t.role, 'role_key', t.role_key, 'facility_id', t.facility_id,
      'facility_name', f.name, 'hospital_code', f.hospital_code, 'is_activated', t.is_activated, 'is_active', t.is_active,
      'created_at', t.created_at) order by f.hospital_code, t.created_at), '[]'::jsonb)
    into r
    from public.app_users t
    left join lateral public._mf_facility(t.facility_id) f on true
   where t.role not in ('RDD','CDHO','THO') and public._mf_can_manage(a, t);
  return jsonb_build_object('ok', true, 'users', r);
end $$;

-- 3g) Reset PIN (forgot password): new 6-digit PIN, old password stops working, user sets a new one via "Set Your Password"
create or replace function public.reset_temp_pin(p_token text, p_target_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.app_users; t public.app_users; v_pin text; f record;
begin
  a := public._mf_session_user(p_token);
  if a.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  select * into t from public.app_users where id = p_target_id;
  if not found or not public._mf_can_manage(a, t) then return public._mf_err('FORBIDDEN', 'You are not allowed to reset this user.'); end if;
  v_pin := public._mf_gen_pin();
  update public.app_users set temp_pin = v_pin, is_activated = false, password_hash = null, is_active = true,
         failed_attempts = 0, locked_until = null where id = t.id;
  delete from public.app_sessions where user_uuid = t.id;
  select * into f from public._mf_facility(t.facility_id);
  return jsonb_build_object('ok', true, 'user_id', t.user_id, 'temp_pin', v_pin, 'facility_name', f.name, 'hospital_code', f.hospital_code);
end $$;

-- 3h) Disable / enable / delete a managed account
create or replace function public.manage_user_status(p_token text, p_target_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.app_users; t public.app_users;
begin
  a := public._mf_session_user(p_token);
  if a.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  select * into t from public.app_users where id = p_target_id;
  if not found or not public._mf_can_manage(a, t) then return public._mf_err('FORBIDDEN', 'You are not allowed to change this user.'); end if;
  if p_action = 'disable' then
    update public.app_users set is_active = false where id = t.id;
    delete from public.app_sessions where user_uuid = t.id;
  elsif p_action = 'enable' then
    update public.app_users set is_active = true where id = t.id;
  elsif p_action = 'delete' then
    delete from public.app_users where id = t.id;
  else
    return public._mf_err('INVALID_ACTION', 'Invalid action.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- 4) Permissions: only the public RPCs are callable from the browser
-- ---------------------------------------------------------------------------
revoke all on function public._mf_valid_user_id(text), public._mf_gen_pin(), public._mf_err(text, text), public._mf_staff_role(text),
  public._mf_role_key_ok(text, text), public._mf_default_role_key(text), public._mf_facility(text), public._mf_session_user(text),
  public._mf_can_manage_in(public.app_users, text, text), public._mf_can_manage(public.app_users, public.app_users) from public, anon, authenticated;

revoke all on function public.check_user_id_available(text),
  public.issue_temp_credentials(text, text, text, text, text, text),
  public.activate_user_with_pin(text, text, text, text, text),
  public.verify_user_login(text, text, text),
  public.logout_session(text),
  public.list_managed_users(text),
  public.reset_temp_pin(text, uuid),
  public.manage_user_status(text, uuid, text) from public;

grant execute on function public.check_user_id_available(text),
  public.issue_temp_credentials(text, text, text, text, text, text),
  public.activate_user_with_pin(text, text, text, text, text),
  public.verify_user_login(text, text, text),
  public.logout_session(text),
  public.list_managed_users(text),
  public.reset_temp_pin(text, uuid),
  public.manage_user_status(text, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) One-time import of the old logins (authority_users, staff_users, Settings JSON users, department doctors)
--    Old SHA-256 passwords keep working and are upgraded to bcrypt on the first successful login.
--    A User ID already used by someone in ANOTHER facility is renamed "<id>-<hospital code>" (see NOTICE lines).
-- ---------------------------------------------------------------------------
create table if not exists public.app_users_migration_log (name text primary key, done_at timestamptz not null default now());
revoke all on public.app_users_migration_log from anon, authenticated;
alter table public.app_users_migration_log enable row level security;

do $mig$
declare
  r record; k record; v_uid text; v_try int; v_cnt_in int := 0; v_cnt_skip int := 0; v_cnt_ren int := 0;
  v_code text; f record;
begin
  if exists (select 1 from public.app_users_migration_log where name = 'legacy_logins_v1') then
    raise notice 'legacy logins already imported - skipped';
    return;
  end if;

  perform set_config('search_path', 'public, extensions', true);   -- pgcrypto lives in "extensions" on Supabase
  create temp table _done (orig text, fac text) on commit drop;
  create temp table _legacy (prio int, user_id text, name text, role text, role_key text, facility_id text, password_hash text,
    temp_pin text, is_activated boolean, is_active boolean, taluka text, district text, region text, created_at timestamptz) on commit drop;

  -- 1) authority_users (THO / CDHO / RDD)
  if to_regclass('public.authority_users') is not null then
    execute $q$ insert into _legacy
      select 1, user_id::text, name::text, upper(role::text), null, null,
             case when coalesce(password_hash,'') = '' then null else 'sha256$' || password_hash end, null,
             coalesce(password_hash,'') <> '', coalesce(is_active, true), taluka::text, district::text, region::text, now()
      from public.authority_users where upper(role::text) in ('THO','CDHO','RDD') and coalesce(user_id,'') <> '' $q$;
  end if;

  -- 2) staff_users (self-password staff created with temp PIN)
  if to_regclass('public.staff_users') is not null then
    execute $q$ insert into _legacy
      select 2, s.user_id::text, s.name::text,
        case when s.role_key = 'admin' then 'FACILITY_ADMIN'
             when s.role_key in ('doctor','ipd_doctor') then 'DOCTOR'
             when s.role_key = 'reception_emergency' then 'EMERGENCY'
             when s.role_key like 'reception%' then 'RECEPTION'
             when s.role_key = 'nursing' or s.role_key like 'nursing\_dept:%' or s.role_key like 'ipd\_ward:%' then 'NURSING'
             when s.role_key = 'lab' or s.role_key like 'lab:%' then 'LAB'
             when s.role_key = 'pharmacy' then 'PHARMACY' end,
        case when s.role_key = 'ipd_doctor' then 'doctor' else s.role_key end,
        s.hospital_id::text,
        case when coalesce(s.is_password_set,false) and coalesce(s.pass_hash,'') <> '' then 'sha256$' || s.pass_hash end,
        case when coalesce(s.is_password_set,false) then null else s.temp_pin end,
        coalesce(s.is_password_set,false) and coalesce(s.pass_hash,'') <> '', coalesce(s.is_active, true),
        hs.taluka::text, hs.district::text, hs.region::text, coalesce(s.created_at, now())
      from public.staff_users s left join public.hospital_settings hs on hs.hospital_id::text = s.hospital_id::text
      where coalesce(s.user_id,'') <> '' $q$;
  end if;

  -- 3) Settings > role users (role_passwords.__users: { "<role key>": [ {userId, name, passHash} ] })
  begin
    for r in select hs.hospital_id::text hid, hs.taluka::text taluka, hs.district::text district, hs.region::text region, hs.role_passwords::jsonb rp
               from public.hospital_settings hs where jsonb_typeof(hs.role_passwords::jsonb -> '__users') = 'object' loop
      for k in select e.key, u.value from jsonb_each(r.rp -> '__users') e, jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) u(value) loop
        if coalesce(k.value ->> 'userId','') = '' or coalesce(k.value ->> 'passHash','') = '' then continue; end if;
        insert into _legacy values (3, k.value ->> 'userId', coalesce(nullif(k.value ->> 'name',''), k.value ->> 'userId'),
          case when k.key = 'reception_emergency' then 'EMERGENCY' when k.key like 'reception%' then 'RECEPTION'
               when k.key = 'nursing' or k.key like 'nursing\_dept:%' or k.key like 'ipd\_ward:%' then 'NURSING'
               when k.key = 'lab' or k.key like 'lab:%' then 'LAB' when k.key = 'pharmacy' then 'PHARMACY' end,
          k.key, r.hid, 'sha256$' || (k.value ->> 'passHash'), null, true, true, r.taluka, r.district, r.region, now());
      end loop;
    end loop;
  exception when others then raise notice 'Settings role users not imported: %', sqlerrm; end;

  -- 4) department doctors (userId + pin kept in Settings > departments)
  begin
    for r in select hs.hospital_id::text hid, hs.taluka::text taluka, hs.district::text district, hs.region::text region, hs.departments::jsonb deps
               from public.hospital_settings hs where jsonb_typeof(hs.departments::jsonb) = 'array' loop
      for k in select d.value from jsonb_array_elements(r.deps) dep(value), jsonb_array_elements(case when jsonb_typeof(dep.value -> 'doctors') = 'array' then dep.value -> 'doctors' else '[]'::jsonb end) d(value) loop
        if coalesce(k.value ->> 'userId','') = '' or coalesce(k.value ->> 'pin','') = '' then continue; end if;
        insert into _legacy values (4, k.value ->> 'userId', coalesce(nullif(k.value ->> 'name',''), k.value ->> 'userId'), 'DOCTOR', 'doctor', r.hid,
          crypt(k.value ->> 'pin', gen_salt('bf')), null, true, true, r.taluka, r.district, r.region, now());
      end loop;
    end loop;
  exception when others then raise notice 'Department doctors not imported: %', sqlerrm; end;

  -- 5) insert with global de-duplication
  for r in select * from _legacy where role is not null order by prio, created_at, user_id loop
    v_uid := btrim(r.user_id);
    if v_uid = '' then continue; end if;
    if exists (select 1 from _done d where d.orig = lower(v_uid) and d.fac is not distinct from r.facility_id) then
      v_cnt_skip := v_cnt_skip + 1; continue;              -- same person listed under several desks of one hospital
    end if;
    if exists (select 1 from public.app_users a where lower(a.user_id) = lower(v_uid)) then
      if exists (select 1 from public.app_users a where lower(a.user_id) = lower(v_uid) and a.facility_id is not distinct from r.facility_id) then
        v_cnt_skip := v_cnt_skip + 1; continue;            -- same person, several desks in the same hospital
      end if;
      select hospital_code into v_code from public._mf_facility(r.facility_id);
      v_uid := v_uid || '-' || lower(coalesce(nullif(v_code, ''), left(coalesce(r.facility_id, 'x'), 6)));
      v_try := 1;
      while exists (select 1 from public.app_users a where lower(a.user_id) = lower(v_uid)) loop
        v_try := v_try + 1; v_uid := btrim(r.user_id) || '-' || lower(coalesce(nullif(v_code, ''), left(coalesce(r.facility_id, 'x'), 6))) || v_try;
      end loop;
      v_cnt_ren := v_cnt_ren + 1;
      raise notice 'User ID "%" already used elsewhere - imported as "%"', r.user_id, v_uid;
    end if;
    insert into public.app_users (user_id, name, password_hash, temp_pin, is_activated, is_active, role, role_key, facility_id, taluka_id, district_id, region_id, created_at, activated_at)
    values (v_uid, r.name, r.password_hash, r.temp_pin, r.is_activated, r.is_active, r.role, r.role_key, r.facility_id, r.taluka, r.district, r.region, r.created_at,
            case when r.is_activated then now() end);
    insert into _done values (lower(btrim(r.user_id)), r.facility_id);
    v_cnt_in := v_cnt_in + 1;
  end loop;

  insert into public.app_users_migration_log (name) values ('legacy_logins_v1');
  raise notice 'legacy logins imported: %, same-hospital duplicates skipped: %, renamed: %', v_cnt_in, v_cnt_skip, v_cnt_ren;
end $mig$;

-- Create the very first RDD by hand (change values), then RDD issues CHC admins, THO issues PHC admins:
--   insert into public.app_users (user_id, name, role, region_id, is_activated, password_hash)
--   values ('rdd-gandhinagar', 'RDD Gandhinagar', 'RDD', 'Gandhinagar', true, extensions.crypt('ChangeMe#123', extensions.gen_salt('bf')));
