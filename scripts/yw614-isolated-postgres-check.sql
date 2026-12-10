\set ON_ERROR_STOP on
-- Disposable isolated fixtures. No production records or external actions.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema yw602_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table public.profiles(id uuid primary key,is_active boolean);
create table public.ywi_companies(id uuid primary key,owner_user_id uuid);
create table public.client_sites(id uuid primary key,client_id uuid,is_active boolean);
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid);
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid);
create function yw602_private.dispatch_site_owned_608(p_company uuid,p_site uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.ywi_company_site_links_422 l join public.client_sites s on s.id=l.client_site_id and s.client_id=l.client_id and s.is_active join public.ywi_company_client_links_422 cl on cl.company_id=l.company_id and cl.client_id=l.client_id where l.company_id=p_company and l.client_site_id=p_site)
 and not exists(select 1 from public.ywi_company_site_links_422 l where l.client_site_id=p_site and l.company_id<>p_company)
$$;
create table public.ywi_company_service_modules(company_id uuid,module_key text,enabled boolean,primary key(company_id,module_key));
create table public.estimates(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,service_module_key text);
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,service_module_key text,estimate_id uuid,legacy_job_id bigint);
create table public.dispatch_schedule_items(id uuid primary key,work_order_id uuid,client_site_id uuid,job_id bigint);
create table public.job_sessions(id uuid primary key,work_order_id uuid,job_id bigint,session_status text);
create table public.work_order_quality_control_runs(id uuid primary key,work_order_id uuid,job_session_id uuid);
insert into public.profiles values('10000000-0000-4000-8000-000000000001',true),('10000000-0000-4000-8000-000000000002',true);
insert into public.ywi_companies values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',true);
insert into public.ywi_company_client_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.ywi_company_service_modules select '20000000-0000-4000-8000-000000000001'::uuid,k,true from unnest(array['landscape','snow_removal','snow_plowing','construction','arboriculture','septic','water_parks']) k;
insert into public.ywi_company_service_modules values('20000000-0000-4000-8000-000000000002','landscape',true);
insert into public.estimates select ('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',k from unnest(array['landscape','snow_removal','snow_plowing','construction','arboriculture','septic','water_parks']) with ordinality a(k,n);
insert into public.work_orders select ('60000000-0000-4000-8000-'||right(id::text,12))::uuid,company_id,client_id,client_site_id,service_module_key,id,row_number() over(order by id) from public.estimates;
insert into public.dispatch_schedule_items select gen_random_uuid(),id,client_site_id,legacy_job_id from public.work_orders;
insert into public.job_sessions select ('70000000-0000-4000-8000-'||right(id::text,12))::uuid,id,legacy_job_id,'completed' from public.work_orders;
insert into public.work_order_quality_control_runs select gen_random_uuid(),work_order_id,id from public.job_sessions;
-- Foreign records and deliberately mismatched source evidence must not count.
insert into public.estimates values('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','landscape');
insert into public.work_orders values('60000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','landscape','50000000-0000-4000-8000-000000000099',99);
insert into public.dispatch_schedule_items values(gen_random_uuid(),'60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002',99);
insert into public.job_sessions values('70000000-0000-4000-8000-000000000099','60000000-0000-4000-8000-000000000001',99,'completed');
insert into public.work_order_quality_control_runs values(gen_random_uuid(),'60000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000099');
\ir ../sql/yw614_service_coverage.sql
begin;
do $$declare c uuid:='20000000-0000-4000-8000-000000000001'; r jsonb; x jsonb;
begin
 if has_function_privilege('anon','public.ywi_614_owner_service_coverage(uuid)','EXECUTE') then raise exception 'anonymous grant';end if;
 begin perform public.ywi_614_owner_service_coverage(c);raise exception 'anonymous access accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 r:=public.ywi_614_owner_service_coverage(c);
 if jsonb_array_length(r->'services')<>7 or r->>'acceptance_certified'<>'false' or r->>'entitlement_changes_authorized'<>'false' or r->>'external_actions_authorized'<>'false' then raise exception 'invalid coverage envelope';end if;
 for x in select value from jsonb_array_elements(r->'services') loop
  if x->>'coverage_state'<>'evidence_present_review_required' or x->>'acceptance_certified'<>'false' or (x->>'estimate_count')::int<>1 or (x->>'work_order_count')::int<>1 or (x->>'linked_estimate_order_count')::int<>1 or (x->>'dispatch_count')::int<>1 or (x->>'completed_session_count')::int<>1 or (x->>'quality_run_count')::int<>1 then raise exception 'bad service coverage: %',x;end if;
 end loop;
 update public.ywi_company_service_modules set enabled=false where company_id=c and module_key='septic';
 delete from public.work_order_quality_control_runs where work_order_id='60000000-0000-4000-8000-000000000007';
 r:=public.ywi_614_owner_service_coverage(c);
 if r->'services'->5->>'coverage_state'<>'disabled' or r->'services'->6->>'coverage_state'<>'missing_evidence' then raise exception 'missing or disabled false pass';end if;
 insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 r:=public.ywi_614_owner_service_coverage(c);
 if exists(select 1 from jsonb_array_elements(r->'services') s where (s->>'work_order_count')::int<>0 or (s->>'estimate_count')::int<>0) then raise exception 'ambiguous site leaked';end if;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_614_owner_service_coverage(c);raise exception 'foreign owner accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
