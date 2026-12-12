begin;
create schema yw622_private;
revoke all on schema yw622_private from public,anon,authenticated;
create table yw622_private.registration_requests(
 id uuid primary key default gen_random_uuid(), applicant_id uuid not null references auth.users(id),
 setup jsonb not null, status text not null default 'submitted' check(status in ('submitted','reviewed','needs_changes')),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references auth.users(id),
 unique(applicant_id), check(jsonb_typeof(setup)='object')
);
alter table yw622_private.registration_requests enable row level security;
revoke all on yw622_private.registration_requests from public,anon,authenticated,service_role;
create function yw622_private.actor() returns uuid language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid();
begin
 if a is null or not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=a and p.is_active and u.email_confirmed_at is not null) then raise exception 'Verified active account required' using errcode='42501';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor session required' using errcode='42501';end if;
 return a;
end $f$;
revoke all on function yw622_private.actor() from public,anon,authenticated,service_role;
create function public.ywi_622_registration(p_setup jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $f$
declare a uuid:=yw622_private.actor(); x yw622_private.registration_requests%rowtype; clean jsonb; name text; region text; zone text; country text; services jsonb; roles jsonb; n int;
begin
 if p_setup is not null then
  if jsonb_typeof(p_setup) is distinct from 'object' or octet_length(p_setup::text)>10000 or (p_setup - array['company_name','country','region','timezone','services','roles','confirmed'])<>'{}'::jsonb or p_setup->'confirmed' is distinct from 'true'::jsonb then raise exception 'Confirm the requested company setup';end if;
  name:=btrim(coalesce(p_setup->>'company_name',''));region:=btrim(coalesce(p_setup->>'region',''));country:=p_setup->>'country';zone:=p_setup->>'timezone';services:=p_setup->'services';roles:=p_setup->'roles';
  if length(name) not between 2 and 120 or length(region) not between 2 and 80 or name~'[[:cntrl:]]' or region~'[[:cntrl:]]' or country is null or country not in ('CA','US') or zone is null or zone not in ('America/Toronto','America/Halifax','America/St_Johns','America/Winnipeg','America/Regina','America/Edmonton','America/Vancouver','America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Phoenix','America/Anchorage','Pacific/Honolulu') then raise exception 'Valid company name, region and supported time zone required';end if;
  if jsonb_typeof(services) is distinct from 'array' or jsonb_array_length(services) not between 1 and 7 or exists(select 1 from jsonb_array_elements(services) v where jsonb_typeof(v)<>'string' or v#>>'{}' not in ('landscape','snow_removal','snow_plowing','construction','arboriculture','septic','water_parks')) or (select count(distinct v) from jsonb_array_elements(services)v)<>jsonb_array_length(services) then raise exception 'Choose distinct supported service industries';end if;
  if jsonb_typeof(roles) is distinct from 'array' or jsonb_array_length(roles)>4 or exists(select 1 from jsonb_array_elements(roles) v where jsonb_typeof(v)<>'string' or v#>>'{}' not in ('manager','dispatcher','crew','bookkeeper')) or (select count(distinct v) from jsonb_array_elements(roles)v)<>jsonb_array_length(roles) then raise exception 'Choose supported planned staff roles';end if;
  clean:=jsonb_build_object('company_name',name,'region',region,'country',country,'timezone',zone,'services',(select jsonb_agg(v order by v) from jsonb_array_elements(services)v),'roles',(select coalesce(jsonb_agg(v order by v),'[]'::jsonb) from jsonb_array_elements(roles)v));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text,622));
  select * into x from yw622_private.registration_requests where applicant_id=a for update;
  if found then
   if x.setup is distinct from clean then
    if x.status<>'needs_changes' then raise exception 'Existing registration requires review before changes';end if;
    update yw622_private.registration_requests set setup=clean,status='submitted',reviewed_at=null,reviewed_by=null where id=x.id returning * into x;
   end if;
  else insert into yw622_private.registration_requests(applicant_id,setup) values(a,clean) returning * into x;end if;
 else select * into x from yw622_private.registration_requests where applicant_id=a;end if;
 return jsonb_build_object('state','registration_intake','applicant_id',a,'request_id',x.id,'setup',x.setup,'status',coalesce(x.status,'not_submitted'),'company_created',false,'roles_granted',false,'services_enabled',false,'subscription_created',false);
end $f$;
revoke all on function public.ywi_622_registration(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_622_registration(jsonb) to authenticated;
create function public.ywi_622_registration_review(p_after uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=yw622_private.actor(); rows jsonb;
begin
 if not public.ywi_is_platform_administrator_489() then raise exception 'Verified platform administrator required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]') into rows from (select id,setup,status,created_at,reviewed_at from yw622_private.registration_requests where p_after is null or id>p_after order by id limit 100)v;
 return jsonb_build_object('state','registration_review','requests',rows,'company_created',false,'roles_granted',false,'services_enabled',false,'subscription_created',false);
end $f$;
revoke all on function public.ywi_622_registration_review(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_622_registration_review(uuid) to authenticated;
create function public.ywi_622_registration_decision(p_id uuid,p_decision text) returns jsonb language plpgsql security definer set search_path='' as $f$
declare a uuid:=yw622_private.actor(); x yw622_private.registration_requests%rowtype;
begin
 if not public.ywi_is_platform_administrator_489() then raise exception 'Verified platform administrator required' using errcode='42501';end if;
 if p_decision is null or p_decision not in ('reviewed','needs_changes') then raise exception 'Invalid review decision';end if;
 select * into x from yw622_private.registration_requests where id=p_id for update;
 if not found or x.applicant_id=a then raise exception 'Independent registration review required' using errcode='42501';end if;
 if x.status<>p_decision then
  if x.status<>'submitted' then raise exception 'Registration already reviewed';end if;
  update yw622_private.registration_requests set status=p_decision,reviewed_at=now(),reviewed_by=a where id=p_id returning * into x;
 end if;
 return jsonb_build_object('state','registration_decision','request_id',x.id,'status',x.status,'company_created',false,'roles_granted',false,'services_enabled',false,'subscription_created',false);
end $f$;
revoke all on function public.ywi_622_registration_decision(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ywi_622_registration_decision(uuid,text) to authenticated;
commit;
