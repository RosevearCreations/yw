\set ON_ERROR_STOP on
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
create function public.ywi_recurring_date_in_season(date,integer,integer,integer,integer) returns boolean language sql stable as $$select true$$;
create table public.estimates(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid);
create table public.recurring_service_agreements(id uuid primary key,estimate_id uuid,client_id uuid,client_site_id uuid,agreement_code text,service_name text,agreement_status text,billing_method text,start_date date,end_date date,open_end_date boolean,season_start_month int,season_start_day int,season_end_month int,season_end_day int,recurrence_frequency text,recurrence_anchor_date date,recurrence_interval int,preferred_weekday int,custom_interval_days int,customer_hold_reason text,customer_hold_until date,visit_charge_total numeric,auto_create_session_candidates boolean,auto_stage_invoice_candidates boolean);
create table public.recurring_service_visit_events(id uuid primary key,agreement_id uuid,original_service_date date,effective_service_date date,event_type text,workability_state text,created_at timestamptz);
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid);
create table public.dispatch_schedule_items(id uuid primary key,work_order_id uuid,client_site_id uuid);
create table public.ar_invoices(id uuid primary key,recurring_service_agreement_id uuid,client_id uuid,work_order_id uuid,dispatch_id uuid,invoice_number text,invoice_status text,invoice_date date,total_amount numeric,balance_due numeric);
create table public.service_contract_documents(id uuid primary key,agreement_id uuid,client_id uuid,client_site_id uuid,estimate_id uuid,document_number text,document_status text,effective_date date,expiry_date date,signed_at timestamptz);
create table public.customer_deposit_requests(id uuid primary key,estimate_id uuid,client_id uuid,requested_amount numeric,currency_code text,deposit_status text,paid_amount numeric);
insert into public.profiles values('10000000-0000-4000-8000-000000000001',true),('10000000-0000-4000-8000-000000000002',true);
insert into auth.sessions values('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','aal2',now()+interval '1 day');
insert into public.ywi_companies values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',true);
insert into public.ywi_company_client_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.estimates values('51000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('51000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.recurring_service_agreements(id,estimate_id,client_id,client_site_id,agreement_code,service_name,agreement_status,billing_method,start_date,end_date,open_end_date,recurrence_frequency,recurrence_anchor_date,recurrence_interval,visit_charge_total,auto_create_session_candidates,auto_stage_invoice_candidates) values
('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','RL-FIXTURE','Landscaping','active','per_visit','2026-12-01','2027-01-31',false,'weekly','2026-12-01',1,620,false,false),
('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','FOREIGN','Other','active','seasonal','2026-12-01','2027-01-31',false,'weekly','2026-12-01',1,999,false,false);
insert into public.recurring_service_visit_events values(gen_random_uuid(),'52000000-0000-4000-8000-000000000001','2026-12-08',null,'cancel_visit','blocked',now()),(gen_random_uuid(),'52000000-0000-4000-8000-000000000001','2026-12-15','2026-12-17','makeup','workable',now());
insert into public.ar_invoices values(gen_random_uuid(),'52000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',null,null,'INV-1','draft','2026-12-01',620,620),(gen_random_uuid(),'52000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',null,null,'FOREIGN','draft','2026-12-01',999,999);
\ir ../sql/yw616_contract_progress_preview.sql
begin;
do $$declare c uuid:='20000000-0000-4000-8000-000000000001'; g uuid:='52000000-0000-4000-8000-000000000001'; r jsonb; plan jsonb:='{"target_cents":100000,"milestones":[{"date":"2026-12-01","label":"Start","amount_cents":30000},{"date":"2027-01-15","label":"Completion","amount_cents":70000}]}'::jsonb;
begin
 if has_function_privilege('anon','public.ywi_616_owner_contract_preview(uuid,uuid,uuid,date,date,jsonb)','EXECUTE') then raise exception 'anon grant';end if;
 begin perform public.ywi_616_owner_contract_preview(c);raise exception 'anonymous allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 begin perform public.ywi_616_owner_contract_preview(c);raise exception 'AAL1 allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 r:=public.ywi_616_owner_contract_preview(c);
 if jsonb_array_length(r->'agreements')<>1 then raise exception 'bad roster';end if;
 r:=public.ywi_616_owner_contract_preview(c,g,null,'2026-12-01','2026-12-22',plan);
 if jsonb_array_length(r->'visits')<>4 or r->'visits'->1->>'visit_state'<>'cancelled' or r->'visits'->2->>'effective_date'<>'2026-12-17' or jsonb_array_length(r->'invoices')<>1 or (r->'progress_preview'->>'allocated_cents')::bigint<>100000 or r->>'posting_authorized'<>'false' or r::text like '%FOREIGN%' then raise exception 'incorrect preview: %',r;end if;
 begin perform public.ywi_616_owner_contract_preview(c,g,null,'2026-12-01','2026-12-22',jsonb_set(plan,'{target_cents}','100001'));raise exception 'unbalanced allocation accepted';exception when raise_exception then if sqlerrm not like 'Milestones must balance exactly%' then raise;end if;end;
 begin perform public.ywi_616_owner_contract_preview(c,'52000000-0000-4000-8000-000000000002');raise exception 'foreign agreement allowed';exception when insufficient_privilege then null;end;
 update public.recurring_service_agreements set agreement_status='cancelled' where id=g;
 r:=public.ywi_616_owner_contract_preview(c,g,null,'2026-12-01','2026-12-22');
 if jsonb_array_length(r->'visits')<>0 or r->>'renewal_authorized'<>'false' then raise exception 'cancelled agreement generated visits';end if;
end$$;
rollback;
