import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
// Runs ONLY after the YW617 isolated CI harness, in its disposable database.
if(process.env.PGDATABASE!=='yw617_ci'||process.env.PGHOST!=='127.0.0.1')throw new Error('Isolated CI database required');
const source=readFileSync('scripts/yw623-work-order-binding-preflight.sql','utf8').trim().replace(/;\s*$/,'');
const sql=`
begin;
alter table public.ywi_companies add column name text;
update public.ywi_companies set name='Rosevear Landscaping' where id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
create table public.clients(id uuid primary key,is_active boolean not null default true);
create table public.client_sites(id uuid primary key,client_id uuid not null references public.clients,is_active boolean not null default true);
create table public.client_site_zones(id uuid primary key,client_site_id uuid not null references public.client_sites);
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid,primary key(company_id,client_id));
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid,primary key(company_id,client_id,client_site_id));
create table public.estimates(company_id uuid,estimate_number text unique);
create table public.work_orders(company_id uuid,work_order_number text);
create table public.ywi_company_service_modules(company_id uuid,enabled boolean);
insert into public.clients(id) values('30000000-0000-4000-8000-000000000001');
insert into public.client_sites(id,client_id) values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001');
insert into public.client_site_zones values('40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001');
insert into public.ywi_company_client_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001');
insert into public.ywi_company_site_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
with fixtures(logical_table,fixture_id,payload) as (values
 ('customer_test_profiles','RL-C001','{"existing_customer_uuid":"30000000-0000-4000-8000-000000000001"}'::jsonb),
 ('property_references','RL-P001','{"existing_property_uuid":"40000000-0000-4000-8000-000000000001","existing_customer_uuid":"30000000-0000-4000-8000-000000000001","customer_ref":"RL-C001"}'::jsonb),
 ('zone_references','RL-P001:driveway','{"property_ref":"RL-P001"}'::jsonb),
 ('quotations','Q1','{"status":"accepted","booking_ref":"B1","external_notice_allowed":false,"currency":"CAD","tax_rate_fixture":"0.13","subtotal_cad":"65","tax_cad":"8.45","total_cad":"73.45","customer_ref":"RL-C001","property_ref":"RL-P001","service_key":"landscape"}'::jsonb),
 ('bookings','B1','{"scheduled_start":"2026-12-01T09:00Z","scheduled_end":"2026-12-01T11:00Z","external_notice_allowed":false,"status":"confirmed","quotation_ref":"Q1","customer_ref":"RL-C001","property_ref":"RL-P001","zone_ref":"RL-P001:driveway","service_key":"landscape","crew_ref":"C1"}'::jsonb),
 ('crews','C1','{"service_key":"landscape"}'::jsonb),
 ('work_orders','W1','{"scheduled_start":"2026-12-01T09:00Z","scheduled_end":"2026-12-01T11:00Z","approved_extra_cad":"35","quotation_ref":"Q1","booking_ref":"B1","crew_ref":"C1","customer_ref":"RL-C001","property_ref":"RL-P001","zone_ref":"RL-P001:driveway","service_key":"landscape","status":"scheduled_fixture","currency":"CAD","subtotal_cad":"100","tax_cad":"13","total_cad":"113","field_release_authorized":false}'::jsonb),
 ('work_order_lines','L1','{"work_order_ref":"W1","line_type":"labour","line_total_cad":"65","quantity":"2","unit_price_cad":"32.50"}'::jsonb),
 ('work_order_lines','L2','{"work_order_ref":"W1","line_type":"extra","line_total_cad":"35","quantity":"1","unit_price_cad":"35"}'::jsonb)
) insert into yw617_demo_private.source_rows(company_id,dataset_id,logical_table,fixture_id,payload)
 select '03bcf48e-a4f5-4427-9aba-b0f91f39b16b','RL-OPS-2026-V1',logical_table,fixture_id,payload||jsonb_build_object('fixture_id',fixture_id,'company_id','03bcf48e-a4f5-4427-9aba-b0f91f39b16b','dataset_id','RL-OPS-2026-V1','synthetic',true) from fixtures;
create temporary view binding_result as ${source};
do $$begin
 if not exists(select 1 from binding_result where source_jobs=1 and mapped_jobs=1 and mapped_line_count=2 and isolated_drafts='[]'::jsonb and pilot_mapped_jobs=1 and jsonb_array_length(pilot_plan)=1 and mapping_state='MAPPING_INCOMPLETE' and not import_executed and not field_release_authorized and not financial_posting_authorized) then raise exception 'Valid binding or incomplete dataset guard failed';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"line_type":"material"}' where fixture_id='L2';
 if not exists(select from binding_result where mapped_jobs=0 and quote_errors=1) then raise exception 'Disguised extra accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"line_type":"unknown"}' where fixture_id='L2';
 if not exists(select from binding_result where mapped_jobs=0 and amount_errors=1) then raise exception 'Unknown type accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"line_type":"extra"}' where fixture_id='L2';
 update yw617_demo_private.source_rows set payload=payload||'{"approved_extra_cad":"34"}' where fixture_id='W1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and quote_errors=1) then raise exception 'Invalid approved_extra_cad accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"approved_extra_cad":"35"}' where fixture_id='W1';
 update yw617_demo_private.source_rows set payload=payload||'{"tax_cad":"8.46"}' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and quote_errors=1) then raise exception 'Invalid tax_cad accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"tax_cad":"8.45"}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"total_cad":"73.44"}' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and quote_errors=1) then raise exception 'Invalid total_cad accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"total_cad":"73.45"}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"subtotal_cad":"bad"}' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and quote_errors=1) then raise exception 'Invalid subtotal_cad accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"subtotal_cad":"65"}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"booking_ref":"other"}' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Invalid booking_ref accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"booking_ref":"B1"}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"status":"rejected"}' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Invalid status accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"status":"accepted"}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"scheduled_end":"changed"}' where fixture_id='B1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Invalid scheduled_end accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"scheduled_end":"2026-12-01T11:00Z"}' where fixture_id='B1';
 update yw617_demo_private.source_rows set payload=payload||'{"external_notice_allowed":true}' where fixture_id='B1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Invalid external_notice_allowed accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"external_notice_allowed":false}' where fixture_id='B1';
 update yw617_demo_private.source_rows set payload=payload-'synthetic' where fixture_id='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Missing synthetic source accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"synthetic":true}' where fixture_id='Q1';
 update yw617_demo_private.source_rows set payload=payload||'{"posting_authorized":true}' where fixture_id='W1';
 if not exists(select 1 from binding_result where unsafe_source_rows=1 and mapped_jobs=0) then raise exception 'Posting-enabled job accepted';end if;
 update yw617_demo_private.source_rows set payload=payload-'posting_authorized' where fixture_id='W1';
 update yw617_demo_private.source_rows set payload=payload||'{"external_actions_authorized":"false"}' where fixture_id='B1';
 if not exists(select 1 from binding_result where dependency_errors=1 and mapped_jobs=0) then raise exception 'Malformed booking authority accepted';end if;
 update yw617_demo_private.source_rows set payload=payload-'external_actions_authorized' where fixture_id='B1';
 update yw617_demo_private.source_rows set payload=payload||'{"currency":"USD"}' where fixture_id='L1';
 if not exists(select 1 from binding_result where amount_errors=1 and mapped_jobs=0) then raise exception 'Foreign currency accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"currency":"CAD","financial_posting_authorized":null}' where fixture_id='L1';
 if not exists(select 1 from binding_result where amount_errors=1 and mapped_jobs=0) then raise exception 'Null posting flag accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"financial_posting_authorized":false}' where fixture_id='L1';
 if not exists(select 1 from binding_result where mapped_jobs=1) then raise exception 'Valid CAD line rejected';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"company_id":"foreign"}' where fixture_id='L1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and amount_errors=1) then raise exception 'Foreign line accepted';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{company_id}',to_jsonb(company_id)) where fixture_id='L1';
 update yw617_demo_private.source_rows set payload=payload||'{"field_release_authorized":true}' where fixture_id='B1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Released booking accepted';end if;
 update yw617_demo_private.source_rows set payload=payload-'field_release_authorized' where fixture_id='B1';
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{line_total_cad}','"bad"') where fixture_id='L1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and amount_errors=1) then raise exception 'Malformed amount accepted';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{line_total_cad}','"65"') where fixture_id='L1';
 -- 1.9999 x 32.50 rounds to 65.00, but numeric(12,2) would silently change quantity.
 update yw617_demo_private.source_rows set payload=payload||'{"quantity":"1.9999"}' where fixture_id='L1';
 if not exists(select from binding_result where mapped_jobs=0 and amount_errors=1) then raise exception 'Lossy quantity accepted';end if;
 update yw617_demo_private.source_rows set payload=payload||'{"quantity":"2.0000"}' where fixture_id='L1';
 if not exists(select from binding_result where mapped_jobs=1) then raise exception 'Exact trailing zeros rejected';end if;
 insert into yw617_demo_private.source_rows(company_id,dataset_id,logical_table,fixture_id,payload)
 select company_id,dataset_id,logical_table,'W2',payload||'{"fixture_id":"W2"}' from yw617_demo_private.source_rows where fixture_id='W1';
 if not exists(select from binding_result where dependency_errors=2 and mapped_jobs=0 and jsonb_array_length(pilot_plan)=0)
 then raise exception 'Shared quote or booking admitted';end if;
 delete from yw617_demo_private.source_rows where fixture_id='W2' and logical_table='work_orders';
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{unit_price_cad}','"49"') where fixture_id='L1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and amount_errors=1) then raise exception 'Inconsistent unit price accepted';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{unit_price_cad}','"32.50"') where fixture_id='L1';
 update public.clients set is_active=false;
 if not exists(select 1 from binding_result where mapped_jobs=0 and binding_errors=1) then raise exception 'Inactive customer accepted';end if;
 update public.clients set is_active=true;
 update public.client_sites set is_active=false;
 if not exists(select 1 from binding_result where mapped_jobs=0 and binding_errors=1) then raise exception 'Inactive property accepted';end if;
 update public.client_sites set is_active=true;
 delete from public.ywi_company_site_links_422;
 if not exists(select 1 from binding_result where mapped_jobs=0 and binding_errors=1) then raise exception 'Unlinked property accepted';end if;
 insert into public.ywi_company_site_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 if not exists(select 1 from binding_result where mapped_jobs=1) then raise exception 'Valid restored binding rejected';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{crew_ref}','"other"') where fixture_id='B1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and dependency_errors=1) then raise exception 'Wrong crew accepted';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{crew_ref}','"C1"') where fixture_id='B1';
 delete from public.ywi_company_client_links_422;
 if not exists(select 1 from binding_result where mapped_jobs=0 and binding_errors=1) then raise exception 'Unlinked customer accepted';end if;
 insert into public.ywi_company_client_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001');
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{field_release_authorized}','true') where fixture_id='W1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and unsafe_source_rows=1) then raise exception 'Field authorization accepted';end if;
 update yw617_demo_private.source_rows set payload=jsonb_set(payload,'{field_release_authorized}','false') where fixture_id='W1';
 -- Estimate numbers are globally unique. Never reuse a foreign tenant's estimate.
 insert into public.estimates values('00000000-0000-4000-8000-000000000099','Q1');
 if not exists(select 1 from binding_result where mapped_jobs=0 and estimate_number_conflicts=1 and jsonb_array_length(pilot_plan)=0) then raise exception 'Foreign estimate collision accepted';end if;
 update public.estimates set company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b' where estimate_number='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=0 and estimate_number_conflicts=1) then raise exception 'Existing local estimate accepted';end if;
 delete from public.estimates where estimate_number='Q1';
 if not exists(select 1 from binding_result where mapped_jobs=1 and estimate_number_conflicts=0) then raise exception 'Unblocked quote did not recover';end if;
 insert into public.work_orders values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','W1');
 if not exists(select 1 from binding_result where mapped_jobs=0 and existing_number_conflicts=1) then raise exception 'Duplicate canonical job accepted';end if;
end$$;
rollback;
`;
execFileSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input:sql,stdio:['pipe','inherit','inherit']});
console.log('YW623 canonical binding preflight checks passed');
