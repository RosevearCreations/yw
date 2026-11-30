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
 p jsonb:=jsonb_build_object('company_id',c,'site_id',site);r jsonb;cust uuid;code text;resident uuid;resident_code text;req uuid;lines jsonb;quote jsonb;denied boolean;handoff uuid;
begin
 perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Payer fixture','confirmed',true));cust:=(r->>'customer_id')::uuid;code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',cust,'access_role','payer','confirmed',true,'expires_at',now()+interval '2 days'));
 perform public.ywi_602_property_portal('approval_limit',p||jsonb_build_object('user_id',cust,'per_quote_cents',20000,'total_cents',30000,'expires_at',now()+interval '1 day','confirmed',true));
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Resident fixture','confirmed',true));resident:=(r->>'customer_id')::uuid;resident_code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',resident,'access_role','resident','confirmed',true,'expires_at',now()+interval '2 days'));
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(code,'request',p||jsonb_build_object('zone_id',zone,'work_order_id',work,'description','Mulch and bed maintenance','nonce',public.fixture_id(60)));req:=(r->>'request_id')::uuid;
 lines:='[{"category":"labour","description":"Bed preparation","unit":"hour","quantity_milli":1500,"rate_cents":4000,"tax_bps":1300,"optional":false,"selected":true},{"category":"material","description":"Mulch supply","unit":"yard","quantity_milli":2000,"rate_cents":3000,"tax_bps":1300,"optional":false,"selected":true},{"category":"extra","description":"Optional edging","unit":"visit","quantity_milli":1000,"rate_cents":5000,"tax_bps":1300,"optional":true,"selected":false}]'::jsonb;
 quote:=p||jsonb_build_object('request_id',req,'expected_version',0,'scope','Prepare and mulch bed','terms','Valid for one visit; no automatic collection','deposit_bps',2500,'lines',lines,'expires_at',now()+interval '1 day','confirmed',true);
 denied:=false;begin perform public.ywi_602_customer_portal(code,'quote_itemized',quote);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'customer issued quote';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 denied:=false;begin perform public.ywi_602_property_portal('quote_itemized',quote||jsonb_build_object('lines',jsonb_set(lines,'{0,selected}','false')));exception when others then denied:=true;end;if not denied then raise exception 'required line removed';end if;
 r:=public.ywi_602_property_portal('quote_itemized',quote);
 if r->>'version'<>'1' or r->'pricing'->>'subtotal_cents'<>'12000' or r->'pricing'->>'tax_cents'<>'1560' or r->'pricing'->>'total_cents'<>'13560' or r->'pricing'->>'deposit_cents'<>'3390' then raise exception 'quote calculation mismatch: %',r;end if;
 r:=public.ywi_602_property_portal('quote_itemized',quote);if r->>'replayed'<>'true' then raise exception 'quote replay not recognized';end if;
 denied:=false;begin perform public.ywi_602_property_portal('quote_itemized',quote||jsonb_build_object('terms','Changed stale terms'));exception when others then denied:=true;end;if not denied then raise exception 'stale quote accepted';end if;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(resident_code,'overview',p);if r->'changes'->0->>'itemized_pricing' is not null then raise exception 'resident price leak';end if;
 r:=public.ywi_602_customer_portal(code,'overview',p);if r->'changes'->0->'itemized_pricing'->>'total_cents'<>'13560' then raise exception 'payer exact quote missing';end if;
 r:=public.ywi_602_customer_portal(code,'decide',p||jsonb_build_object('request_id',req,'version',1,'decision','accept','confirmed',true));if r->>'decision'<>'accept' then raise exception 'payer acceptance failed';end if;
 r:=public.ywi_602_customer_portal(code,'decide',p||jsonb_build_object('request_id',req,'version',1,'decision','accept','confirmed',true));if r->>'replayed'<>'true' then raise exception 'duplicate decision';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 denied:=false;begin perform public.ywi_602_property_portal('quote_itemized',quote||jsonb_build_object('expected_version',1));exception when others then denied:=true;end;if not denied then raise exception 'accepted quote changed';end if;
 r:=public.ywi_602_property_portal('handoff',p||jsonb_build_object('request_id',req,'version',1,'confirmed',true));handoff:=(r->>'change_order_id')::uuid;if handoff is null or r->>'billing_performed'<>'false' then raise exception 'original review handoff failed';end if;
 r:=public.ywi_602_property_portal('handoff',p||jsonb_build_object('request_id',req,'version',1,'confirmed',true));if r->>'change_order_id'<>handoff::text or r->>'replayed'<>'true' then raise exception 'duplicate handoff';end if;
end$test$;
reset role;
do $verify$begin
 if (select count(*) from public.ywi_605_quote_pricing)<>1 or (select count(*) from public.ywi_602_change_decisions)<>1 or (select count(*) from public.change_orders)<>1 then raise exception 'unexpected write count';end if;
 if exists(select 1 from public.change_orders where estimated_charge_delta<>0 or scope_application_status<>'not_applied') then raise exception 'premature operational or financial mutation';end if;
 if has_table_privilege('anon','public.ywi_605_quote_pricing','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.ywi_605_quote_pricing','SELECT,INSERT,UPDATE,DELETE') or has_function_privilege('anon','yw602_private.calculate_quote_605(jsonb,text)','EXECUTE') then raise exception 'private pricing access';end if;
end$verify$;
rollback;
select 'YW605 isolated quote calculations, payer authority, immutable version and canonical review handoff passed' as result;
