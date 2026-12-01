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




-- Two authorized original work orders, one accepted estimate per job; no production or real customers.
insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status) values(public.fixture_id(53),public.fixture_id(10),public.fixture_id(30),public.fixture_id(20),'FIX-A3','completed');
update public.work_orders set status='completed',estimate_id=public.fixture_id(90) where id=public.fixture_id(50);
update public.work_orders set estimate_id=public.fixture_id(91) where id=public.fixture_id(53);
insert into public.estimates(id,company_id,client_id,client_site_id) values(public.fixture_id(90),public.fixture_id(10),public.fixture_id(30),public.fixture_id(20)),(public.fixture_id(91),public.fixture_id(10),public.fixture_id(30),public.fixture_id(20));
insert into public.estimate_quote_packages(id,estimate_id,package_status,render_version,accepted_at) values(public.fixture_id(92),public.fixture_id(90),'accepted',1,now()),(public.fixture_id(93),public.fixture_id(91),'accepted',1,now());
insert into public.work_order_closeout_packages(id,work_order_id,closeout_status,customer_signoff_required,customer_signoff_status,approved_at,review_request_status,invoice_readiness_status,customer_summary) values
(public.fixture_id(94),public.fixture_id(50),'approved',true,'requested',now(),'waiting_signoff','waiting_customer_signoff','North bed completed per approved scope'),
(public.fixture_id(95),public.fixture_id(53),'approved',true,'requested',now(),'waiting_signoff','waiting_customer_signoff','Second completed bed per approved scope');
insert into public.quality_control_templates values(public.fixture_id(96),true);
insert into public.work_order_quality_control_runs(id,work_order_id,template_id,customer_safe_summary,run_status,review_status) values(public.fixture_id(97),public.fixture_id(50),public.fixture_id(96),'North bed QC','approved','approved'),(public.fixture_id(98),public.fixture_id(53),public.fixture_id(96),'Second bed QC','approved','approved');
insert into public.work_order_quality_control_items values(public.fixture_id(97),true,'pass','none'),(public.fixture_id(98),true,'pass','none');
insert into public.job_sessions(id,work_order_id,session_status,completion_state,workability_status,return_visit_required) values(public.fixture_id(100),public.fixture_id(50),'completed','complete','workable',false),(public.fixture_id(101),public.fixture_id(53),'completed','complete','workable',false);
insert into public.ywi_606_service_issues(id,company_id,site_id,zone_id,work_order_id,reported_by,customer_actor,kind,priority,description,status,revision) values(public.fixture_id(70),public.fixture_id(10),public.fixture_id(20),public.fixture_id(40),public.fixture_id(50),public.fixture_id(1),false,'maintenance','routine','Completed north bed','completed',5),(public.fixture_id(71),public.fixture_id(10),public.fixture_id(20),public.fixture_id(40),public.fixture_id(53),public.fixture_id(1),false,'maintenance','routine','Completed second bed','completed',5);
insert into public.work_order_review_requests(closeout_package_id,request_status) values(public.fixture_id(94),'waiting_signoff'),(public.fixture_id(95),'waiting_signoff');
set local role authenticated;
do $test$declare
 c uuid:=public.fixture_id(10);site uuid:=public.fixture_id(20);zone uuid:=public.fixture_id(40);p jsonb:=jsonb_build_object('company_id',c,'site_id',site);
 r jsonb;cust uuid;code text;other uuid;other_code text;offer jsonb;offer2 jsonb;answer jsonb;answer2 jsonb;h text;h2 text;denied boolean;
