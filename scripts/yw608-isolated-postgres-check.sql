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
-- Minimal original schema surfaces for the isolated predecessor QC function and canonical signoff.
alter table public.work_orders add column updated_at timestamptz not null default now();
create table public.estimates(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,updated_at timestamptz not null default now());
alter table public.estimates add column estimate_number text;
create table public.estimate_quote_packages(id uuid primary key,estimate_id uuid,package_status text,render_version integer,accepted_at timestamptz,updated_at timestamptz not null default now());
create table public.work_order_closeout_packages(id uuid primary key,work_order_id uuid unique,closeout_status text,customer_signoff_required boolean,customer_signoff_status text,approved_at timestamptz,review_request_status text,invoice_readiness_status text,customer_summary text,updated_at timestamptz not null default now(),signed_off_by_name text,signed_off_by_email text,signed_off_at timestamptz,customer_change_request_note text);
create table public.work_order_customer_closeout_signoffs(id uuid primary key default gen_random_uuid(),closeout_package_id uuid,quote_package_id uuid,signoff_status text,signer_name text,customer_note text);
create table public.work_order_review_requests(id uuid primary key default gen_random_uuid(),closeout_package_id uuid,request_status text,updated_at timestamptz default now());
create table public.quality_control_templates(id uuid primary key,supervisor_qc_required boolean);
create table public.work_order_quality_control_runs(id uuid primary key,work_order_id uuid,template_id uuid,customer_safe_summary text,run_status text,review_status text,updated_at timestamptz default now());
create table public.work_order_quality_control_items(qc_run_id uuid,is_required boolean,result_status text,evidence_requirement text);
create table public.work_order_quality_control_deficiencies(qc_run_id uuid,deficiency_status text);
create table public.work_order_quality_control_evidence_links(qc_run_id uuid,evidence_role text);
create table public.job_sessions(id uuid primary key,work_order_id uuid,session_status text,completion_state text,workability_status text,return_visit_required boolean,created_at timestamptz default now(),updated_at timestamptz default now());
\ir yw607-original-qc-fixture.generated.sql
create table public.job_invoice_candidates(id uuid primary key,work_order_id uuid,estimate_id uuid,client_id uuid,client_site_id uuid,candidate_status text,subtotal numeric,tax_total numeric,total_amount numeric);
create table public.job_invoice_postings(id uuid primary key,invoice_candidate_id uuid,posting_status text,posted_at timestamptz,ar_invoice_id uuid);
create table public.ar_invoices(id uuid primary key,work_order_id uuid,client_id uuid,invoice_number text,invoice_status text,subtotal numeric,tax_total numeric,total_amount numeric,amount_paid numeric,balance_due numeric);
\ir ../sql/yw607_canonical_customer_closeout.sql
alter table public.client_sites add column latitude numeric,add column longitude numeric;
create table public.route_territories(id uuid primary key,territory_name text,territory_status text,owner_profile_id uuid,updated_at timestamptz not null default now());
create table public.routes(id uuid primary key,name text,territory_id uuid,is_active boolean,daily_capacity_minutes integer,default_equipment_requirements text,updated_at timestamptz not null default now());
create table public.route_territory_sites(territory_id uuid,client_site_id uuid,is_active boolean);
create table public.route_stops(route_id uuid,client_site_id uuid,is_active boolean);
create table public.crews(id uuid primary key,crew_status text,seasonal_status text,active_from date,active_until date);
create table public.crew_members(crew_id uuid,profile_id uuid,membership_status text,active_from date,active_until date);
create table public.workforce_availability_windows(profile_id uuid,is_active boolean,availability_status text,day_of_week integer,start_time time,end_time time,effective_from date,effective_until date);
create table public.equipment_items(id bigint primary key,status text,is_locked_out boolean);
create table public.dispatch_schedule_items(id uuid primary key,work_order_id uuid,client_site_id uuid,route_id uuid,schedule_status text,scheduled_start timestamptz,scheduled_end timestamptz,route_order integer,crew_id uuid,workability_state text,assigned_crew_profile_ids jsonb,assigned_equipment_item_ids jsonb,assigned_truck_equipment_item_id bigint,assigned_trailer_equipment_item_id bigint,travel_allowance_minutes integer,updated_at timestamptz not null default now());
-- Isolated conflict source fixture. Original live conflict view is independently verified in production schema; this fixture is not live resource evidence.
create table public.v_crew_dispatch_schedule(id uuid primary key,conflict_count integer);
\ir yw608-original-distance-fixture.generated.sql
\ir ../sql/yw608_scoped_dispatch_review.sql
begin;
create function public.fixture_id(n integer) returns uuid language sql immutable as $$select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid$$;
grant execute on function public.fixture_id(integer) to authenticated;
insert into public.profiles(id,is_active) select public.fixture_id(i),true from generate_series(1,7) i;
insert into public.ywi_companies(id,name,owner_user_id) values(public.fixture_id(10),'Fixture A',public.fixture_id(1)),(public.fixture_id(11),'Fixture B',public.fixture_id(5));
insert into public.ywi_company_service_modules values(public.fixture_id(10),'landscaping',true),(public.fixture_id(11),'snow',false);
insert into public.client_sites(id,client_id,site_name,is_active) values(public.fixture_id(20),public.fixture_id(30),'Fixture A property',true),(public.fixture_id(21),public.fixture_id(31),'Fixture B property',true);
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
insert into public.client_sites(id,client_id,site_name,is_active) values(public.fixture_id(22),public.fixture_id(30),'Fixture A second property',true);
insert into public.ywi_company_site_links_422 values(public.fixture_id(10),public.fixture_id(30),public.fixture_id(22));
insert into public.client_site_zones values(public.fixture_id(42),public.fixture_id(22),'Second bed','garden',1,true);
insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status) values(public.fixture_id(52),public.fixture_id(10),public.fixture_id(30),public.fixture_id(22),'FIX-A2','scheduled');





