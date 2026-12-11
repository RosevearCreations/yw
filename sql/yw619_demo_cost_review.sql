begin;
-- YW619: source-only reconciliation. No actual orders, payroll, or ledger posting.
create function public.ywi_619_demo_cost_review(p_kind text default 'summary',p_ref text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); result jsonb; bill jsonb; po jsonb; profit jsonb; job jsonb; inv jsonb; records jsonb; issues jsonb; time_rows jsonb; goods numeric; freight numeric; received numeric; paid numeric; labour numeric; materials numeric; revenue numeric; contribution numeric; credit_sub numeric; credit_gross numeric; n int; bad int;
begin
 if p_kind='summary' and p_ref is null then
 with s as (select logical_table,fixture_id,payload p from yw617_demo_private.source_rows where company_id=c),
 b as(select fixture_id,p from s where logical_table='supplier_bills'),
 j as(select fixture_id,p from s where logical_table='job_profitability'),
 pay as(select fixture_id,p from s where logical_table='payroll_cost_runs')
 select jsonb_build_object('supplier_bills',coalesce((select jsonb_agg(jsonb_build_object('ref',fixture_id,'supplier_ref',p->>'supplier_ref','gross_cad',p->>'gross_cad','balance_cad',p->>'balance_cad') order by fixture_id) from b),'[]'),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('ref',p->>'work_order_ref','service_key',p->>'service_key','contribution_cad',p->>'contribution_before_overhead_cad') order by fixture_id) from j),'[]'),
 'bill_gross_cad',(select coalesce(sum((p->>'gross_cad')::numeric),0) from b),'bill_paid_cad',(select coalesce(sum((p->>'paid_cad')::numeric),0) from b),'payables_cad',(select coalesce(sum((p->>'balance_cad')::numeric),0) from b),
 'payroll_cost_cad',(select coalesce(sum((p->>'gross_labour_cost_cad')::numeric),0) from pay),'hypothetical_burden_cad',(select coalesce(sum((p->>'hypothetical_employer_burden_cad')::numeric),0) from pay),
 'direct_labour_cad',(select coalesce(sum((p->>'direct_labour_cad')::numeric),0) from j),'direct_material_cad',(select coalesce(sum((p->>'direct_material_cad')::numeric),0) from j),'revenue_ex_tax_cad',(select coalesce(sum((p->>'revenue_net_tax_cad')::numeric),0) from j),'contribution_cad',(select coalesce(sum((p->>'contribution_before_overhead_cad')::numeric),0) from j),
 'payroll_runs',(select count(*) from pay),'equipment_allocations',(select count(*) from s where logical_table='equipment_allocations')) into result;
 if jsonb_array_length(result->'supplier_bills')>500 or jsonb_array_length(result->'jobs')>500 then raise exception 'Review exceeds bounded fixture roster';end if;
 elsif p_kind='supplier_bill' and p_ref ~ '^RLC-SUPPLIER_BIL-[0-9]{5}$' then
 select payload into bill from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1' and logical_table='supplier_bills' and fixture_id=p_ref;
 if not found or bill->>'external_payment_allowed' is distinct from 'false' then raise exception 'Original simulated supplier bill required';end if;
 select payload into po from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='purchase_orders' and fixture_id=bill->>'purchase_order_ref';
 if not found or po->>'supplier_ref' is distinct from bill->>'supplier_ref' or po->>'external_order_allowed' is distinct from 'false' then raise exception 'Original purchase order mismatch';end if;
 with l as(select fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='purchase_order_lines' and payload->>'purchase_order_ref'=po->>'fixture_id'),
 receipts as(select fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='material_receipts' and payload->>'purchase_order_ref'=po->>'fixture_id' and payload->>'supplier_ref'=bill->>'supplier_ref' and payload->>'status'='received_fixture'),
 rl as(select payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='material_receipt_lines'),
 matched as(select l.fixture_id,l.p->>'material_ref' material_ref,(l.p->>'quantity')::numeric ordered_qty,(l.p->>'unit_cost_cad')::numeric unit_cost,(l.p->>'line_subtotal_cad')::numeric goods,(l.p->>'freight_cad')::numeric freight,
 coalesce((select sum((rl.p->>'quantity')::numeric) from rl join receipts r on r.fixture_id=rl.p->>'receipt_ref' where rl.p->>'purchase_order_line_ref'=l.fixture_id and rl.p->>'material_ref'=l.p->>'material_ref' and rl.p->>'unit_cost_cad'=l.p->>'unit_cost_cad'),0) received_qty,
 coalesce((select sum((rl.p->>'line_total_cad')::numeric) from rl join receipts r on r.fixture_id=rl.p->>'receipt_ref' where rl.p->>'purchase_order_line_ref'=l.fixture_id and rl.p->>'material_ref'=l.p->>'material_ref' and rl.p->>'unit_cost_cad'=l.p->>'unit_cost_cad'),0) received_goods
 from l)
 select count(*),coalesce(sum(m.goods),0),coalesce(sum(m.freight),0),coalesce(sum(m.received_goods),0),count(*) filter(where ordered_qty<>received_qty or m.goods<>received_goods or m.goods<>round(ordered_qty*unit_cost,2)),coalesce(jsonb_agg(to_jsonb(m) order by fixture_id),'[]') into n,goods,freight,received,bad,records from matched m;
 if n not between 1 and 100 or bad<>0 then raise exception 'Receipt quantities or costs do not reconcile';end if;
 select coalesce(sum((payload->>'amount_cad')::numeric),0) into paid from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1' and logical_table='supplier_payment_events' and payload->>'supplier_bill_ref'=p_ref and payload->>'supplier_ref'=bill->>'supplier_ref' and payload->>'status'='simulated_settled' and payload->>'external_payment_allowed'='false';
 if goods<>(bill->>'goods_cad')::numeric or freight<>(bill->>'freight_cad')::numeric or goods+freight<>(po->>'subtotal_cad')::numeric or (bill->>'tax_cad')::numeric<>(po->>'tax_cad')::numeric or (bill->>'gross_cad')::numeric<>(po->>'total_cad')::numeric or goods+freight+(bill->>'tax_cad')::numeric<>(bill->>'gross_cad')::numeric or paid<>(bill->>'paid_cad')::numeric or (bill->>'gross_cad')::numeric-paid<>(bill->>'balance_cad')::numeric then raise exception 'Supplier bill totals do not reconcile';end if;
 result:=jsonb_build_object('bill_ref',p_ref,'purchase_order_ref',po->>'fixture_id','supplier_ref',bill->>'supplier_ref','goods_cad',goods,'freight_cad',freight,'tax_cad',bill->>'tax_cad','gross_cad',bill->>'gross_cad','paid_cad',paid,'balance_cad',bill->>'balance_cad','due_on',bill->>'due_on','lines',records,'matched_receipt_goods_cad',received);
 elsif p_kind='job' and p_ref ~ '^RL-DEMO-WO-[0-9]{4}$' then
 select payload into job from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='work_orders' and fixture_id=p_ref;
 if not found or job->>'status' is distinct from 'completed_fixture' then raise exception 'Original completed test job required';end if;
 select payload into profit from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1' and logical_table='job_profitability' and payload->>'work_order_ref'=p_ref;
 if not found or profit->>'service_key' is distinct from job->>'service_key' then raise exception 'Job profitability source mismatch';end if;
 select payload into inv from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoices' and fixture_id=profit->>'invoice_ref' and payload->>'work_order_ref'=p_ref and payload->>'customer_ref'=job->>'customer_ref';
 if not found or inv->>'posting_allowed' is distinct from 'false' then raise exception 'Original invoice mismatch';end if;
 with t as(select fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='timesheets' and payload->>'work_order_ref'=p_ref),
 e as(select fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='employees'),
 a as(select t.fixture_id,t.p->>'employee_ref' employee_ref,(t.p->>'hours')::numeric hours,(e.p->>'hourly_cost_cad')::numeric hourly_cost,(t.p->>'hours')::numeric*(e.p->>'hourly_cost_cad')::numeric cost,t.p->>'status' status,t.p->>'payroll_posted' posted from t left join e on e.fixture_id=t.p->>'employee_ref')
 select count(*),count(*) filter(where cost is null or hours<=0 or status is distinct from 'approved_fixture' or posted is distinct from 'false'),coalesce(sum(cost),0),coalesce(jsonb_agg(to_jsonb(a) order by fixture_id),'[]') into n,bad,labour,time_rows from a;
 if n not between 1 and 100 or bad<>0 then raise exception 'Timesheet source not approved or incomplete';end if;
 select coalesce(sum((payload->>'total_cost_cad')::numeric),0),coalesce(jsonb_agg(jsonb_build_object('ref',fixture_id,'material_ref',payload->>'material_ref','cost_cad',payload->>'total_cost_cad') order by fixture_id),'[]'),count(*) filter(where payload->>'stock_posting' is distinct from 'false' or (payload->>'total_cost_cad')::numeric<>round((payload->>'quantity')::numeric*(payload->>'unit_cost_cad')::numeric,2)) into materials,issues,bad from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='material_issues' and payload->>'work_order_ref'=p_ref;
 if bad<>0 or jsonb_array_length(issues)>100 then raise exception 'Material source mismatch';end if;
 select coalesce(sum((d.payload->>'subtotal_credit_cad')::numeric),0),coalesce(sum((d.payload->>'gross_credit_cad')::numeric),0),count(*) filter(where d.payload->>'customer_ref' is distinct from inv->>'customer_ref' or cr.fixture_id is null or cr.payload->>'invoice_ref' is distinct from inv->>'fixture_id' or cr.payload->>'status' is distinct from 'approved_fixture' or cr.payload->>'posting_allowed' is distinct from 'false' or (cr.payload->>'amount_cad')::numeric is distinct from (d.payload->>'gross_credit_cad')::numeric or (d.payload->>'gross_credit_cad')::numeric<>(d.payload->>'subtotal_credit_cad')::numeric+(d.payload->>'tax_credit_cad')::numeric) into credit_sub,credit_gross,bad
 from yw617_demo_private.source_rows d left join yw617_demo_private.source_rows cr on cr.company_id=c and cr.dataset_id='RL-OPS-2026-V1' and cr.logical_table='credit_notes' and cr.fixture_id=d.payload->>'credit_note_ref'
 where d.company_id=c and d.dataset_id='RL-COMPLEMENT-2026-V1' and d.logical_table='credit_note_tax_detail' and d.payload->>'invoice_ref'=inv->>'fixture_id';
 if bad<>0 or credit_gross<>(inv->>'credit_total_cad')::numeric then raise exception 'Credit tax allocation mismatch';end if;
 revenue:=(inv->>'subtotal_cad')::numeric-credit_sub; contribution:=revenue-labour-materials;
 if revenue<>(profit->>'revenue_net_tax_cad')::numeric or labour<>(profit->>'direct_labour_cad')::numeric or materials<>(profit->>'direct_material_cad')::numeric or contribution<>(profit->>'contribution_before_overhead_cad')::numeric then raise exception 'Job cost source mismatch';end if;
 result:=jsonb_build_object('job_ref',p_ref,'invoice_ref',inv->>'fixture_id','service_key',job->>'service_key','revenue_ex_tax_cad',revenue,'direct_labour_cad',labour,'direct_material_cad',materials,'contribution_cad',contribution,'timesheets',time_rows,'materials',issues,'equipment_allocations',(select count(*) from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='equipment_allocations' and payload->>'work_order_ref'=p_ref),'cost_scope','After recorded credits, before overhead, employer burden, equipment costing and depreciation; not full profit or actual-versus-estimated cost.');
 else raise exception 'Choose a valid private cost review';end if;
 return result||jsonb_build_object('state','private_cost_review','kind',p_kind,'company_id',c,'posting_authorized',false,'external_actions_authorized',false,'payroll_authorized',false);
end $f$;
revoke all on function public.ywi_619_demo_cost_review(text,text) from public,anon,authenticated,service_role;
grant execute on function public.ywi_619_demo_cost_review(text,text) to authenticated;
commit;
