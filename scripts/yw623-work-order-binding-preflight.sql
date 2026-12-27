-- Read-only engineering preflight for the existing YW623/YW631 scope.
-- Run with an authorized database operator, not a browser role.
-- This query does not import, create accounts, enable services, release field work,
-- post invoices, or send anything. A resolved reference is not authorization.
with company as (
 select id from public.ywi_companies
 where id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'::uuid and name='Rosevear Landscaping'
), src as (
 select s.*,
 (s.payload->>'company_id'=s.company_id::text and s.payload->>'fixture_id'=s.fixture_id
  and s.payload->>'dataset_id'=s.dataset_id and s.payload->'synthetic'='true'::jsonb
  and (not (s.payload ? 'field_release_authorized') or s.payload->'field_release_authorized'='false'::jsonb)
  and (not (s.payload ? 'financial_posting_authorized') or s.payload->'financial_posting_authorized'='false'::jsonb)
  and (not (s.payload ? 'posting_authorized') or s.payload->'posting_authorized'='false'::jsonb)
  and (not (s.payload ? 'external_actions_authorized') or s.payload->'external_actions_authorized'='false'::jsonb)
 ) is true as provenance_ok from yw617_demo_private.source_rows s join company c on c.id=s.company_id
 where s.dataset_id='RL-OPS-2026-V1'
), refs as (
 select d.kind,d.external_id,case when count(*)=1 then min(d.canonical_id::text)::uuid end as canonical_id
 from public.ywi_610_demo_records d join company c on c.id=d.company_id
 where d.kind in ('customer','property','zone') group by d.kind,d.external_id
), lines as (
 select payload->>'work_order_ref' as ref,count(*) as n,
 sum(case when payload->>'line_total_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then (payload->>'line_total_cad')::numeric end) as subtotal,
 coalesce(sum(case when payload->>'line_type'='extra' and payload->>'line_total_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
  then (payload->>'line_total_cad')::numeric end),0) as extras,
 jsonb_agg(jsonb_build_object('ref',fixture_id,'type',payload->>'line_type','quantity',payload->>'quantity',
  'price',payload->>'unit_price_cad','total',payload->>'line_total_cad') order by fixture_id) as items,
 count(*) filter(where not (case
  when provenance_ok and payload->>'line_type' in ('labour','equipment','material','extra') and (not (payload ? 'currency') or payload->'currency'='"CAD"'::jsonb)
   and payload->>'quantity' ~ '^[0-9]{1,9}(\.[0-9]{1,4})?$'
   and payload->>'unit_price_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
   and payload->>'line_total_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
  then (payload->>'quantity')::numeric>0
   and (payload->>'quantity')::numeric=round((payload->>'quantity')::numeric,2)
   and round((payload->>'quantity')::numeric*(payload->>'unit_price_cad')::numeric,2)=(payload->>'line_total_cad')::numeric
  else false end)) as invalid
 from src where logical_table='work_order_lines' group by 1
), resolved as (
 select w.fixture_id as work_ref,w.payload->>'property_ref' as property_ref,
  w.payload->>'service_key' as service_key,w.payload->>'status' as fixture_status,
  w.payload->>'subtotal_cad' as subtotal,w.payload->>'tax_cad' as tax,w.payload->>'total_cad' as total,l.items,
  cl.id as client_id,cs.id as site_id,z.id as zone_id,
  w.payload->>'quotation_ref' as quotation_ref,w.payload->>'booking_ref' as booking_ref,w.payload->>'crew_ref' as crew_ref,
  coalesce(l.n,0) as line_count,
  (cl.id is not null and cs.id is not null and z.id is not null and link.client_id is not null
   and cl.is_active is true and cs.is_active is true and site_link.client_site_id is not null
   and cp.payload->>'existing_customer_uuid'=cl.id::text
   and pr.payload->>'existing_property_uuid'=cs.id::text
   and pr.payload->>'existing_customer_uuid'=cl.id::text
   and pr.payload->>'customer_ref'=w.payload->>'customer_ref'
   and zr.payload->>'property_ref'=w.payload->>'property_ref') as binding_ok,
  -- RL-OPS-2026-V1 contains one job per accepted quote and booking.
  (count(*) over (partition by w.payload->>'quotation_ref')=1
   and count(*) over (partition by w.payload->>'booking_ref')=1
   and cp.provenance_ok and pr.provenance_ok and zr.provenance_ok and q.provenance_ok and b.provenance_ok and cr.provenance_ok
   and q.payload->>'booking_ref'=b.fixture_id and q.payload->>'status'='accepted'
   and q.payload->'external_notice_allowed'='false'::jsonb and b.payload->'external_notice_allowed'='false'::jsonb
   and b.payload->>'scheduled_start'=w.payload->>'scheduled_start'
   and b.payload->>'scheduled_end'=w.payload->>'scheduled_end'
   and b.payload->>'status'=case w.payload->>'status' when 'completed_fixture' then 'completed' when 'scheduled_fixture' then 'confirmed' end
   and q.fixture_id is not null and b.fixture_id is not null and cr.fixture_id is not null) as dependencies_ok,
  (case when q.payload->>'currency'='CAD' and q.payload->>'tax_rate_fixture'='0.13'
   and q.payload->>'subtotal_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
   and q.payload->>'tax_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
   and q.payload->>'total_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
   and w.payload->>'approved_extra_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
   and w.payload->>'tax_cad' ~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
  then (q.payload->>'subtotal_cad')::numeric+(w.payload->>'approved_extra_cad')::numeric=l.subtotal
   and round((q.payload->>'subtotal_cad')::numeric*0.13,2)=(q.payload->>'tax_cad')::numeric
   and (q.payload->>'subtotal_cad')::numeric+(q.payload->>'tax_cad')::numeric=(q.payload->>'total_cad')::numeric
   and l.extras=(w.payload->>'approved_extra_cad')::numeric
   and round(l.subtotal*0.13,2)=(w.payload->>'tax_cad')::numeric
  else false end) as quote_ok,
  (l.n>0 and l.invalid=0 and case
   when w.payload->>'subtotal_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
    and w.payload->>'tax_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
    and w.payload->>'total_cad' ~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
   then l.subtotal=(w.payload->>'subtotal_cad')::numeric
    and (w.payload->>'subtotal_cad')::numeric+(w.payload->>'tax_cad')::numeric=(w.payload->>'total_cad')::numeric
   else false end) as amount_ok,
  (w.provenance_ok and w.payload->'synthetic'='true'::jsonb and w.payload->'field_release_authorized'='false'::jsonb
   and w.payload->>'company_id'=w.company_id::text and w.payload->>'fixture_id'=w.fixture_id
   and w.payload->>'dataset_id'=w.dataset_id and w.payload->>'currency'='CAD'
   and w.payload->>'status' in ('scheduled_fixture','completed_fixture')) as simulation_ok,
  exists(select 1 from public.work_orders e where e.work_order_number=w.fixture_id) as existing_number,
  exists(select 1 from public.estimates e where e.estimate_number=w.payload->>'quotation_ref') as existing_quote
 from src w
 left join refs dc on dc.kind='customer' and dc.external_id=w.payload->>'customer_ref'
 left join refs dp on dp.kind='property' and dp.external_id=w.payload->>'property_ref'
 left join refs dz on dz.kind='zone' and dz.external_id=w.payload->>'zone_ref'
 left join public.clients cl on cl.id=dc.canonical_id
 left join public.ywi_company_client_links_422 link on link.client_id=cl.id and link.company_id=w.company_id
 left join public.client_sites cs on cs.id=dp.canonical_id and cs.client_id=cl.id
 left join public.ywi_company_site_links_422 site_link on site_link.company_id=w.company_id and site_link.client_id=cl.id and site_link.client_site_id=cs.id
 left join public.client_site_zones z on z.id=dz.canonical_id and z.client_site_id=cs.id
 left join src cp on cp.logical_table='customer_test_profiles' and cp.fixture_id=w.payload->>'customer_ref'
 left join src pr on pr.logical_table='property_references' and pr.fixture_id=w.payload->>'property_ref'
 left join src zr on zr.logical_table='zone_references' and zr.fixture_id=w.payload->>'zone_ref'
 left join src q on q.logical_table='quotations' and q.fixture_id=w.payload->>'quotation_ref'
  and q.payload->>'customer_ref'=w.payload->>'customer_ref' and q.payload->>'property_ref'=w.payload->>'property_ref'
  and q.payload->>'service_key'=w.payload->>'service_key'
 left join src b on b.logical_table='bookings' and b.fixture_id=w.payload->>'booking_ref'
  and b.payload->>'quotation_ref'=w.payload->>'quotation_ref' and b.payload->>'customer_ref'=w.payload->>'customer_ref'
  and b.payload->>'property_ref'=w.payload->>'property_ref' and b.payload->>'zone_ref'=w.payload->>'zone_ref'
  and b.payload->>'service_key'=w.payload->>'service_key' and b.payload->>'crew_ref'=w.payload->>'crew_ref'
 left join src cr on cr.logical_table='crews' and cr.fixture_id=w.payload->>'crew_ref'
  and cr.payload->>'service_key'=w.payload->>'service_key'
 left join lines l on l.ref=w.fixture_id
 where w.logical_table='work_orders'
), checked as (
 select *,binding_ok is true and dependencies_ok is true and quote_ok is true and amount_ok is true
  and simulation_ok is true and not existing_number and not existing_quote as mapping_ready from resolved
), totals as (
 select count(*) as source_jobs,count(distinct work_ref) as unique_jobs,
 count(*) filter(where mapping_ready) as mapped_jobs,
 count(*) filter(where binding_ok is not true) as binding_errors,
 count(*) filter(where dependencies_ok is not true) as dependency_errors,
 count(*) filter(where quote_ok is not true) as quote_errors,
 count(*) filter(where amount_ok is not true) as amount_errors,
 count(*) filter(where simulation_ok is not true) as unsafe_source_rows,
 count(*) filter(where existing_quote) as estimate_number_conflicts,
 count(*) filter(where existing_number) as existing_number_conflicts,
 count(*) filter(where property_ref='RL-P001' and mapping_ready) as pilot_mapped_jobs,
 coalesce(sum(line_count),0) as mapped_line_count
 from checked
)
, readiness as (select totals.*, case when source_jobs=300 and unique_jobs=300 and mapped_jobs=300 and mapped_line_count=933 and pilot_mapped_jobs=8
  and (select count(*) from src where logical_table='work_order_lines')=933
  and (select sum(line_count) from checked where property_ref='RL-P001')=24
 then 'MAPPING_READY_FOR_ISOLATED_PILOT' else 'MAPPING_INCOMPLETE' end as mapping_state from totals)
select readiness.*,
 (select count(*) from company) as company_count,
 (select count(*) from public.ywi_company_service_modules m join company c on c.id=m.company_id where m.enabled) as enabled_services,
 (select count(*) from public.work_orders w join company c on c.id=w.company_id) as canonical_jobs,
 case when mapping_state='MAPPING_READY_FOR_ISOLATED_PILOT' then
 (select jsonb_agg(jsonb_build_object('ref',work_ref,'quote',quotation_ref,'booking',booking_ref,'service',service_key,
 'source_status',fixture_status,'subtotal',subtotal,'tax',tax,'total',total,'lines',items) order by work_ref)
 from checked where property_ref='RL-P001' and mapping_ready) else '[]'::jsonb end as isolated_drafts,
 false as import_executed,false as field_release_authorized,false as financial_posting_authorized,
 coalesce((select jsonb_agg(jsonb_build_object('work_ref',work_ref,'client_id',client_id,'site_id',site_id,'zone_id',zone_id,
 'quotation_ref',quotation_ref,'booking_ref',booking_ref,'crew_ref',crew_ref,'line_count',line_count,'service_key',service_key,
 'source_status',fixture_status) order by work_ref) from checked where property_ref='RL-P001' and mapping_ready),'[]'::jsonb) as pilot_plan
from readiness;