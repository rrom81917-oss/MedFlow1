-- MedFlow AI - Step B of hospital-wise security: Row Level Security scoped by the hospital_id claim of the login JWT.
-- RUN AFTER 20261208_jwt_login.sql AND AFTER deploying the new frontend (it must send the JWT), otherwise the app shows no data.
-- Safe to re-run. Check the NOTICE lines at the end (tables secured / tables still open).
--
-- Result:
--   * anon (= anyone with the public key from DevTools) has NO access to any patient / hospital table.
--   * A logged-in user only sees and writes rows of ITS OWN hospital (claim hospital_id).
--   * THO / CDHO / RDD can read hospital + settings rows inside their jurisdiction (same rules as the dashboard), nothing else.
--   * Only FACILITY_ADMIN of a hospital can change that hospital's settings.

-- ---------------------------------------------------------------------------
-- 1) Claim helpers
-- ---------------------------------------------------------------------------
create or replace function public._mf_fid() returns text language sql stable as $$
  select nullif(coalesce(auth.jwt() ->> 'hospital_id', ''), '')
$$;
create or replace function public._mf_arole() returns text language sql stable as $$
  select coalesce(auth.jwt() ->> 'app_role', '')
$$;

-- may the logged-in THO / CDHO / RDD see this facility? (mirrors listFacilitiesForAuthority)
create or replace function public._mf_authority_sees(p_facility text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := public._mf_arole(); j jsonb := auth.jwt(); f record;
begin
  if r not in ('RDD', 'CDHO', 'THO') or p_facility is null then return false; end if;
  select upper(btrim(facility_type::text)) ft, lower(btrim(coalesce(taluka::text, ''))) tk,
         lower(btrim(coalesce(district::text, ''))) ds, lower(btrim(coalesce(region::text, ''))) rg
    into f from public.hospital_settings where hospital_id::text = p_facility limit 1;
  if not found then return false; end if;
  if r = 'THO' then
    return f.ft in ('PHC', 'SC') and f.tk <> '' and f.tk = lower(btrim(coalesce(j ->> 'taluka', '')))
       and (coalesce(j ->> 'district', '') = '' or f.ds = lower(btrim(j ->> 'district')));
  elsif r = 'CDHO' then
    return f.ft in ('PHC', 'CHC', 'SDH', 'CIVIL') and f.ds <> '' and f.ds = lower(btrim(coalesce(j ->> 'district', '')));
  end if;
  return f.ft in ('CHC', 'SDH', 'CIVIL') and f.rg <> '' and f.rg = lower(btrim(coalesce(j ->> 'region', '')));
end $$;

revoke all on function public._mf_fid(), public._mf_arole(), public._mf_authority_sees(text) from public;
grant execute on function public._mf_fid(), public._mf_arole(), public._mf_authority_sees(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Every table with a hospital_id column -> own-hospital policy (patients, inventory, icu_*, lab_*, ...)
-- ---------------------------------------------------------------------------
do $$
declare t record; p record; secured text[] := '{}';
begin
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'hospital_id'
      and c.table_name not in ('app_users','app_sessions','app_users_migration_log','app_secrets','hospital_settings','profiles',
                               'staff_users','authority_users','icu_devices')
  loop
    execute format('alter table public.%I enable row level security', t.table_name);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t.table_name loop
      execute format('drop policy %I on public.%I', p.policyname, t.table_name);
    end loop;
    execute format('revoke all on public.%I from anon', t.table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t.table_name);
    execute format($f$create policy mf_own_hospital on public.%I for all to authenticated
      using (hospital_id::text = (select public._mf_fid()))
      with check (hospital_id::text = (select public._mf_fid()))$f$, t.table_name);
    secured := secured || t.table_name::text;
  end loop;
  raise notice 'hospital-scoped tables: %', secured;
end $$;

-- ---------------------------------------------------------------------------
-- 3) hospitals / hospital_settings / profiles
-- ---------------------------------------------------------------------------
do $$
declare p record;
begin
  if to_regclass('public.hospitals') is not null then
    alter table public.hospitals enable row level security;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'hospitals' loop
      execute format('drop policy %I on public.hospitals', p.policyname);
    end loop;
    revoke all on public.hospitals from anon;
    revoke insert, update, delete on public.hospitals from authenticated;     -- facilities are created by create_facility() only
    grant select on public.hospitals to authenticated;
    create policy mf_hospitals_read on public.hospitals for select to authenticated
      using (id::text = (select public._mf_fid()) or public._mf_authority_sees(id::text));
  end if;

  if to_regclass('public.hospital_settings') is not null then
    alter table public.hospital_settings enable row level security;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'hospital_settings' loop
      execute format('drop policy %I on public.hospital_settings', p.policyname);
    end loop;
    revoke all on public.hospital_settings from anon;
    grant select, insert, update on public.hospital_settings to authenticated;
    revoke delete on public.hospital_settings from authenticated;
    create policy mf_settings_read on public.hospital_settings for select to authenticated
      using (hospital_id::text = (select public._mf_fid()) or public._mf_authority_sees(hospital_id::text));
    create policy mf_settings_ins on public.hospital_settings for insert to authenticated
      with check (hospital_id::text = (select public._mf_fid()) and (select public._mf_arole()) = 'FACILITY_ADMIN');
    create policy mf_settings_upd on public.hospital_settings for update to authenticated
      using (hospital_id::text = (select public._mf_fid()) and (select public._mf_arole()) = 'FACILITY_ADMIN')
      with check (hospital_id::text = (select public._mf_fid()) and (select public._mf_arole()) = 'FACILITY_ADMIN');
  end if;

  if to_regclass('public.profiles') is not null then      -- only used by real Supabase Auth users (auth.uid())
    alter table public.profiles enable row level security;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' loop
      execute format('drop policy %I on public.profiles', p.policyname);
    end loop;
    revoke all on public.profiles from anon;
    grant select, update on public.profiles to authenticated;
    create policy mf_profiles_self_read on public.profiles for select to authenticated using (id = (select auth.uid()));
    create policy mf_profiles_self_upd  on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
  end if;

  -- legacy login tables (password hashes!): no browser access at all - app_users replaced them
  if to_regclass('public.staff_users') is not null then
    alter table public.staff_users enable row level security;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'staff_users' loop
      execute format('drop policy %I on public.staff_users', p.policyname);
    end loop;
    revoke all on public.staff_users from anon, authenticated;
  end if;
  if to_regclass('public.authority_users') is not null then
    alter table public.authority_users enable row level security;
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'authority_users' loop
      execute format('drop policy %I on public.authority_users', p.policyname);
    end loop;
    revoke all on public.authority_users from anon, authenticated;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) RPCs that took a hospital id / ids from the browser: only a logged-in user, not anon
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('authority_facility_stats') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
    raise notice 'MANUAL CHECK: % is SECURITY DEFINER? then it must filter p_ids with public._mf_authority_sees(id::text)', f.sig;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5) Storage bucket patient-images: only a logged-in user may upload; nobody can overwrite / delete from the browser
