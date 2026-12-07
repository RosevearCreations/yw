begin;
set local lock_timeout='3s';
-- Owner is a distinct profile classification, not a platform/staff administrator.
-- All company business authority still comes from ywi_companies.owner_user_id.
alter table public.profiles add constraint profiles_role_check_owner_v2
 check (role in ('worker','employee','staff','onsite_admin','site_leader','supervisor','hse','job_admin','admin','owner')) not valid;
alter table public.profiles validate constraint profiles_role_check_owner_v2;
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles rename constraint profiles_role_check_owner_v2 to profiles_role_check;
create or replace function public.ywi_profile_role_guard_489()
returns trigger language plpgsql set search_path='' as $fn$
begin
 if (select auth.uid()) is not null then
  if tg_op='INSERT' then
   if lower(coalesce(new.role,'')) in ('admin','hse','supervisor','site_leader','job_admin','onsite_admin','owner')
    or lower(coalesce(new.staff_tier,'')) in ('admin','hse','supervisor','site_leader','job_admin','onsite_admin','owner') then
     raise exception 'Global access requires trusted administrator provisioning';
   end if;
  elsif new.role is distinct from old.role or new.staff_tier is distinct from old.staff_tier then
   raise exception 'Global role and staff tier cannot be changed by a user session';
  end if;
 end if;
 if new.role='owner' then
  if tg_op='INSERT' or (tg_op='UPDATE' and new.role is distinct from old.role) then
   if not exists(select 1 from public.ywi_companies c where c.owner_user_id=new.id)
    or exists(select 1 from public.ywi_platform_administrators_489 a where a.user_id=new.id) then
     raise exception 'Company Owner role requires registered company ownership and no platform administrator registration';
   end if;
  end if;
 end if;
 return new;
end $fn$;
-- Preserve the existing basic staff-level rank, not supervisor/admin access.
create or replace function public.role_rank(input_role text)
returns integer language sql immutable set search_path='' as $fn$
 select case lower(coalesce(input_role,''))
 when 'worker' then 10 when 'employee' then 10 when 'owner' then 10
 when 'staff' then 15 when 'onsite_admin' then 18 when 'site_leader' then 20
 when 'supervisor' then 30 when 'hse' then 40 when 'job_admin' then 45
 when 'admin' then 50 else 0 end;
$fn$;
-- Legacy global module defaults remain at the pre-existing baseline.
-- This helper is not the company ownership authority.
create or replace function public.ywi_normalized_profile_role(p_profile_id uuid)
returns text language sql stable security definer set search_path='public' as $fn$
 select case lower(coalesce((select role from public.profiles where id=p_profile_id and coalesce(is_active,true)=true),'employee'))
 when 'worker' then 'employee' when 'staff' then 'employee' when 'owner' then 'employee'
 else lower(coalesce((select role from public.profiles where id=p_profile_id and coalesce(is_active,true)=true),'employee')) end;
$fn$;
-- Owner explicitly authorized this one sample-company profile.
do $fn$
declare changed integer; already integer;
begin
 update public.profiles p set role='owner'
 from public.ywi_companies c
 where c.id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'::uuid
 and c.name='Rosevear Landscaping' and c.owner_user_id=p.id
 and lower(p.username)='rosevear' and p.full_name='Jordan Rosevear'
 and p.is_active=true and p.role='employee'
 and not exists(select 1 from public.ywi_platform_administrators_489 a where a.user_id=p.id);
 get diagnostics changed=row_count;
 select count(*) into already from public.profiles p join public.ywi_companies c on c.owner_user_id=p.id
 where c.id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'::uuid
 and c.name='Rosevear Landscaping' and p.full_name='Jordan Rosevear' and lower(p.username)='rosevear'
 and p.role='owner' and p.is_active and not exists(select 1 from public.ywi_platform_administrators_489 a where a.user_id=p.id);
 if changed>1 or already<>1 then raise exception 'Exact owner account verification failed';end if;
 if public.role_rank('owner')<>public.role_rank('employee') or public.role_rank('owner')>=public.role_rank('supervisor') then raise exception 'Owner must not gain global seniority';end if;
end $fn$;
commit;
