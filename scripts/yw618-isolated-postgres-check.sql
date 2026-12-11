\set ON_ERROR_STOP on
\ir yw617-isolated-postgres-check.sql
\ir ../sql/yw618_disputed_receivables.sql
begin;
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; b jsonb; cp jsonb; r jsonb; a jsonb; ref text:='RL-DEMO-INV-0003';
begin
 if has_function_privilege('anon','public.ywi_618_demo_receivables(text)','EXECUTE') or has_function_privilege('anon','public.ywi_618_allocate_demo_dispute(text,jsonb,boolean)','EXECUTE') or has_table_privilege('authenticated','yw617_demo_private.dispute_line_allocations','INSERT') then raise exception 'Unsafe grants';end if;
 begin perform public.ywi_618_demo_receivables();raise exception 'Anonymous read accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 begin perform public.ywi_618_demo_receivables();raise exception 'AAL1 read accepted';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 b:=jsonb_build_object('company_id',c,'dataset_id','RL-OPS-2026-V1','synthetic',true);
 cp:=b||'{"dataset_id":"RL-COMPLEMENT-2026-V1"}';
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','invoices',jsonb_build_array(b||'{"fixture_id":"RL-DEMO-INV-0003","customer_ref":"RL-C001","currency":"CAD","posting_allowed":false,"subtotal_cad":"100.00","tax_cad":"13.00","gross_total_cad":"113.00","balance_cad":"83.00","paid_cad":"30.00","credit_total_cad":"0.00","disputed_cad":"55.00","due_on":"2026-07-01"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','invoice_lines',jsonb_build_array(b||'{"fixture_id":"LINE-A","invoice_ref":"RL-DEMO-INV-0003","description":"Original A","line_subtotal_cad":"40.00"}',b||'{"fixture_id":"LINE-B","invoice_ref":"RL-DEMO-INV-0003","description":"Original B","line_subtotal_cad":"60.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-OPS-2026-V1','invoice_disputes',jsonb_build_array(b||'{"fixture_id":"DIS-1","invoice_ref":"RL-DEMO-INV-0003","status":"open_fixture","disputed_amount_cad":"55.00","reason":"Scope review","opened_on":"2026-07-03"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','receivable_aging',jsonb_build_array(cp||'{"fixture_id":"AGING-1","invoice_ref":"RL-DEMO-INV-0003","customer_ref":"RL-C001","due_on":"2026-07-01","as_of":"2026-12-08","aging_bucket":"90+","outstanding_cad":"83.00","disputed_cad":"55.00"}'));
 r:=public.ywi_618_demo_receivables(null);
 if r->>'outstanding_cents'<>'8300' or r->>'disputed_cents'<>'5500' or r->>'undisputed_cents'<>'2800' or r->>'discrepancies'<>'0' then raise exception 'Roster mismatch';end if;
 r:=public.ywi_618_demo_receivables(ref);
 if r->>'dispute_reminder_suppressed'<>'true' or r->>'reminder_delivery_allowed'<>'false' or r->'lines'->0->>'simulated_gross_cap_cents'<>'4520' or r->'lines'->1->>'simulated_gross_cap_cents'<>'6780' or r->'allocation' is distinct from 'null'::jsonb then raise exception 'Line evidence mismatch';end if;
 a:='[{"line_ref":"LINE-A","amount_cents":4000},{"line_ref":"LINE-B","amount_cents":1500}]';
 begin perform public.ywi_618_allocate_demo_dispute(ref,a,false);raise exception 'Missing confirmation accepted';exception when raise_exception then if sqlerrm not like 'Explicit simulated allocation required%' then raise;end if;end;
 begin perform public.ywi_618_allocate_demo_dispute(ref,'[{"line_ref":"LINE-A","amount_cents":5500}]',true);raise exception 'Line cap ignored';exception when raise_exception then if sqlerrm not like 'Allocation exceeds original%' then raise;end if;end;
 begin perform public.ywi_618_allocate_demo_dispute(ref,'[{"line_ref":"LINE-A","amount_cents":2000}]',true);raise exception 'Partial allocation accepted';exception when raise_exception then if sqlerrm not like 'Allocation must equal%' then raise;end if;end;
 begin perform public.ywi_618_allocate_demo_dispute(ref,'[{"line_ref":"FOREIGN","amount_cents":5500}]',true);raise exception 'Foreign line accepted';exception when raise_exception then if sqlerrm not like 'Allocation exceeds original%' then raise;end if;end;
 r:=public.ywi_618_allocate_demo_dispute(ref,a,true);
 if r->>'idempotent_replay'<>'false' or r->>'posting_authorized'<>'false' then raise exception 'Bad allocation receipt';end if;
 r:=public.ywi_618_allocate_demo_dispute(ref,a,true);
 if r->>'idempotent_replay'<>'true' or (select count(*) from yw617_demo_private.dispute_line_allocations)<>1 then raise exception 'Duplicate allocation';end if;
 begin perform public.ywi_618_allocate_demo_dispute(ref,'[{"line_ref":"LINE-B","amount_cents":5500}]',true);raise exception 'Conflicting revision accepted';exception when raise_exception then if sqlerrm not like 'Existing simulation allocation differs%' then raise;end if;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_618_demo_receivables(ref);raise exception 'Foreign owner accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
