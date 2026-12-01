-- Disposable PostgreSQL only; never use a linked project or production data.
\set ON_ERROR_STOP on
do $$begin
 if current_database()<>'yw602_ci' or to_regclass('public.ywi_companies') is not null then raise exception 'empty YW602 isolated database required';end if;
end$$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
create extension pgcrypto with schema extensions;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)$$;
grant usage on schema auth to authenticated;
create table public.profiles(id uuid primary key,is_active boolean not null,role text default 'site_leader');
create table public.ywi_companies(id uuid primary key,name text not null,owner_user_id uuid not null references public.profiles,created_at timestamptz default now());
create table public.ywi_company_service_modules(company_id uuid,module_key text,enabled boolean);
create table public.client_sites(id uuid primary key,client_id uuid not null,site_name text,is_active boolean);
create table public.client_site_zones(id uuid primary key,client_site_id uuid,zone_name text,zone_type text,sort_order integer,is_active boolean);
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,work_order_number text,status text,created_at timestamptz default now());
alter table public.work_orders add column legacy_job_id bigint,add column estimate_id uuid;
create table public.change_orders(
 id uuid primary key default gen_random_uuid(),job_id bigint,work_order_id uuid references public.work_orders(id),estimate_id uuid,change_order_number text not null,status text not null,scope_summary text not null,reason text,
 estimated_cost_delta numeric default 0,estimated_charge_delta numeric default 0,actual_cost_delta numeric default 0,actual_charge_delta numeric default 0,notes text,created_by_profile_id uuid,
 service_context text,season_context text,field_discovery_summary text,field_discovered_by_profile_id uuid,field_discovered_at timestamptz,review_status text,customer_authorization_status text,
 scope_application_status text,invoice_evidence_status text,updated_at timestamptz default now()
);
create table public.change_order_evidence(id uuid primary key default gen_random_uuid(),change_order_id uuid references public.change_orders(id),evidence_type text,evidence_reference text,caption text,customer_safe boolean,captured_by_profile_id uuid,captured_at timestamptz);
-- Exact original function source is extracted by CI from the tracked predecessor SQL.
\ir yw602-original-discovery-fixture.generated.sql
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid,primary key(company_id,client_site_id));
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid,primary key(company_id,client_id));
create function public.ywi_is_platform_administrator_489() returns boolean language sql stable as $$select auth.uid()='00000000-0000-4000-8000-000000000006'::uuid$$;
\ir ../sql/yw602_property_portal.sql
\ir ../sql/yw603_multi_property_permissions.sql
\ir ../sql/yw604_service_wizard.sql
\ir ../sql/yw605_itemized_quotations.sql
\ir ../sql/yw606_property_service_issues.sql
begin;
create function public.fixture_id(n integer) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
grant execute on function public.fixture_id(integer) to authenticated;
insert into public.profiles(id,is_active) select public.fixture_id(i),true from generate_series(1,7) i;
insert into public.ywi_companies(id,name,owner_user_id) values(public.fixture_id(10),'Fixture A',public.fixture_id(1)),(public.fixture_id(11),'Fixture B',public.fixture_id(5));
insert into public.ywi_company_service_modules values(public.fixture_id(10),'landscaping',true),(public.fixture_id(11),'snow',false);
insert into public.client_sites values(public.fixture_id(20),public.fixture_id(30),'Fixture A property',true),(public.fixture_id(21),public.fixture_id(31),'Fixture B property',true);
insert into public.client_site_zones values(public.fixture_id(40),public.fixture_id(20),'North bed','garden',1,true),(public.fixture_id(41),public.fixture_id(21),'Foreign bed','garden',1,true);
insert into public.ywi_company_client_links_422 values(public.fixture_id(10),public.fixture_id(30)),(public.fixture_id(11),public.fixture_id(31));
insert into public.ywi_company_site_links_422 values(public.fixture_id(10),public.fixture_id(30),public.fixture_id(20)),(public.fixture_id(11),public.fixture_id(31),public.fixture_id(21));
insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status) values(public.fixture_id(50),public.fixture_id(10),public.fixture_id(30),public.fixture_id(20),'FIX-A','scheduled'),(public.fixture_id(51),public.fixture_id(11),public.fixture_id(31),public.fixture_id(21),'FIX-B','scheduled');
do $$declare t record;begin
 if (select count(*) from pg_class where relname like 'ywi_602_%' and relkind='r' and relrowsecurity)<>7 then raise exception 'seven RLS tables required';end if;
 for t in select oid,relname from pg_class where relname like 'ywi_602_%' and relkind='r' loop
  if has_table_privilege('anon',t.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',t.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role',t.oid,'INSERT,UPDATE,DELETE') then raise exception 'incorrect private grants: %',t.relname;end if;
 end loop;
 if has_function_privilege('anon','public.ywi_602_property_portal(text,jsonb)','EXECUTE') or not has_function_privilege('authenticated','public.ywi_602_property_portal(text,jsonb)','EXECUTE') then raise exception 'incorrect RPC grants';end if;
 if not has_function_privilege('anon','public.ywi_602_customer_portal(text,text,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.ywi_602_customer_portal(text,text,jsonb)','EXECUTE') or has_schema_privilege('anon','yw602_private','USAGE') then raise exception 'incorrect customer authority grants';end if;
