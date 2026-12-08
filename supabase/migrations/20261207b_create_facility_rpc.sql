-- MedFlow AI - RDD creates a facility through a token-checked RPC (the browser has no INSERT right on hospitals).
-- Run after 20261207_app_users_auth.sql. Safe to re-run.
create or replace function public.create_facility(p_token text, p_name text, p_type text, p_taluka text, p_district text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.app_users; v_type text := upper(btrim(coalesce(p_type, ''))); v_name text := btrim(coalesce(p_name, ''));
        v_tal text := btrim(coalesce(p_taluka, '')); v_dist text := btrim(coalesce(p_district, ''));
        v_abbr text; v_prefix text; v_n int; v_code text; v_id uuid;
begin
  a := public._mf_session_user(p_token);
  if a.id is null then return public._mf_err('SESSION_EXPIRED', 'Session expired. Please log in again.'); end if;
  if a.role <> 'RDD' then return public._mf_err('FORBIDDEN', 'Only RDD can create facilities.'); end if;
  if v_type not in ('CHC','SDH','CIVIL','PHC') then return public._mf_err('INVALID_TYPE', 'Invalid facility type.'); end if;
  if v_name = '' or v_tal = '' or v_dist = '' or btrim(coalesce(a.region_id, '')) = '' then
    return public._mf_err('MISSING', 'Name, Taluka and District are required.');
  end if;

  perform pg_advisory_xact_lock(hashtext('mf_create_facility'));
  v_abbr := upper(coalesce(nullif(left(regexp_replace(v_tal, '[^a-zA-Z]', '', 'g'), 3), ''), 'XXX'));
  v_prefix := v_type || '-' || v_abbr || '-';
  select coalesce(max(substr(c, length(v_prefix) + 1)::int), 0) + 1 into v_n
    from (select hospital_code::text c from public.hospital_settings where hospital_code ilike v_prefix || '%'
          union select code::text from public.hospitals where code ilike v_prefix || '%') x
   where substr(c, length(v_prefix) + 1) ~ '^[0-9]+$';
  v_code := v_prefix || lpad(v_n::text, 2, '0');

  insert into public.hospitals (code, name) values (v_code, v_name) returning id into v_id;
  insert into public.hospital_settings (hospital_id, name, hospital_code, facility_type, taluka, district, region, assignment_mode)
  values (v_id, v_name, v_code, v_type, v_tal, v_dist, a.region_id, 'Automatic');
  return jsonb_build_object('ok', true, 'hospital_id', v_id::text, 'hospital_code', v_code, 'facility_type', v_type);
end $$;

revoke all on function public.create_facility(text, text, text, text, text) from public;
grant execute on function public.create_facility(text, text, text, text, text) to anon, authenticated;