update public.client_sites set latitude=42.86,longitude=-80.73 where id=public.fixture_id(20);
update public.client_sites set latitude=42.88,longitude=-80.70 where id=public.fixture_id(22);
insert into public.route_territories(id,territory_name,territory_status,owner_profile_id) values(public.fixture_id(150),'Fixture territory','active',public.fixture_id(1));
insert into public.routes(id,name,territory_id,is_active,daily_capacity_minutes) values(public.fixture_id(151),'Fixture route',public.fixture_id(150),true,240);
insert into public.route_territory_sites values(public.fixture_id(150),public.fixture_id(20),true),(public.fixture_id(150),public.fixture_id(22),true);
insert into public.route_stops values(public.fixture_id(151),public.fixture_id(20),true),(public.fixture_id(151),public.fixture_id(22),true);
insert into public.crews values(public.fixture_id(152),'active','year_round',null,null);
insert into public.crew_members values(public.fixture_id(152),public.fixture_id(2),'active',null,null);
insert into public.workforce_availability_windows select public.fixture_id(2),true,'available',extract(dow from current_date+1)::integer,'07:00','17:00',null,null;
insert into public.equipment_items values(1,'available',false);
insert into public.dispatch_schedule_items(id,work_order_id,client_site_id,route_id,schedule_status,scheduled_start,scheduled_end,route_order,crew_id,workability_state,assigned_crew_profile_ids,assigned_equipment_item_ids,travel_allowance_minutes) values
(public.fixture_id(153),public.fixture_id(50),public.fixture_id(20),public.fixture_id(151),'scheduled',(current_date+1)::timestamp+interval '8 hours',(current_date+1)::timestamp+interval '9 hours',2,public.fixture_id(152),'workable',jsonb_build_array(public.fixture_id(2)),'[1]',10),
(public.fixture_id(154),public.fixture_id(52),public.fixture_id(22),public.fixture_id(151),'scheduled',(current_date+1)::timestamp+interval '10 hours',(current_date+1)::timestamp+interval '11 hours',1,public.fixture_id(152),'workable',jsonb_build_array(public.fixture_id(2)),'[1]',10);
insert into public.v_crew_dispatch_schedule values(public.fixture_id(153),0),(public.fixture_id(154),0);
set local role authenticated;
do $test$declare
 p jsonb:=jsonb_build_object('company_id',public.fixture_id(10),'site_id',public.fixture_id(20),'route_id',public.fixture_id(151),'service_date',current_date+1,'timezone','UTC');r jsonb;h text;save jsonb;decision jsonb;denied boolean;cust uuid;code text;