begin
 perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Assigned fixture manager','confirmed',true));cust:=(r->>'customer_id')::uuid;code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',cust,'access_role','manager','confirmed',true,'expires_at',now()+interval '3 days'));
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Other manager','confirmed',true));other:=(r->>'customer_id')::uuid;other_code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',other,'access_role','manager','confirmed',true,'expires_at',now()+interval '3 days'));
 offer:=p||jsonb_build_object('offer_id',public.fixture_id(110),'work_order_id',public.fixture_id(50),'zone_id',zone,'closeout_package_id',public.fixture_id(94),'quote_package_id',public.fixture_id(92),'customer_id',cust,'expires_at',now()+interval '1 day','confirmed',true);
 offer2:=offer||jsonb_build_object('offer_id',public.fixture_id(111),'work_order_id',public.fixture_id(53),'closeout_package_id',public.fixture_id(95),'quote_package_id',public.fixture_id(93));
 denied:=false;begin perform public.ywi_602_property_portal('closeout_offer',offer||jsonb_build_object('zone_id',public.fixture_id(41)));exception when others then denied:=true;end;if not denied then raise exception 'foreign zone accepted';end if;
 denied:=false;begin perform public.ywi_602_property_portal('closeout_offer',offer||jsonb_build_object('quote_package_id',public.fixture_id(93)));exception when others then denied:=true;end;if not denied then raise exception 'unrelated estimate accepted';end if;
 reset role;update public.job_sessions set return_visit_required=true where id=public.fixture_id(100);set local role authenticated;
 denied:=false;begin perform public.ywi_602_property_portal('closeout_offer',offer);exception when others then denied:=true;end;if not denied then raise exception 'unfinished work offered';end if;
 reset role;update public.job_sessions set return_visit_required=false where id=public.fixture_id(100);set local role authenticated;
 r:=public.ywi_602_property_portal('closeout_offer',offer);h:=r->>'snapshot_sha256';if h is null then raise exception 'offer missing hash';end if;
 r:=public.ywi_602_property_portal('closeout_offer',offer);if r->>'replayed'<>'true' then raise exception 'offer replay';end if;
 r:=public.ywi_602_property_portal('closeout_offer',offer2);h2:=r->>'snapshot_sha256';
 answer:=p||jsonb_build_object('offer_id',public.fixture_id(110),'operation_id',public.fixture_id(120),'snapshot_sha256',h,'decision','accept','signer_name','Fixture Manager','note','Reviewed completed scope','confirmed',true);
 answer2:=answer||jsonb_build_object('offer_id',public.fixture_id(111),'operation_id',public.fixture_id(121),'snapshot_sha256',h2,'decision','dispute','note','Second bed needs rework');
 denied:=false;begin perform public.ywi_602_property_portal('closeout_respond',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'staff signed for customer';end if;
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(other_code,'overview',p);if jsonb_array_length(r->'closeout_reviews'->'offers')<>0 then raise exception 'other customer offer leak';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(other_code,'closeout_respond',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'other manager signoff';end if;
 r:=public.ywi_602_customer_portal(code,'overview',p);if jsonb_array_length(r->'closeout_reviews'->'offers')<>2 then raise exception 'assigned offers absent';end if;
 -- Current credential and property grant must remain valid even for an exact response.
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer||jsonb_build_object('company_id',public.fixture_id(11),'site_id',public.fixture_id(21)));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'cross-company response accepted';end if;
 reset role;update public.ywi_602_customer_identities set revoked_at=now() where id=cust;set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'revoked credential accepted';end if;
 reset role;update public.ywi_602_customer_identities set revoked_at=null where id=cust;
 update public.ywi_602_property_access set approved_at=now()-interval '2 days', expires_at=now()-interval '1 second' where user_id=cust and site_id=public.fixture_id(20);set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'expired property grant accepted';end if;
 reset role;update public.ywi_602_property_access set approved_at=now(), expires_at=now()+interval '3 days' where user_id=cust and site_id=public.fixture_id(20);
 update public.ywi_607_closeout_offers set expires_at=now()-interval '1 second' where id=public.fixture_id(110);set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'expired offer accepted';end if;
 reset role;update public.ywi_607_closeout_offers set expires_at=(offer->>'expires_at')::timestamptz where id=public.fixture_id(110);set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_revoke',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'customer revoked owner offer';end if;

 reset role;update public.work_order_closeout_packages set customer_summary='Changed summary' where id=public.fixture_id(94);set local role anon;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer);exception when others then denied:=true;end;if not denied then raise exception 'stale snapshot accepted';end if;
 reset role;update public.work_order_closeout_packages set customer_summary='North bed completed per approved scope' where id=public.fixture_id(94);set local role anon;
 r:=public.ywi_602_customer_portal(code,'closeout_respond',answer);if r->>'decision'<>'accept' or r->>'message_sent'<>'false' or r->>'billing_performed'<>'false' then raise exception 'signoff result mismatch';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_respond',answer);if r->>'replayed'<>'true' then raise exception 'duplicate signoff';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_respond',answer||jsonb_build_object('decision','dispute'));exception when others then denied:=true;end;if not denied then raise exception 'signed offer changed';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_respond',answer2);if r->>'decision'<>'dispute' then raise exception 'dispute response missing';end if;
 answer:=p||jsonb_build_object('offer_id',public.fixture_id(110),'operation_id',public.fixture_id(122),'snapshot_sha256',h,'rating',4,'note','Private fixture feedback','confirmed',true);
 denied:=false;begin perform public.ywi_602_customer_portal(other_code,'closeout_feedback',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign customer feedback';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_feedback',answer);if r->>'state'<>'closeout_feedback_recorded' or r->>'replayed'<>'false' or r->>'message_sent'<>'false' or r->>'billing_performed'<>'false' then raise exception 'private feedback not recorded';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_feedback',answer);if r->>'replayed'<>'true' then raise exception 'feedback replay';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_feedback',answer||jsonb_build_object('rating',1));exception when others then denied:=true;end;if not denied then raise exception 'feedback rewrite';end if;
 r:=public.ywi_602_customer_portal(code,'overview',p);if not exists(select 1 from jsonb_array_elements(r->'closeout_reviews'->'offers') x where x->>'id'=public.fixture_id(110)::text and x->>'feedback_rating'='4') then raise exception 'feedback readback missing';end if;
 answer:=p||jsonb_build_object('offer_id',public.fixture_id(110),'draft_id',public.fixture_id(123),'snapshot_sha256',h,'confirmed',true);
 denied:=false;begin perform public.ywi_602_customer_portal(other_code,'closeout_repeat_draft',answer);exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'foreign customer repeat draft';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_repeat_draft',answer||jsonb_build_object('offer_id',public.fixture_id(111),'snapshot_sha256',h2));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'disputed closeout repeat draft';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_repeat_draft',answer);if r->>'state'<>'repeat_draft_saved' or r->>'replayed'<>'false' then raise exception 'repeat draft not recorded';end if;
 r:=public.ywi_602_customer_portal(code,'closeout_repeat_draft',answer);if r->>'replayed'<>'true' then raise exception 'repeat draft replay';end if;
 denied:=false;begin perform public.ywi_602_customer_portal(code,'closeout_repeat_draft',answer||jsonb_build_object('draft_id',public.fixture_id(124)));exception when others then denied:=true;end;if not denied then raise exception 'duplicate repeat draft';end if;
 -- Fixture original approved/applied extra plus a separate pending handoff: only the exact applied extra is shown.
 reset role;
 update public.estimates set estimate_number='FIX-EST-1' where id=public.fixture_id(90);
 insert into public.ywi_602_property_changes(id,company_id,site_id,zone_id,work_order_id,requested_by,requested_by_customer,request_nonce,description) values
 (public.fixture_id(130),public.fixture_id(10),public.fixture_id(20),public.fixture_id(40),public.fixture_id(50),cust,true,public.fixture_id(131),'Fixture extra mulch scope');
 insert into public.ywi_602_change_quotes(request_id,version,scope,quantity,unit,total_cents,issued_by,expires_at) values(public.fixture_id(130),1,'Fixture approved mulch',1,'visit',5000,public.fixture_id(1),now()+interval '1 day');
 insert into public.ywi_602_change_decisions(request_id,version,decision,decided_by) values(public.fixture_id(130),1,'accept',cust);
 insert into public.change_orders(id,work_order_id,estimate_id,change_order_number,status,scope_summary,review_status,customer_authorization_status,scope_application_status) values(public.fixture_id(132),public.fixture_id(50),public.fixture_id(90),'FIX-EXTRA-1','approved','Fixture approved mulch','approved_for_pricing','authorized','applied');
 insert into public.ywi_602_change_handoffs(request_id,version,change_order_id,handed_by) values(public.fixture_id(130),1,public.fixture_id(132),public.fixture_id(1));
 set local role anon;
 r:=public.ywi_602_customer_portal(code,'overview',p);if jsonb_array_length(r->'original_scope_refs')<>0 then raise exception 'manager financial scope leak';end if;
 -- A separate, authorized payer can see the original issued reference only after actual Finance lineage exists.
 reset role;
 update public.work_order_closeout_packages set invoice_readiness_status='ready' where id=public.fixture_id(94);
 insert into public.job_invoice_candidates values(public.fixture_id(125),public.fixture_id(50),public.fixture_id(90),public.fixture_id(30),public.fixture_id(20),'posted',100,13,113);
 insert into public.ar_invoices values(public.fixture_id(126),public.fixture_id(50),public.fixture_id(30),'FIX-AR-1','issued',100,13,113,0,113);
 insert into public.job_invoice_postings values(public.fixture_id(127),public.fixture_id(125),'posted',now(),public.fixture_id(126));
 set local role anon;
 r:=public.ywi_602_customer_portal(code,'overview',p);if jsonb_array_length(r->'invoice_refs')<>0 then raise exception 'manager without payer role invoice leak';end if;
 set local role authenticated;perform set_config('request.jwt.claim.sub',public.fixture_id(1)::text,true);
 r:=public.ywi_602_property_portal('overview',p);if jsonb_array_length(r->'invoice_refs')<>1 or r->'invoice_refs'->0->>'invoice_number'<>'FIX-AR-1' then raise exception 'owner exact invoice reference missing';end if;
 r:=public.ywi_602_property_portal('customer_create',p||jsonb_build_object('label','Fixture payer','confirmed',true));other:=(r->>'customer_id')::uuid;other_code:=r->>'access_code';
 perform public.ywi_602_property_portal('grant',p||jsonb_build_object('user_id',other,'access_role','payer','confirmed',true,'expires_at',now()+interval '3 days'));
 perform set_config('request.jwt.claim.sub','',true);set local role anon;
 r:=public.ywi_602_customer_portal(other_code,'overview',p);if jsonb_array_length(r->'invoice_refs')<>1 or r->'invoice_refs'->0->>'invoice_id'<>public.fixture_id(126)::text then raise exception 'payer exact invoice reference missing';end if;
 if not exists(select 1 from jsonb_array_elements(r->'original_scope_refs') x where x->>'estimate_id'=public.fixture_id(90)::text and x->>'estimate_number'='FIX-EST-1' and jsonb_array_length(x->'applied_extras')=1 and x->'applied_extras'->0->>'change_order_number'='FIX-EXTRA-1') then raise exception 'canonical original estimate or extra reference missing';end if;
 reset role;update public.change_orders set scope_application_status='not_applied' where id=public.fixture_id(132);set local role anon;
 r:=public.ywi_602_customer_portal(other_code,'overview',p);if exists(select 1 from jsonb_array_elements(r->'original_scope_refs') x where jsonb_array_length(x->'applied_extras')<>0) then raise exception 'unapplied extra represented as applied';end if;
 reset role;update public.change_orders set scope_application_status='applied' where id=public.fixture_id(132);set local role anon;
 reset role;update public.ar_invoices set balance_due=112 where id=public.fixture_id(126);set local role anon;
 r:=public.ywi_602_customer_portal(other_code,'overview',p);if jsonb_array_length(r->'invoice_refs')<>0 then raise exception 'unreconciled invoice reference exposed';end if;
 reset role;update public.ar_invoices set balance_due=113 where id=public.fixture_id(126);
 update public.work_order_closeout_packages set invoice_readiness_status='waiting_customer_signoff' where id=public.fixture_id(94);
