\set ON_ERROR_STOP on
\ir yw617-isolated-postgres-check.sql
\ir ../sql/yw619_demo_cost_review.sql
begin;
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; b jsonb; cp jsonb; r jsonb;
begin
 if has_function_privilege('anon','public.ywi_619_demo_cost_review(text,text)','EXECUTE') then raise exception 'Anonymous grant';end if;
 begin perform public.ywi_619_demo_cost_review();raise exception 'Anonymous accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 begin perform public.ywi_619_demo_cost_review();raise exception 'AAL1 accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 b:=jsonb_build_object('company_id',c,'dataset_id','RL-OPS-2026-V1','synthetic',true);cp:=b||'{"dataset_id":"RL-COMPLEMENT-2026-V1"}';
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','purchase_orders',jsonb_build_array(b||'{"fixture_id":"PO-1","supplier_ref":"SUP-1","subtotal_cad":"110.00","tax_cad":"14.30","total_cad":"124.30","external_order_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','purchase_order_lines',jsonb_build_array(b||'{"fixture_id":"POL-1","purchase_order_ref":"PO-1","material_ref":"MAT-1","quantity":10,"unit_cost_cad":"10.00","line_subtotal_cad":"100.00","freight_cad":"10.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','material_receipts',jsonb_build_array(b||'{"fixture_id":"REC-1","purchase_order_ref":"PO-1","supplier_ref":"SUP-1","status":"received_fixture"}',b||'{"fixture_id":"REC-2","purchase_order_ref":"PO-1","supplier_ref":"SUP-1","status":"received_fixture"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','material_receipt_lines',jsonb_build_array(b||'{"fixture_id":"RECL-1","receipt_ref":"REC-1","purchase_order_line_ref":"POL-1","material_ref":"MAT-1","quantity":4,"unit_cost_cad":"10.00","line_total_cad":"40.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','supplier_bills',jsonb_build_array(cp||'{"fixture_id":"RLC-SUPPLIER_BIL-00001","purchase_order_ref":"PO-1","supplier_ref":"SUP-1","goods_cad":"100.00","freight_cad":"10.00","tax_cad":"14.30","gross_cad":"124.30","paid_cad":"60.00","balance_cad":"64.30","external_payment_allowed":false}'));
 begin perform public.ywi_619_demo_cost_review('supplier_bill','RLC-SUPPLIER_BIL-00001');raise exception 'Short receipt accepted';exception when raise_exception then if sqlerrm not like 'Receipt quantities%' then raise;end if;end;
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','material_receipt_lines',jsonb_build_array(b||'{"fixture_id":"RECL-2","receipt_ref":"REC-2","purchase_order_line_ref":"POL-1","material_ref":"MAT-1","quantity":6,"unit_cost_cad":"10.00","line_total_cad":"60.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','supplier_payment_events',jsonb_build_array(cp||'{"fixture_id":"SUPPAY-1","supplier_bill_ref":"RLC-SUPPLIER_BIL-00001","supplier_ref":"SUP-1","status":"simulated_settled","amount_cad":"60.00","external_payment_allowed":false}'));
 r:=public.ywi_619_demo_cost_review('supplier_bill','RLC-SUPPLIER_BIL-00001');if (r->>'balance_cad')::numeric<>64.30 or (r->>'matched_receipt_goods_cad')::numeric<>100 or r->>'posting_authorized'<>'false' then raise exception 'Supplier reconciliation failed';end if;
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','work_orders',jsonb_build_array(b||'{"fixture_id":"RL-DEMO-WO-0001","customer_ref":"RL-C001","service_key":"landscape","status":"completed_fixture"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','employees',jsonb_build_array(b||'{"fixture_id":"EMP-1","hourly_cost_cad":"30.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','timesheets',jsonb_build_array(b||'{"fixture_id":"TIME-1","work_order_ref":"RL-DEMO-WO-0001","employee_ref":"EMP-1","hours":2,"status":"approved_fixture","payroll_posted":false}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','material_issues',jsonb_build_array(b||'{"fixture_id":"ISS-1","work_order_ref":"RL-DEMO-WO-0001","material_ref":"MAT-1","quantity":2,"unit_cost_cad":"10.00","total_cost_cad":"20.00","stock_posting":false}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','invoices',jsonb_build_array(b||'{"fixture_id":"RL-DEMO-INV-0001","work_order_ref":"RL-DEMO-WO-0001","customer_ref":"RL-C001","subtotal_cad":"200.00","credit_total_cad":"11.30","posting_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','credit_notes',jsonb_build_array(b||'{"fixture_id":"CR-1","invoice_ref":"RL-DEMO-INV-0001","status":"approved_fixture","amount_cad":"11.30","posting_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','credit_note_tax_detail',jsonb_build_array(cp||'{"fixture_id":"CT-1","credit_note_ref":"CR-1","invoice_ref":"RL-DEMO-INV-0001","customer_ref":"RL-C001","subtotal_credit_cad":"10.00","tax_credit_cad":"1.30","gross_credit_cad":"11.30"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','job_profitability',jsonb_build_array(cp||'{"fixture_id":"PROFIT-1","work_order_ref":"RL-DEMO-WO-0001","invoice_ref":"RL-DEMO-INV-0001","service_key":"landscape","revenue_net_tax_cad":"190.00","direct_labour_cad":"60.00","direct_material_cad":"20.00","contribution_before_overhead_cad":"110.00"}'));
 r:=public.ywi_619_demo_cost_review('job','RL-DEMO-WO-0001');if (r->>'contribution_cad')::numeric<>110 or r->>'payroll_authorized'<>'false' then raise exception 'Job reconciliation failed';end if;
 r:=public.ywi_619_demo_cost_review();if (r->>'payables_cad')::numeric<>64.30 or jsonb_array_length(r->'jobs')<>1 then raise exception 'Summary mismatch';end if;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_619_demo_cost_review();raise exception 'Foreign owner accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
