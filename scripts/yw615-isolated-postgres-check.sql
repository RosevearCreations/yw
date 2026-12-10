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
create table public.estimates(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,service_module_key text,approval_status text);
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,work_order_number text,status text,legacy_job_id bigint,service_module_key text,estimate_id uuid,approval_status text);
create table public.estimate_lines(id uuid primary key,estimate_id uuid,line_order integer,line_type text,description text,quantity numeric,unit_price numeric,discount_amount numeric,line_total numeric,client_visible boolean);
create table public.work_order_lines(id uuid primary key,work_order_id uuid,line_order integer,line_type text,description text,quantity numeric,unit_price numeric,discount_amount numeric,line_total numeric,client_visible boolean,change_order_id uuid);
create table public.change_orders(id uuid primary key,work_order_id uuid,estimate_id uuid,job_id bigint,change_order_number text,status text,customer_authorization_status text,scope_application_status text,invoice_evidence_status text,estimated_charge_delta numeric,actual_charge_delta numeric);
create table public.job_completion_reviews(id uuid primary key,work_order_id uuid,estimate_id uuid,job_id bigint,review_status text,closeout_evidence_complete boolean,supervisor_signoff_complete boolean,client_signoff_complete boolean,all_sessions_signed_off boolean,accounting_ready boolean,accounting_trigger_status text);
create table public.job_invoice_candidates(id uuid primary key,work_order_id uuid,client_id uuid,client_site_id uuid,estimate_id uuid,job_id bigint,completion_review_id uuid,candidate_number text,candidate_status text,subtotal numeric,tax_total numeric,total_amount numeric);
create table public.dispatch_schedule_items(id uuid primary key,work_order_id uuid,client_site_id uuid,job_id bigint);
create table public.ar_invoices(id uuid primary key,work_order_id uuid,client_id uuid,dispatch_id uuid,invoice_number text,invoice_status text,invoice_date date,subtotal numeric,tax_total numeric,total_amount numeric,balance_due numeric);
insert into public.profiles values('10000000-0000-4000-8000-000000000001',true),('10000000-0000-4000-8000-000000000002',true);
insert into auth.sessions values('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','aal2',now()+interval '1 day');
insert into public.ywi_companies values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',true);
insert into public.ywi_company_client_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.estimates values('51000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','landscape','approved'),('51000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','landscape','approved');
insert into public.work_orders values('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','FIXTURE-A','completed',1,'landscape','51000000-0000-4000-8000-000000000001','completed');
insert into public.estimate_lines values(gen_random_uuid(),'51000000-0000-4000-8000-000000000001',1,'labour','Original labour',2,50,0,100,true),(gen_random_uuid(),'51000000-0000-4000-8000-000000000001',2,'material','PRIVATE',1,999,0,999,false);
insert into public.change_orders values('52000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001',1,'EXTRA-A','approved','approved','applied','recorded',25,25);
insert into public.work_order_lines values(gen_random_uuid(),'50000000-0000-4000-8000-000000000001',1,'labour','Original labour',2,50,0,100,true,null),(gen_random_uuid(),'50000000-0000-4000-8000-000000000001',2,'extra','Linked extra',1,25,0,25,true,'52000000-0000-4000-8000-000000000001'),(gen_random_uuid(),'50000000-0000-4000-8000-000000000001',3,'extra','Unlinked extra',1,10,0,10,true,'52000000-0000-4000-8000-000000000002');
insert into public.job_completion_reviews values('53000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001',1,'approved',true,true,true,true,true,'queued');
insert into public.job_invoice_candidates values(gen_random_uuid(),'50000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001',1,'53000000-0000-4000-8000-000000000001','CANDIDATE-A','draft',125,16.25,141.25);
insert into public.ar_invoices values(gen_random_uuid(),'50000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',null,'INV-A','draft',current_date,125,16.25,141.25,141.25),(gen_random_uuid(),'50000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',null,'FOREIGN','draft',current_date,999,0,999,999);
\ir ../sql/yw615_invoice_continuity.sql
begin;
do $$declare c uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='50000000-0000-4000-8000-000000000001'; r jsonb;
begin
 if has_function_privilege('anon','public.ywi_615_owner_invoice_continuity(uuid,uuid,uuid)','EXECUTE') then raise exception 'anon grant';end if;
 begin perform public.ywi_615_owner_invoice_continuity(c,o);raise exception 'anon read';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 begin perform public.ywi_615_owner_invoice_continuity(c,o);raise exception 'AAL1 read';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 r:=public.ywi_615_owner_invoice_continuity(c,null);
 if jsonb_array_length(r->'orders')<>1 then raise exception 'bad roster';end if;
 r:=public.ywi_615_owner_invoice_continuity(c,o);
 if (r->>'quote_visible_line_total')::numeric<>100 or (r->>'job_visible_line_total')::numeric<>135 or (r->>'visible_line_variance')::numeric<>35 or (r->>'unlinked_extra_line_count')::int<>1 or r->>'estimate_link_verified'<>'true' then raise exception 'bad continuity';end if;
 if jsonb_array_length(r->'invoice_candidates')<>1 or jsonb_array_length(r->'invoices')<>1 or r::text like '%PRIVATE%' or r::text like '%FOREIGN%' or r->>'posting_authorized'<>'false' or r->>'invoice_generated'<>'false' then raise exception 'unsafe invoice evidence';end if;
 update public.work_orders set estimate_id='51000000-0000-4000-8000-000000000002' where id=o;
 r:=public.ywi_615_owner_invoice_continuity(c,o);
 if r->>'estimate_link_verified'<>'false' or jsonb_array_length(r->'quote_lines')<>0 or r->>'visible_line_variance' is not null then raise exception 'foreign estimate leaked';end if;
 insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 begin perform public.ywi_615_owner_invoice_continuity(c,o);raise exception 'ambiguous site accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