end$test$;
reset role;
do $verify$begin
 if (select count(*) from public.work_order_customer_closeout_signoffs)<>2 or (select count(*) from public.ywi_607_closeout_offers where signoff_id is not null)<>2 then raise exception 'canonical signoff duplication';end if;
 if not exists(select 1 from public.work_order_closeout_packages where id=public.fixture_id(94) and customer_signoff_status='signed' and closeout_status='approved' and invoice_readiness_status='waiting_customer_signoff' and review_request_status='waiting_signoff') then raise exception 'unexpected signed closeout effects';end if;
 if not exists(select 1 from public.work_order_closeout_packages where id=public.fixture_id(95) and customer_signoff_status='declined' and closeout_status='rework_required' and invoice_readiness_status='blocked') then raise exception 'dispute not routed';end if;
 if (select count(*) from public.ywi_604_service_drafts where id=public.fixture_id(123) and work_order_id is null and request_id is null and submitted_at is null and revision=1 and zone_id=public.fixture_id(40))<>1 or (select count(*) from public.ywi_607_closeout_offers where repeat_draft_id is not null)<>1 then raise exception 'repeat draft linkage or unintended commitment';end if;
 if (select count(*) from public.ywi_607_closeout_offers where feedback_at is not null and feedback_rating=4)<>1 then raise exception 'private feedback duplication';end if;
 if exists(select 1 from public.work_order_review_requests where request_status='queued') then raise exception 'review notification queued';end if;
 if has_table_privilege('anon','public.ywi_607_closeout_offers','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.ywi_607_closeout_offers','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('service_role','public.ywi_607_closeout_offers','INSERT,UPDATE,DELETE') then raise exception 'private offer grants';end if;
end$verify$;
rollback;
select 'YW607 exact canonical closeout identity, snapshot, signed/disputed responses and no automatic invoice or messages passed' as result;