-- ---------------------------------------------------------------------------
do $$
declare p record;
begin
  if to_regclass('storage.objects') is null then return; end if;
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%patient-images%' loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
  create policy mf_patient_images_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'patient-images' and (select public._mf_fid()) is not null);
  -- Public bucket + getPublicUrl keeps working for display. For stricter privacy make the bucket private and use signed URLs.
end $$;

-- ---------------------------------------------------------------------------
-- 6) ICU bedside Raspberry Pi: per-hospital device key instead of the service_role key
-- ---------------------------------------------------------------------------
create table if not exists public.icu_devices (
  id uuid primary key default gen_random_uuid(),
  hospital_id text not null,
  label text,
  key_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.icu_devices enable row level security;
revoke all on public.icu_devices from anon, authenticated;
-- create a key (run in SQL editor, copy the printed key into the Pi's SUPABASE_KEY, it is never stored in clear):
--   with k as (select encode(gen_random_bytes(24), 'hex') as key)
--   insert into public.icu_devices (hospital_id, label, key_hash)
--   select '<HOSPITAL_ID>', 'ICU Pi 1', encode(digest(k.key, 'sha256'), 'hex') from k returning (select key from k) as device_key;

create or replace function public.icu_ingest_vitals(p_hospital_id text, p_device_key text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare n integer;
begin
  if p_hospital_id is null or p_device_key is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  if not exists (select 1 from public.icu_devices d
                 where d.hospital_id = p_hospital_id and d.key_hash = encode(digest(p_device_key, 'sha256'), 'hex')) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  insert into public.icu_vitals_log (hospital_id, bed_id, hr, sbp, dbp, spo2, rr, temp, fio2, peep, source, recorded_at)
  select x.hospital_id, x.bed_id, x.hr, x.sbp, x.dbp, x.spo2, x.rr, x.temp, x.fio2, x.peep, 'pi_bridge', coalesce(x.recorded_at, now())
  from jsonb_populate_recordset(null::public.icu_vitals_log,
         (select jsonb_agg(r || jsonb_build_object('hospital_id', p_hospital_id)) from jsonb_array_elements(p_rows) r)) x
  join public.icu_beds b on b.id::text = x.bed_id::text and b.hospital_id::text = p_hospital_id;   -- bed must belong to this hospital
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.icu_ingest_vitals(text, text, jsonb) from public;
grant execute on function public.icu_ingest_vitals(text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7) Audit: anything in public still open to anon, or still on a "using (true)" policy
-- ---------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity loop
    raise notice 'STILL OPEN (RLS off): public.%', r.relname;
  end loop;
  for r in select tablename, policyname from pg_policies
           where schemaname = 'public' and (qual = 'true' or with_check = 'true') loop
    raise notice 'STILL OPEN (using true): public.% / %', r.tablename, r.policyname;
  end loop;
  for r in select table_name from information_schema.role_table_grants
           where table_schema = 'public' and grantee = 'anon' group by table_name loop
    raise notice 'anon still has grants on public.% (harmless only if RLS is on with no anon policy)', r.table_name;
  end loop;
end $$;