end$$;

-- Second property in the same contractor, in addition to the foreign company.
insert into public.client_sites values(public.fixture_id(22),public.fixture_id(30),'Fixture A second property',true);
insert into public.ywi_company_site_links_422 values(public.fixture_id(10),public.fixture_id(30),public.fixture_id(22));
insert into public.client_site_zones values(public.fixture_id(42),public.fixture_id(22),'Second bed','garden',1,true);
insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status) values(public.fixture_id(52),public.fixture_id(10),public.fixture_id(30),public.fixture_id(22),'FIX-A2','scheduled');



set local role authenticated;
do $test$declare
 c uuid:=public.fixture_id(10);site uuid:=public.fixture_id(20);zone uuid:=public.fixture_id(40);work uuid:=public.fixture_id(50);
 p jsonb:=jsonb_build_object('company_id',c,'site_id',site);r jsonb;cust uuid;code text;other uuid;other_code text;issue uuid:=public.fixture_id(70);issue2 uuid:=public.fixture_id(71);fields jsonb;step jsonb;denied boolean;
begin
 perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Issue reporter fixture','confirmed',true));cust:=(r->>'customer_id')::uuid;code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',cust,'access_role','resident','confirmed',true,'expires_at',now()+interval '2 days'));
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Other reporter fixture','confirmed',true));other:=(r->>'customer_id')::uuid;other_code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',other,'access_role','resident','confirmed',true,'expires_at',now()+interval '2 days'));
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 fields:=p||jsonb_build_object('issue_id',issue,'operation_id',public.fixture_id(80),'expected_revision',0,'zone_id',zone,'work_order_id',work,'kind','maintenance','priority','priority','description','North bed needs attention','confirmed',true);
 denied:=false;begin perform public.ywi_602_customer_portal(code,'issue_report',fields||jsonb_build_object('zone_id',public.fixture_id(41)));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign zone report';end if;
 r:=public.ywi_602_customer_portal(code,'issue_report',fields);if r->>'revision'<>'1' then raise exception 'issue create';end if;
 r:=public.ywi_602_customer_portal(code,'issue_report',fields);if r->>'replayed'<>'true' then raise exception 'duplicate report';end if;
 r:=public.ywi_602_customer_portal(other_code,'overview',p);if jsonb_array_length(r->'service_issues')<>0 then raise exception 'other resident report leak';end if;
 step:=p||jsonb_build_object('issue_id',issue,'operation_id',public.fixture_id(81),'expected_revision',1,'status','acknowledged','note','Office reviewed the report','confirmed',true);
 denied:=false;begin perform public.ywi_602_customer_portal(other_code,'issue_withdraw',step);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'other reporter withdrawal';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'issue_triage',step);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'customer triage accepted';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('issue_triage',step);if r->>'revision'<>'2' then raise exception 'acknowledgment';end if;
 r:=public.ywi_602_property_portal('issue_triage',step);if r->>'replayed'<>'true' then raise exception 'duplicate status';end if;
 denied:=false;begin perform public.ywi_602_property_portal('issue_triage',step||jsonb_build_object('status','completed','operation_id',public.fixture_id(82),'expected_revision',2));exception when others then denied:=true;end;if not denied then raise exception 'illegal skip to completion';end if;
 perform public.ywi_602_property_portal('issue_triage',step||jsonb_build_object('status','scheduled','operation_id',public.fixture_id(83),'expected_revision',2));
 denied:=false;begin perform public.ywi_602_property_portal('issue_triage',step||jsonb_build_object('status','in_progress','operation_id',public.fixture_id(84),'expected_revision',3));exception when others then denied:=true;end;if not denied then raise exception 'unstarted original work reported active';end if;
 -- Disposable fixture only: simulate an independently recorded original work-order transition.
 reset role;
 update public.work_orders set status='in_progress' where id=work;
 set local role authenticated;
 perform public.ywi_602_property_portal('issue_triage',step||jsonb_build_object('status','in_progress','operation_id',public.fixture_id(84),'expected_revision',3));
 denied:=false;begin perform public.ywi_602_property_portal('issue_triage',step||jsonb_build_object('status','completed','operation_id',public.fixture_id(85),'expected_revision',4));exception when others then denied:=true;end;if not denied then raise exception 'premature completion';end if;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(code,'issue_report',fields||jsonb_build_object('issue_id',issue2,'operation_id',public.fixture_id(86),'work_order_id',null));if r->>'revision'<>'1' then raise exception 'no-job report';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'issue_link',step||jsonb_build_object('issue_id',issue2,'work_order_id',work,'operation_id',public.fixture_id(88)));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'customer linked work';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 denied:=false;begin perform public.ywi_602_property_portal('issue_link',step||jsonb_build_object('issue_id',issue2,'work_order_id',public.fixture_id(51),'operation_id',public.fixture_id(88)));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign work linkage';end if;
 r:=public.ywi_602_property_portal('issue_link',step||jsonb_build_object('issue_id',issue2,'work_order_id',work,'operation_id',public.fixture_id(88)));if r->>'revision'<>'2' then raise exception 'link existing work';end if;
 r:=public.ywi_602_property_portal('issue_link',step||jsonb_build_object('issue_id',issue2,'work_order_id',work,'operation_id',public.fixture_id(88)));if r->>'replayed'<>'true' then raise exception 'link replay';end if;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(code,'issue_report',fields||jsonb_build_object('issue_id',issue2,'operation_id',public.fixture_id(86),'work_order_id',null));if r->>'replayed'<>'true' then raise exception 'original report retry after linkage';end if;
 r:=public.ywi_602_customer_portal(code,'issue_withdraw',step||jsonb_build_object('issue_id',issue2,'operation_id',public.fixture_id(87),'expected_revision',2,'note','Issue resolved by reporter'));if r->>'revision'<>'3' then raise exception 'withdraw report';end if;
 r:=public.ywi_602_customer_portal(code,'overview',p);if jsonb_array_length(r->'service_issues')<>2 then raise exception 'own report timeline';end if;
end$test$;
reset role;
do $verify$begin
 if (select count(*) from public.ywi_606_service_issues)<>2 or (select count(*) from public.ywi_606_issue_events)<>7 or (select count(*) from public.change_orders)<>0 then raise exception 'unexpected issue effects';end if;
 if has_table_privilege('anon','public.ywi_606_service_issues','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.ywi_606_issue_events','SELECT,INSERT,UPDATE,DELETE') then raise exception 'private issue grants';end if;
end$verify$;
rollback;
select 'YW606 isolated report, original property authority, duplicate-safe timeline and completion denial checks passed' as result;