begin
 perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('dispatch_route_preview',p);
 if r->'snapshot'->>'order_eligible'<>'true' or r->'snapshot'->>'stop_count'<>'2' or r->'snapshot'->>'road_eta_available'<>'false' or r->'snapshot'->>'scheduled_minutes_with_existing_allowance'<>'140' or (r->'snapshot'->>'straight_line_km')::numeric<=0 then raise exception 'initial route preview: %',r;end if;
 h:=r->>'snapshot_sha256';save:=p||jsonb_build_object('review_id',public.fixture_id(155),'snapshot_sha256',h,'confirmed',true);
 r:=public.ywi_602_property_portal('dispatch_route_save',save);if r->>'replayed'<>'false' then raise exception 'save review';end if;
 r:=public.ywi_602_property_portal('dispatch_route_save',save);if r->>'replayed'<>'true' then raise exception 'review replay';end if;
 r:=public.ywi_602_property_portal('dispatch_route_preview',p||jsonb_build_object('resume_review_id',public.fixture_id(155)));if r->>'resumed_review_id'<>public.fixture_id(155)::text or r->>'snapshot_sha256'<>h then raise exception 'saved review resume mismatch';end if;
 r:=public.ywi_602_property_portal('overview',p);if jsonb_array_length(r->'crew_assignments')<>1 or r->'crew_assignments'->0->>'work_order_id'<>public.fixture_id(50)::text or r->'crew_assignments'->0->>'assignment_state'<>'active_original_crew_record' then raise exception 'owner scoped crew assignment readback';end if;
 decision:=save||jsonb_build_object('operation_id',public.fixture_id(156),'decision','approve_order','note','Preserve existing appointment times');
 reset role;update public.equipment_items set is_locked_out=true where id=1;set local role authenticated;
 r:=public.ywi_602_property_portal('dispatch_route_preview',p);if r->'snapshot'->>'order_eligible'<>'false' then raise exception 'locked equipment eligible';end if;
 denied:=false;begin perform public.ywi_602_property_portal('dispatch_route_preview',p||jsonb_build_object('resume_review_id',public.fixture_id(155)));exception when others then denied:=true;end;if not denied then raise exception 'stale review resume';end if;
 denied:=false;begin perform public.ywi_602_property_portal('dispatch_route_decide',decision);exception when others then denied:=true;end;if not denied then raise exception 'stale resource approval';end if;
 reset role;update public.equipment_items set is_locked_out=false where id=1;update public.v_crew_dispatch_schedule set conflict_count=1 where id=public.fixture_id(154);set local role authenticated;
 r:=public.ywi_602_property_portal('dispatch_route_preview',p);if r->'snapshot'->>'order_eligible'<>'false' then raise exception 'resource conflict eligible';end if;
 reset role;update public.v_crew_dispatch_schedule set conflict_count=0 where id=public.fixture_id(154);insert into public.route_territory_sites values(public.fixture_id(150),public.fixture_id(21),true);set local role authenticated;
 denied:=false;begin perform public.ywi_602_property_portal('dispatch_route_preview',p);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign territory route exposed';end if;
 reset role;delete from public.route_territory_sites where client_site_id=public.fixture_id(21);set local role authenticated;
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Fixture resident','confirmed',true));cust:=(r->>'customer_id')::uuid;code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',cust,'access_role','resident','confirmed',true,'expires_at',now()+interval '2 days'));
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'dispatch_route_preview',p);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'customer dispatch access';end if;
 r:=public.ywi_602_customer_portal(code,'overview',p);if jsonb_array_length(r->'dispatch_routes')<>0 or jsonb_array_length(r->'crew_assignments')<>0 then raise exception 'customer dispatch roster leak';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('dispatch_route_decide',decision);if r->>'canonical_order_applied'<>'true' or r->>'dispatch_authorized'<>'false' then raise exception 'canonical order decision';end if;
 r:=public.ywi_602_property_portal('dispatch_route_decide',decision);if r->>'replayed'<>'true' then raise exception 'decision replay';end if;
 denied:=false;begin perform public.ywi_602_property_portal('dispatch_route_decide',decision||jsonb_build_object('decision','reject'));exception when others then denied:=true;end;if not denied then raise exception 'decision changed';end if;
end$test$;
reset role;
do $verify$begin
 if (select count(*) from public.ywi_608_dispatch_reviews where canonical_order_applied)<>1 then raise exception 'review count';end if;
 if not exists(select 1 from public.dispatch_schedule_items where id=public.fixture_id(153) and route_order=1 and scheduled_start=(current_date+1)::timestamp+interval '8 hours' and schedule_status='scheduled' and assigned_equipment_item_ids='[1]'::jsonb) then raise exception 'original schedule mutated beyond numbering';end if;
 if not exists(select 1 from public.dispatch_schedule_items where id=public.fixture_id(154) and route_order=2 and scheduled_start=(current_date+1)::timestamp+interval '10 hours' and schedule_status='scheduled') then raise exception 'second stop ordering';end if;
 if has_table_privilege('anon','public.ywi_608_dispatch_reviews','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.ywi_608_dispatch_reviews','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role','public.ywi_608_dispatch_reviews','INSERT,UPDATE,DELETE') then raise exception 'private route review grants';end if;
end$verify$;
rollback;
select 'YW608 original dispatch scope, resource HOLD, deterministic order and exact-version replay passed' as result;
