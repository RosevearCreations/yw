begin;
-- Read-only reconciliation of the uploaded fictional ledger. No posting or tax filing.
create function public.ywi_620_demo_ledger_review()
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); result jsonb;
begin
 with s as(select logical_table,fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1'),
 h as(select fixture_id,p from s where logical_table='journal_headers'),
 a as(select p->>'account_code' code,p->>'account_name' name,p->>'account_type' kind from s where logical_table='chart_of_accounts'),
 l as(select fixture_id,p->>'journal_ref' journal,p->>'account_code' code,p->>'source_ref' source_ref,(p->>'debit_cad')::numeric debit,(p->>'credit_cad')::numeric credit from s where logical_table='journal_lines'),
 journals as(select h.fixture_id,h.p->>'journal_on' as journal_day,count(l.fixture_id) n,coalesce(sum(l.debit),0) debit,coalesce(sum(l.credit),0) credit from h left join l on l.journal=h.fixture_id group by h.fixture_id,h.p),
 sums as(select code,sum(debit-credit) balance from l group by code),
 tb as(select p->>'account_code' code,(p->>'signed_balance_cad')::numeric balance,(p->>'debit_cad')::numeric debit,(p->>'credit_cad')::numeric credit from s where logical_table='trial_balance'),
 acct as(select a.code,a.name,a.kind,coalesce(sums.balance,0) balance,tb.balance recorded,tb.debit,tb.credit from a left join sums using(code) left join tb using(code)),
 quarter as(select to_char((h.p->>'journal_on')::date,'YYYY')||'-Q'||extract(quarter from (h.p->>'journal_on')::date)::int period,
 sum(case when l.code='2100' then l.credit-l.debit else 0 end) output_tax,sum(case when l.code='1300' then l.debit-l.credit else 0 end) input_tax from l join h on h.fixture_id=l.journal group by 1),
 tax as(select p->>'period' period,(p->>'output_tax_cad')::numeric output_tax,(p->>'input_tax_cad')::numeric input_tax,(p->>'net_tax_cad')::numeric net_tax,p->>'remittance_allowed' allowed from s where logical_table='tax_period_reports'),
 taxcheck as(select tax.*,coalesce(q.output_tax,0) ledger_output,coalesce(q.input_tax,0) ledger_input from tax left join quarter q using(period)),
 bank as(select fixture_id,p->>'journal_line_ref' line_ref,p->>'journal_ref' journal,p->>'statement_on' as statement_day,(p->>'amount_cad')::numeric amount,(p->>'running_balance_cad')::numeric running,p->>'statement_source' source from s where logical_table='bank_statement_lines'),
 bankmonth as(select left(h.p->>'journal_on',7) period,sum(l.debit-l.credit) movement from l join h on h.fixture_id=l.journal where l.code='1000' group by 1),
 reconciliation as(select p->>'period' period,(p->>'opening_cad')::numeric opening,(p->>'net_movement_cad')::numeric movement,(p->>'ledger_ending_cad')::numeric ledger_ending,(p->>'statement_ending_cad')::numeric statement_ending,(p->>'difference_cad')::numeric difference,p->>'independent_bank_verification' independent from s where logical_table='bank_reconciliations'),
 bankcheck as(select r.*,coalesce(m.movement,0) ledger_movement,lag(r.ledger_ending,1,0::numeric) over(order by r.period) prior_ending from reconciliation r left join bankmonth m using(period))
 select jsonb_build_object('journal_count',(select count(*) from h),'line_count',(select count(*) from l),'debits_cad',(select coalesce(sum(debit),0) from l),'credits_cad',(select coalesce(sum(credit),0) from l),
 'journal_errors',(select count(*) from journals where n<2 or debit<>credit)+(select count(*) from l left join h on h.fixture_id=l.journal left join a on a.code=l.code where h.fixture_id is null or a.code is null or l.source_ref is distinct from h.p->>'source_ref' or debit is null or credit is null or debit<0 or credit<0 or (debit>0 and credit>0))+(select count(*) from h where p->>'posting_allowed' is distinct from 'false'),
 'account_errors',(select count(*) from acct where balance is distinct from recorded or debit is distinct from greatest(balance,0) or credit is distinct from greatest(-balance,0))+(select count(*) from tb left join a using(code) where a.code is null)+(select count(*)-count(distinct code) from a)+(select count(*)-count(distinct code) from tb),
 'accounts',coalesce((select jsonb_agg(to_jsonb(acct) order by code) from acct),'[]'),
 'tax_errors',(select count(*) from taxcheck where output_tax is distinct from ledger_output or input_tax is distinct from ledger_input or net_tax is distinct from output_tax-input_tax or allowed is distinct from 'false')+(select count(*) from quarter q left join tax t using(period) where t.period is null and (q.output_tax<>0 or q.input_tax<>0)),
 'tax_periods',coalesce((select jsonb_agg(to_jsonb(taxcheck) order by period) from taxcheck),'[]'),
 'bank_line_count',(select count(*) from bank),'bank_errors',(select count(*) from bank b left join l on l.fixture_id=b.line_ref left join h on h.fixture_id=l.journal where l.fixture_id is null or l.code is distinct from '1000' or l.journal is distinct from b.journal or b.statement_day is distinct from h.p->>'journal_on' or b.amount is distinct from l.debit-l.credit or b.source is distinct from 'generated_from_fixture_ledger_not_bank_feed')+(select count(*) from l left join bank b on b.line_ref=l.fixture_id where l.code='1000' and b.line_ref is null)+(select count(*)-count(distinct line_ref) from bank)+(select count(*) from bankcheck where opening is distinct from prior_ending or movement is distinct from ledger_movement or ledger_ending is distinct from opening+movement or difference is distinct from statement_ending-ledger_ending or difference<>0 or independent is distinct from 'false')+(select count(*) from bankmonth m left join reconciliation r using(period) where r.period is null),
 'bank_periods',coalesce((select jsonb_agg(to_jsonb(bankcheck) order by period) from bankcheck),'[]')) into result;
 if jsonb_array_length(result->'accounts')>100 or jsonb_array_length(result->'tax_periods')>100 or jsonb_array_length(result->'bank_periods')>100 then raise exception 'Fixture review exceeds bounds';end if;
 return result||jsonb_build_object('state','private_ledger_review','company_id',c,'posting_authorized',false,'external_actions_authorized',false,'tax_filing_authorized',false,'independent_bank_verified',false);
end $f$;
revoke all on function public.ywi_620_demo_ledger_review() from public,anon,authenticated,service_role;
grant execute on function public.ywi_620_demo_ledger_review() to authenticated;
commit;
