\set ON_ERROR_STOP on
-- Disposable fixture only, no production records.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema yw602_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb$$;
create table auth.sessions(id uuid primary key,user_id uuid,aal text,not_after timestamptz);
create table public.profiles(id uuid primary key,is_active boolean);
create table public.ywi_companies(id uuid primary key,owner_user_id uuid);
create table public.client_sites(id uuid primary key,client_id uuid,is_active boolean);
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid);
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid);
create function yw602_private.dispatch_site_owned_608(p_company uuid,p_site uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.ywi_company_site_links_422 l join public.client_sites s on s.id=l.client_site_id and s.client_id=l.client_id and s.is_active join public.ywi_company_client_links_422 cl on cl.company_id=l.company_id and cl.client_id=l.client_id where l.company_id=p_company and l.client_site_id=p_site)
 and not exists(select 1 from public.ywi_company_site_links_422 l where l.client_site_id=p_site and l.company_id<>p_company)
$$;
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,work_order_number text,status text,legacy_job_id bigint);
create table public.job_sessions(id uuid primary key,work_order_id uuid,job_id bigint,session_date date,session_status text);
create table public.employee_time_entries(id uuid primary key,job_session_id uuid,job_id bigint,paid_work_minutes integer,unpaid_break_minutes integer,supervisor_approval_status text,private_notes text);
create table public.job_hazard_site_safety_plans(id uuid primary key,work_order_id uuid,client_site_id uuid,job_id bigint,plan_number text,field_date date,plan_status text,stop_work_required boolean,utility_locate_confirmed boolean,supervisor_review_status text);
create table public.work_order_quality_control_runs(id uuid primary key,work_order_id uuid,job_session_id uuid,run_status text,review_status text,crew_completed_at timestamptz,reviewed_at timestamptz);
create table public.work_order_quality_control_deficiencies(id uuid primary key,qc_run_id uuid,severity text,deficiency_status text,opened_at timestamptz,resolved_at timestamptz);
create table public.work_order_quality_control_rework_events(id uuid primary key,deficiency_id uuid,event_type text,recorded_at timestamptz,resolution_execution_proof_id uuid);
insert into public.profiles values('10000000-0000-4000-8000-000000000001',true),('10000000-0000-4000-8000-000000000002',true);
insert into auth.sessions values('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','aal2',now()+interval '1 day');
insert into public.ywi_companies values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',true);
insert into public.ywi_company_client_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.work_orders values('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','FIXTURE-A','scheduled',1),('50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','FOREIGN','scheduled',2);
insert into public.job_sessions values('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,current_date,'completed'),('60000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002',2,current_date,'completed');
insert into public.employee_time_entries values('70000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001',1,420,30,'approved','DO NOT EXPOSE'),('70000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001',1,180,15,'pending','DO NOT EXPOSE'),('70000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001',2,999,0,'approved','FOREIGN');
insert into public.job_hazard_site_safety_plans values('71000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',1,'SAFE-A',current_date,'open',true,false,'pending'),('71000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002',2,'FOREIGN',current_date,'open',false,true,'approved');
insert into public.work_order_quality_control_runs values('72000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001','completed','pending',now(),null),('72000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002','completed','approved',now(),now());
insert into public.work_order_quality_control_deficiencies values('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','high','open',now(),null),('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002','low','closed',now(),now());
insert into public.work_order_quality_control_rework_events values('74000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001','scheduled',now(),null),('74000000-0000-4000-8000-000000000002','73000000-0000-4000-8000-000000000002','resolved',now(),null);
\ir ../sql/yw613_workforce_review.sql
begin;
do $$declare c uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='50000000-0000-4000-8000-000000000001'; r jsonb;
begin
 if has_function_privilege('anon','public.ywi_613_owner_workforce_review(uuid,uuid,uuid)','EXECUTE') then raise exception 'anon grant';end if;
 begin perform public.ywi_613_owner_workforce_review(c,o);raise exception 'anonymous allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 r:=public.ywi_613_owner_workforce_review(c,null);
 if jsonb_array_length(r->'orders')<>1 or r->'orders'->0->>'number'<>'FIXTURE-A' then raise exception 'roster not scoped';end if;
 begin perform public.ywi_613_owner_workforce_review(c,o);raise exception 'AAL1 detail accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 r:=public.ywi_613_owner_workforce_review(c,o);
 if (r->'attendance'->0->>'recorded_paid_minutes')::int<>600 or (r->'attendance'->0->>'review_required_count')::int<>1 or (r->'attendance'->0->>'recorded_break_minutes')::int<>45 then raise exception 'attendance mismatch';end if;
 if jsonb_array_length(r->'safety')<>1 or r->'safety'->0->>'stop_work_required'<>'true' or jsonb_array_length(r->'quality')<>1 or jsonb_array_length(r->'deficiencies')<>1 or jsonb_array_length(r->'rework')<>1 then raise exception 'scope or safety mismatch';end if;
 if r::text like '%DO NOT EXPOSE%' or r::text like '%FOREIGN%' or r->>'field_release_authorized'<>'false' or r->>'payroll_authorized'<>'false' or r->>'qualification_verified'<>'false' or r->>'legal_compliance_certified'<>'false' then raise exception 'unsafe evidence';end if;
 begin perform public.ywi_613_owner_workforce_review(c,'50000000-0000-4000-8000-000000000002');raise exception 'foreign job allowed';exception when insufficient_privilege then null;end;
 insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 begin perform public.ywi_613_owner_workforce_review(c,o);raise exception 'ambiguous site allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_613_owner_workforce_review(c,null);raise exception 'foreign owner allowed';exception when insufficient_privilege then null;end;
end$$;
rollback;
