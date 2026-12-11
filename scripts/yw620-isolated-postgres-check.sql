\set ON_ERROR_STOP on
\ir yw617-isolated-postgres-check.sql
\ir ../sql/yw620_demo_ledger_review.sql
begin;
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; b jsonb; x jsonb;
begin
 if has_function_privilege('anon','public.ywi_620_demo_ledger_review()','EXECUTE') then raise exception 'Anonymous grant';end if;
 begin perform public.ywi_620_demo_ledger_review();raise exception 'Anonymous allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 begin perform public.ywi_620_demo_ledger_review();raise exception 'AAL1 allowed';exception when insufficient_privilege then null;end;
 perform set_config('test.jwt','{"aal":"aal2","session_id":"90000000-0000-4000-8000-000000000001"}',true);
 b:=jsonb_build_object('company_id',c,'dataset_id','RL-COMPLEMENT-2026-V1','synthetic',true);
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','chart_of_accounts',jsonb_build_array(b||'{"fixture_id":"A1","account_code":"1000","account_name":"Bank","account_type":"asset","posting_allowed":false}',b||'{"fixture_id":"A2","account_code":"4001","account_name":"Revenue","account_type":"revenue","posting_allowed":false}',b||'{"fixture_id":"A3","account_code":"2100","account_name":"HST","account_type":"liability","posting_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','journal_headers',jsonb_build_array(b||'{"fixture_id":"J1","journal_on":"2026-01-01","source_ref":"SALE1","posting_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','journal_lines',jsonb_build_array(b||'{"fixture_id":"L1","journal_ref":"J1","source_ref":"SALE1","account_code":"1000","debit_cad":"113.00","credit_cad":"0.00"}',b||'{"fixture_id":"L2","journal_ref":"J1","source_ref":"SALE1","account_code":"4001","debit_cad":"0.00","credit_cad":"100.00"}',b||'{"fixture_id":"L3","journal_ref":"J1","source_ref":"SALE1","account_code":"2100","debit_cad":"0.00","credit_cad":"13.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','trial_balance',jsonb_build_array(b||'{"fixture_id":"TB1","account_code":"1000","signed_balance_cad":"113.00","debit_cad":"113.00","credit_cad":"0.00"}',b||'{"fixture_id":"TB2","account_code":"4001","signed_balance_cad":"-100.00","debit_cad":"0.00","credit_cad":"100.00"}',b||'{"fixture_id":"TB3","account_code":"2100","signed_balance_cad":"-13.00","debit_cad":"0.00","credit_cad":"13.00"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','tax_period_reports',jsonb_build_array(b||'{"fixture_id":"TAX1","period":"2026-Q1","output_tax_cad":"13.00","input_tax_cad":"0.00","net_tax_cad":"13.00","remittance_allowed":false}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','bank_statement_lines',jsonb_build_array(b||'{"fixture_id":"BANK1","journal_line_ref":"L1","journal_ref":"J1","statement_on":"2026-01-01","amount_cad":"113.00","running_balance_cad":"113.00","statement_source":"generated_from_fixture_ledger_not_bank_feed"}'));
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','bank_reconciliations',jsonb_build_array(b||'{"fixture_id":"REC1","period":"2026-01","opening_cad":"0.00","net_movement_cad":"113.00","ledger_ending_cad":"113.00","statement_ending_cad":"113.00","difference_cad":"0.00","independent_bank_verification":false}'));
 x:=public.ywi_620_demo_ledger_review();
 if x->>'journal_count'<>'1' or x->>'line_count'<>'3' or x->>'journal_errors'<>'0' or x->>'account_errors'<>'0' or x->>'tax_errors'<>'0' or x->>'bank_errors'<>'0' or x->>'independent_bank_verified'<>'false' or x->>'tax_filing_authorized'<>'false' then raise exception 'Ledger review mismatch: %',x;end if;
 perform public.ywi_617_stage_demo_rows('RL-COMPLEMENT-2026-V1','bank_statement_lines',jsonb_build_array(b||'{"fixture_id":"BANK2","journal_line_ref":"L1","journal_ref":"J1","statement_on":"2026-01-01","amount_cad":"113.00","running_balance_cad":"226.00","statement_source":"generated_from_fixture_ledger_not_bank_feed"}'));
 x:=public.ywi_620_demo_ledger_review();if (x->>'bank_errors')::int<1 then raise exception 'Duplicate bank line accepted';end if;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_620_demo_ledger_review();raise exception 'Foreign owner accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
