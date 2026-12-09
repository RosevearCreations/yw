\set ON_ERROR_STOP on
-- Disposable CI database only; no production identities or data.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.sessions(id uuid primary key,user_id uuid,aal text,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb$$;
insert into auth.sessions values('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','aal2',now()+interval '1 day');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table public.profiles(id uuid primary key,is_active boolean);
create table public.ywi_companies(id uuid primary key,owner_user_id uuid);
create table public.clients(id uuid primary key,is_active boolean);
create table public.client_sites(id uuid primary key,client_id uuid,is_active boolean);
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid);
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid);
create table public.work_orders(id uuid primary key,company_id uuid,client_id uuid,client_site_id uuid,work_order_number text,status text,created_at timestamptz default now(),legacy_job_id bigint);
create table public.work_order_lines(id uuid primary key,work_order_id uuid,line_order integer,description text,material_id uuid,unit_id uuid,quantity numeric,received_quantity numeric,actual_quantity_received numeric);
create table public.material_receipts(id uuid primary key,work_order_id uuid,client_site_id uuid,receipt_number text,receipt_date date,receipt_status text);
create table public.material_receipt_lines(id uuid primary key,receipt_id uuid,line_order integer,description text,material_id uuid,unit_id uuid,quantity numeric,work_order_line_id uuid);
create table public.material_issues(id uuid primary key,work_order_id uuid,client_site_id uuid,issue_number text,issue_date date,issue_status text);
create table public.material_issue_lines(id uuid primary key,issue_id uuid,line_order integer,description text,material_id uuid,unit_id uuid,quantity numeric,usage_type text,work_order_line_id uuid);
create table public.equipment_items(id bigint primary key,equipment_code text,equipment_name text,is_locked_out boolean,defect_status text,next_service_due_date date,next_inspection_due_date date);
create table public.equipment_signouts(id bigint primary key,work_order_id uuid,job_id bigint,equipment_item_id bigint,checked_out_at timestamptz,returned_at timestamptz,verification_status text,checkout_safety_test_status text);
create table public.equipment_identifier_registry(equipment_item_id bigint,identifier_value text);
create table public.equipment_service_tasks(equipment_item_id bigint,task_status text,id uuid default gen_random_uuid(),source_signout_id bigint,job_id bigint,task_type text,priority text,due_at timestamptz,resolved_at timestamptz);
create table public.equipment_daily_inspections(id uuid default gen_random_uuid(),equipment_item_id bigint,job_id bigint,inspection_date date,inspection_stage text,overall_status text,safety_critical_failure boolean,supervisor_review_status text,return_to_service_status text);
create table public.ywi_work_order_allocation_proofs_423(id uuid primary key,material_issue_line_id uuid,equipment_signout_id bigint,company_id uuid,work_order_id uuid,source_fingerprint text);
create function public.ywi_423_source_fingerprint(text,text) returns text language sql stable as $$select repeat('a',64)$$;
insert into public.profiles values('10000000-0000-4000-8000-000000000001',true),('10000000-0000-4000-8000-000000000002',true);
insert into public.ywi_companies values('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.clients values('30000000-0000-4000-8000-000000000001',true),('30000000-0000-4000-8000-000000000002',true);
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true),('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',true);
insert into public.ywi_company_client_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.ywi_company_site_links_422 values('20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002');
insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status) values('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','FIXTURE-A','scheduled'),('50000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','FOREIGN','scheduled');
insert into public.work_order_lines values('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,'Fixture mulch','70000000-0000-4000-8000-000000000001',null,4,2,2);
insert into public.material_receipts values('80000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','R-1',current_date,'received'),('80000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','FOREIGN-RECEIPT',current_date,'received');
insert into public.material_receipt_lines values('81000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',1,'Fixture mulch','70000000-0000-4000-8000-000000000001',null,2,'60000000-0000-4000-8000-000000000001'),('81000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002',1,'Foreign receipt','70000000-0000-4000-8000-000000000001',null,99,null);
insert into public.material_issues values('82000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','I-1',current_date,'issued');
insert into public.material_issue_lines values('83000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001',1,'Fixture mulch','70000000-0000-4000-8000-000000000001',null,1,'job_use','60000000-0000-4000-8000-000000000001');
insert into public.equipment_items values(1,'FIX-1','Fixture mower',true,'open',current_date,current_date),(2,'SHARED','Ambiguous shared machine',false,'clear',current_date,current_date);
insert into public.equipment_signouts values(1,'50000000-0000-4000-8000-000000000001',null,1,now(),null,'arrived_verified','passed'),(2,'50000000-0000-4000-8000-000000000001',null,2,now(),null,'arrived_verified','passed'),(3,'50000000-0000-4000-8000-000000000002',null,2,now(),null,'arrived_verified','passed');
insert into public.equipment_identifier_registry values(1,'FIX-QR'),(2,'SHARED-QR');
insert into public.equipment_service_tasks(equipment_item_id,task_status,source_signout_id,task_type,priority) values(1,'open',1,'breakdown','high');
insert into public.ywi_work_order_allocation_proofs_423 values('84000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001',null,'20000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',repeat('a',64));
\ir ../sql/yw612_job_resource_intelligence.sql
begin;
do $$declare c uuid:='20000000-0000-4000-8000-000000000001'; o uuid:='50000000-0000-4000-8000-000000000001'; r jsonb;
begin
 if has_function_privilege('anon','public.ywi_612_owner_job_resources(uuid,uuid,uuid)','EXECUTE') then raise exception 'anon grant';end if;
 begin perform public.ywi_612_owner_job_resources(c,o);raise exception 'anonymous allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 r:=public.ywi_612_owner_job_resources(c,null);
 if jsonb_array_length(r->'orders')<>1 or r->'orders'->0->>'number'<>'FIXTURE-A' then raise exception 'roster not scoped';end if;
 r:=public.ywi_612_owner_job_resources(c,o);
 if jsonb_array_length(r->'planned')<>1 or jsonb_array_length(r->'received')<>1 or jsonb_array_length(r->'issued')<>1 or jsonb_array_length(r->'equipment')<>1 then raise exception 'incorrect scoped source totals';end if;
 if r->'issued'->0->>'allocation_evidence'<>'verified' or r->'equipment'->0->>'is_locked_out'<>'true' or r->>'field_release_authorized'<>'false' or r->>'purchase_authorized'<>'false' or r->>'global_stock_balance_verified'<>'false' then raise exception 'unsafe resource receipt';end if;
 r:=public.ywi_612_owner_equipment_review(c,o,'FIX-QR');
 if r->>'state'<>'equipment_review' or r->'equipment'->>'is_locked_out'<>'true' or jsonb_array_length(r->'service_tasks')<>1 or r->>'field_release_authorized'<>'false' then raise exception 'equipment QR evidence incorrect';end if;
 r:=public.ywi_612_owner_equipment_review(c,o,'SHARED-QR');
 if r->>'state'<>'identifier_unavailable' then raise exception 'shared identifier exposed';end if;
 if has_function_privilege('anon','public.ywi_612_owner_equipment_review(uuid,uuid,text)','EXECUTE') then raise exception 'anonymous equipment grant';end if;
 insert into public.work_orders(id,company_id,client_id,client_site_id,work_order_number,status)
 select ('52000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,c,'30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','PAGE-'||n,'scheduled' from generate_series(1,100) n;
 r:=public.ywi_612_owner_job_resources(c,null);
 if jsonb_array_length(r->'orders')<>100 or r->>'next_cursor' is null then raise exception 'first page missing';end if;
 r:=public.ywi_612_owner_job_resources(c,null,(r->>'next_cursor')::uuid);
 if jsonb_array_length(r->'orders')<>1 or r->>'next_cursor' is not null then raise exception 'second page incorrect';end if;

 begin perform public.ywi_612_owner_job_resources(c,'50000000-0000-4000-8000-000000000002');raise exception 'foreign work order allowed';exception when insufficient_privilege then null;end;

 if has_table_privilege('authenticated','public.ywi_612_supplier_quote_drafts','INSERT') or has_function_privilege('anon','public.ywi_612_supplier_quotes(uuid,uuid,jsonb)','EXECUTE') then raise exception 'unsafe quote grants';end if;
 declare q jsonb:=jsonb_build_object('operation_id','91000000-0000-4000-8000-000000000001','line_id','60000000-0000-4000-8000-000000000001','supplier','Fixture supplier','currency','CAD','quantity',4,'unit_price',10,'freight',5,'valid_until',current_date+7,'confirmed',true);
 begin
  begin perform public.ywi_612_supplier_quotes(c,o,q);raise exception 'AAL1 quote accepted';exception when insufficient_privilege then null;end;
  perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
  r:=public.ywi_612_supplier_quotes(c,o,q);
  if r->'quotes'->0->>'estimated_pre_tax_total'<>'45.00' or r->>'purchase_authorized'<>'false' then raise exception 'quote amount or authority wrong';end if;
  r:=public.ywi_612_supplier_quotes(c,o,q);
  if jsonb_array_length(r->'quotes')<>1 then raise exception 'duplicate replay';end if;
  begin perform public.ywi_612_supplier_quotes(c,o,q||'{"unit_price":11}');raise exception 'conflicting operation accepted';exception when unique_violation then null;end;
  begin perform public.ywi_612_supplier_quotes(c,o,q||'{"line_id":"60000000-0000-4000-8000-000000000002"}');raise exception 'foreign material line accepted';exception when insufficient_privilege then null;end;
 end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_612_owner_job_resources(c,o);raise exception 'foreign owner allowed';exception when insufficient_privilege then null;end;
 begin perform public.ywi_612_supplier_quotes(c,o,null);raise exception 'foreign quote read';exception when insufficient_privilege then null;end;
end$$;
rollback;
