begin;
-- Private, source-keyed synthetic staging; deliberately no trigger on live business,
-- ledger, provider, dispatch, notification or auth tables.
create schema yw617_demo_private;
revoke all on schema yw617_demo_private from public,anon,authenticated;
create table yw617_demo_private.source_rows (
 company_id uuid not null references public.ywi_companies(id),
 dataset_id text not null, logical_table text not null, fixture_id text not null,
 payload jsonb not null, recorded_at timestamptz not null default now(),
 primary key(company_id,dataset_id,logical_table,fixture_id),
 check(jsonb_typeof(payload)='object' and payload->>'synthetic'='true')
);
alter table yw617_demo_private.source_rows enable row level security;
revoke all on table yw617_demo_private.source_rows from public,anon,authenticated,service_role;
create function yw617_demo_private.owner_guard() returns uuid language plpgsql stable security definer set search_path='' as $f$
declare c constant uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; a uuid:=auth.uid();
begin
 if a is null or not exists(select 1 from public.ywi_companies x join public.profiles p on p.id=x.owner_user_id and p.is_active where x.id=c and x.owner_user_id=a) then raise exception 'Rosevear Landscaping owner required' using errcode='42501';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor owner session required' using errcode='42501';end if;
 return c;
end $f$;
revoke all on function yw617_demo_private.owner_guard() from public,anon,authenticated,service_role;

create function public.ywi_617_stage_demo_rows(p_dataset text,p_table text,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); r jsonb; k text; prior jsonb; added int:=0; repeated int:=0;
begin
 if p_dataset not in ('RL-OPS-2026-V1','RL-COMPLEMENT-2026-V1','RL-BILLING-2026-V2') or p_dataset is null or p_table is null or p_table !~ '^[a-z][a-z0-9_]{0,63}$' or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 or octet_length(p_rows::text)>500000 then raise exception 'Invalid staging batch';end if;
 -- Limit import to the known dataset families and logical tables.
 if not (case p_dataset
 when 'RL-OPS-2026-V1' then p_table=any(array['property_references','customer_test_profiles','zone_references','service_catalog','crews','employees','crew_memberships','qualifications','training_records','equipment_inventory','equipment_maintenance','breakdown_history','equipment_service_tasks','materials','suppliers','supplier_quotes','purchase_orders','purchase_order_lines','material_receipts','material_receipt_lines','recurring_contracts','bookings','quotations','quotation_lines','work_orders','work_order_lines','job_sessions','timesheets','equipment_allocations','equipment_inspections','material_issues','hazard_assessments','quality_inspections','customer_signoffs','invoices','invoice_lines','payments','invoice_disputes','cancellations','credit_notes','change_orders','rework_records','stock_adjustments','inventory_balances','incident_scenarios','acceptance_cases'])
 when 'RL-COMPLEMENT-2026-V1' then p_table=any(array['customer_enrichment','property_enrichment','customer_service_preferences','customer_notes','customer_consent','service_rate_chart','service_offerings','material_rate_chart','fee_discount_policy','quote_price_snapshot','contract_billing_schedule','chart_of_accounts','journal_headers','journal_lines','supplier_bills','supplier_payment_events','fixed_asset_register','depreciation_schedule','maintenance_expenses','payment_event_reconciliation','receivable_aging','credit_note_tax_detail','processor_payouts','payroll_cost_runs','operating_expenses','loan_repayment_schedule','customer_deposit_events','tax_period_reports','customer_account_statements','payable_aging','supplier_statements','job_profitability','bank_statement_lines','bank_reconciliations','trial_balance','monthly_profit_loss','financial_position','financial_acceptance_cases'])
 else p_table=any(array['supplemental_contracts','progress_billing_milestones','billing_acceptance_cases']) end) then raise exception 'Unknown source table';end if;
 -- Serialize batches for this exact company, preserve byte-equivalent JSONB replay.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c::text,617));
 for r in select value from jsonb_array_elements(p_rows) loop
  k:=r->>'fixture_id';
  if jsonb_typeof(r) is distinct from 'object' or r->>'dataset_id' is distinct from p_dataset or r->>'company_id' is distinct from c::text or r->'synthetic' is distinct from 'true'::jsonb or k is null or length(k) not between 1 and 180 or k !~ '^[A-Za-z0-9:_ .-]+$' or r->>'posting_allowed'='true' or r->>'external_charge_allowed'='true' or r->>'external_notice_allowed'='true' or r->>'external_actions_allowed'='true' or r->>'external_delivery_allowed'='true' or r->>'automatic_charge'='true' or r->>'auto_renew'='true' then raise exception 'Unsafe or invalid source row';end if;
  if r->>'customer_ref' ~ '^RL-C[0-9]{3}$' and not exists(select 1 from public.ywi_610_demo_records d where d.company_id=c and d.kind='customer' and d.external_id=r->>'customer_ref') then raise exception 'Unknown original customer reference';end if;
  if r->>'property_ref' ~ '^RL-P[0-9]{3}$' and not exists(select 1 from public.ywi_610_demo_records d where d.company_id=c and d.kind='property' and d.external_id=r->>'property_ref') then raise exception 'Unknown original property reference';end if;
  if r->>'zone_ref' ~ '^RL-P[0-9]{3}:' and not exists(select 1 from public.ywi_610_demo_records d where d.company_id=c and d.kind='zone' and d.external_id=r->>'zone_ref') then raise exception 'Unknown original zone reference';end if;
  if r ? 'existing_customer_uuid' and not exists(select 1 from public.ywi_610_demo_records d where d.company_id=c and d.kind='customer' and d.canonical_id::text=r->>'existing_customer_uuid' and d.external_id=coalesce(r->>'customer_ref',case when p_table in ('customer_test_profiles','customer_enrichment') then k end)) then raise exception 'Original customer UUID mismatch';end if;
  if r ? 'existing_property_uuid' and not exists(select 1 from public.ywi_610_demo_records d where d.company_id=c and d.kind='property' and d.canonical_id::text=r->>'existing_property_uuid' and d.external_id=coalesce(r->>'property_ref',case when p_table in ('property_references','property_enrichment') then k end)) then raise exception 'Original property UUID mismatch';end if;
  select s.payload into prior from yw617_demo_private.source_rows s where s.company_id=c and s.dataset_id=p_dataset and s.logical_table=p_table and s.fixture_id=k;
  if found then if prior is distinct from r then raise exception 'Conflicting replay for %',k;end if; repeated:=repeated+1;
  else insert into yw617_demo_private.source_rows(company_id,dataset_id,logical_table,fixture_id,payload) values(c,p_dataset,p_table,k,r); added:=added+1;end if;
 end loop;
 return jsonb_build_object('state','staged_only','company_id',c,'dataset_id',p_dataset,'logical_table',p_table,'inserted',added,'unchanged',repeated,'canonical_imported',false,'posting_authorized',false);
end $f$;
revoke all on function public.ywi_617_stage_demo_rows(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_617_stage_demo_rows(text,text,jsonb) to authenticated;
create function public.ywi_617_demo_stage_status() returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); counts jsonb;
begin
 select coalesce(jsonb_agg(to_jsonb(x) order by x.dataset_id,x.logical_table),'[]') into counts from (select dataset_id,logical_table,count(*) row_count from yw617_demo_private.source_rows where company_id=c group by 1,2) x;
 return jsonb_build_object('state','staged_only','company_id',c,'counts',counts,'canonical_imported',false,'posting_authorized',false);
end $f$;
revoke all on function public.ywi_617_demo_stage_status() from public,anon,authenticated,service_role;
grant execute on function public.ywi_617_demo_stage_status() to authenticated;

-- An actual isolated financial replay record, not a live AR invoice. All
-- monetary values are integer cents; source invoice and accepted closeout
-- must exist in the staged fixture family. Reconcile the source net balance.
create table yw617_demo_private.invoice_replays(
 company_id uuid not null references public.ywi_companies(id), invoice_ref text not null,
 source_snapshot jsonb not null, receipt jsonb not null, replayed_at timestamptz not null default now(),
 primary key(company_id,invoice_ref)
);
alter table yw617_demo_private.invoice_replays enable row level security;
revoke all on table yw617_demo_private.invoice_replays from public,anon,authenticated,service_role;
create function yw617_demo_private.cents(v text) returns bigint language plpgsql immutable set search_path='' as $f$
begin
 if v is null or v !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' then raise exception 'Invalid fixture monetary amount';end if;
 return (v::numeric*100)::bigint;
end $f$;
revoke all on function yw617_demo_private.cents(text) from public,anon,authenticated,service_role;
create function public.ywi_617_replay_demo_invoice(p_invoice text) returns jsonb language plpgsql security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); inv jsonb; job jsonb; payments jsonb; credits jsonb; settlements jsonb; snap jsonb; old_snap jsonb; receipt jsonb; gross bigint; credit bigint; paid bigint; refunded bigint; fee bigint; balance bigint; source_net bigint;
begin
 if p_invoice is null or p_invoice !~ '^RL-DEMO-INV-[0-9]{4}$' then raise exception 'Choose an original fixture invoice';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c::text,617));
 select payload into inv from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoices' and fixture_id=p_invoice;
 if not found or inv->>'posting_allowed' is distinct from 'false' or inv->>'currency' is distinct from 'CAD' then raise exception 'Original isolated invoice not staged';end if;
 select payload into job from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='work_orders' and fixture_id=inv->>'work_order_ref';
 if not found or job->>'customer_ref' is distinct from inv->>'customer_ref' or job->>'status' is distinct from 'completed_fixture' or not exists(select 1 from yw617_demo_private.source_rows s where s.company_id=c and s.dataset_id='RL-OPS-2026-V1' and s.logical_table='customer_signoffs' and s.payload->>'work_order_ref'=job->>'fixture_id' and s.payload->>'customer_ref'=inv->>'customer_ref' and s.payload->>'decision'='accepted_fixture') then raise exception 'Staged completed job and synthetic customer signoff required';end if;
 select coalesce(jsonb_agg(payload order by fixture_id),'[]') into payments from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='payments' and payload->>'invoice_ref'=p_invoice;
 select coalesce(jsonb_agg(payload order by fixture_id),'[]') into credits from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='credit_notes' and payload->>'invoice_ref'=p_invoice;
 select coalesce(jsonb_agg(payload order by fixture_id),'[]') into settlements from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1' and logical_table='processor_payouts' and payload->>'invoice_ref'=p_invoice;
 if jsonb_array_length(payments)>100 or jsonb_array_length(credits)>100 or jsonb_array_length(settlements)>100 then raise exception 'Evidence exceeds bounded replay limit';end if;
 if exists(select 1 from jsonb_array_elements(payments) x where x->>'external_charge_allowed' is distinct from 'false' or x->>'event_type' not in ('payment','refund','failed_payment','chargeback') or coalesce(x->>'provider_reference','') not like 'SIM-%') or exists(select 1 from jsonb_array_elements(credits) x where x->>'posting_allowed' is distinct from 'false' or x->>'status' is distinct from 'approved_fixture') then raise exception 'Invalid simulated payment or credit';end if;
 if (select count(distinct x->>'provider_reference') from jsonb_array_elements(payments) x)<>jsonb_array_length(payments) then raise exception 'Duplicate payment reference';end if;
 gross:=yw617_demo_private.cents(inv->>'gross_total_cad');
 if gross<>yw617_demo_private.cents(inv->>'subtotal_cad')+yw617_demo_private.cents(inv->>'tax_cad') then raise exception 'Gross invoice mismatch';end if;
 select coalesce(sum(yw617_demo_private.cents(x->>'amount_cad')),0) into credit from jsonb_array_elements(credits) x;
 select coalesce(sum(yw617_demo_private.cents(x->>'amount_cad')) filter(where x->>'event_type'='payment' and x->>'status'='simulated_settled'),0),coalesce(sum(yw617_demo_private.cents(x->>'amount_cad')) filter(where x->>'event_type' in ('refund','chargeback') and x->>'status'='simulated_settled'),0) into paid,refunded from jsonb_array_elements(payments) x;
 if refunded>paid or credit>gross then raise exception 'Refund or credit exceeds original source';end if;
 source_net:=gross-credit;balance:=source_net-paid+refunded;
 if credit<>yw617_demo_private.cents(inv->>'credit_total_cad') or source_net<>yw617_demo_private.cents(inv->>'net_due_cad') or paid-refunded<>yw617_demo_private.cents(inv->>'paid_cad') or balance<>yw617_demo_private.cents(inv->>'balance_cad') then raise exception 'Source invoice does not reconcile; stage all original events before replay';end if;
 if exists(select 1 from jsonb_array_elements(settlements) s where s->>'actual_provider' is distinct from 'false' or not exists(select 1 from jsonb_array_elements(payments) p where p->>'fixture_id'=s->>'payment_ref' and p->>'event_type'='payment' and p->>'status'='simulated_settled' and yw617_demo_private.cents(p->>'amount_cad')=yw617_demo_private.cents(s->>'gross_cad')) or yw617_demo_private.cents(s->>'gross_cad')<>yw617_demo_private.cents(s->>'fee_cad')+yw617_demo_private.cents(s->>'net_cad')) then raise exception 'Invalid settlement evidence';end if;
 if (select count(distinct s->>'payment_ref') from jsonb_array_elements(settlements) s)<>jsonb_array_length(settlements) then raise exception 'Duplicate settlement';end if;
 select coalesce(sum(yw617_demo_private.cents(s->>'fee_cad')),0) into fee from jsonb_array_elements(settlements) s;
 snap:=jsonb_build_object('invoice',inv,'job',job,'payments',payments,'credits',credits,'settlements',settlements);
 select r.source_snapshot,r.receipt into old_snap,receipt from yw617_demo_private.invoice_replays r where r.company_id=c and r.invoice_ref=p_invoice;
 if found then if old_snap is distinct from snap then raise exception 'Conflicting replay; source changed';end if;return receipt||jsonb_build_object('idempotent_replay',true);end if;
 receipt:=jsonb_build_object('state','simulated_invoice_replayed','company_id',c,'invoice_ref',p_invoice,'gross_cents',gross,'credit_cents',credit,'payment_cents',paid,'refund_cents',refunded,'balance_cents',balance,'recorded_settlement_fee_cents',fee,'recorded_settlements',jsonb_array_length(settlements),'settlement_complete_certified',false,'live_invoice_issued',false,'posting_authorized',false,'external_actions_authorized',false,'idempotent_replay',false);
 insert into yw617_demo_private.invoice_replays(company_id,invoice_ref,source_snapshot,receipt) values(c,p_invoice,snap,receipt);
 return receipt;
end $f$;
revoke all on function public.ywi_617_replay_demo_invoice(text) from public,anon,authenticated,service_role;
grant execute on function public.ywi_617_replay_demo_invoice(text) to authenticated;
-- Persist simulated invoice issuance for one explicitly approved test milestone.
-- This is not a canonical AR invoice or external customer approval.
create table yw617_demo_private.milestone_invoice_replays(
 company_id uuid not null references public.ywi_companies(id), milestone_ref text not null,
 source_snapshot jsonb not null, receipt jsonb not null, issued_at timestamptz not null default now(),
 primary key(company_id,milestone_ref)
);
alter table yw617_demo_private.milestone_invoice_replays enable row level security;
revoke all on table yw617_demo_private.milestone_invoice_replays from public,anon,authenticated,service_role;
create function public.ywi_617_issue_demo_milestone(p_milestone text,p_simulation_approved boolean) returns jsonb language plpgsql security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); m jsonb; contract_row jsonb; siblings jsonb; snap jsonb; old_snap jsonb; receipt jsonb; total bigint; target bigint; subtotal bigint; tax bigint; gross bigint;
begin
 if p_simulation_approved is distinct from true or p_milestone is null or p_milestone !~ '^RL-BILL-V2-CON-[0-9]{3}-M[0-9]{2}$' then raise exception 'Explicit simulated milestone approval required';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c::text,617));
 select payload into m from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-BILLING-2026-V2' and logical_table='progress_billing_milestones' and fixture_id=p_milestone;
 if not found then raise exception 'Original milestone not staged';end if;
 select payload into contract_row from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-BILLING-2026-V2' and logical_table='supplemental_contracts' and fixture_id=m->>'contract_ref';
 if not found or contract_row->>'billing_model' not in ('seasonal_fixed','milestone') or contract_row->>'currency' is distinct from 'CAD' or contract_row->>'status' is distinct from 'draft_fixture' then raise exception 'Original test contract required';end if;
 select coalesce(jsonb_agg(payload order by fixture_id),'[]') into siblings from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-BILLING-2026-V2' and logical_table='progress_billing_milestones' and payload->>'contract_ref'=m->>'contract_ref';
 if jsonb_array_length(siblings) not between 1 and 24 or exists(select 1 from jsonb_array_elements(siblings) x where x->>'approval_required' is distinct from 'true' or x->>'invoice_state' is distinct from 'not_issued' or x->>'posting_allowed' is distinct from 'false' or x->>'external_actions_allowed' is distinct from 'false' or coalesce(x->>'subtotal_cents','') !~ '^[0-9]{1,10}$' or coalesce(x->>'tax_cents_fixture','') !~ '^[0-9]{1,10}$' or coalesce(x->>'gross_cents','') !~ '^[0-9]{1,10}$') then raise exception 'Invalid milestone source rows';end if;
 if coalesce(contract_row->>'contract_subtotal_cents','') !~ '^[0-9]{1,10}$' then raise exception 'Invalid contract total';end if;
 target:=(contract_row->>'contract_subtotal_cents')::bigint;
 select sum((x->>'subtotal_cents')::bigint) into total from jsonb_array_elements(siblings) x;
 if total<>target or target<1 or target>1000000000 or (select count(distinct x->>'due_on') from jsonb_array_elements(siblings) x)<>jsonb_array_length(siblings) or exists(select 1 from jsonb_array_elements(siblings) x where (x->>'due_on')::date not between (contract_row->>'contract_start')::date and (contract_row->>'contract_end')::date or (x->>'subtotal_cents')::bigint<1 or (x->>'gross_cents')::bigint<>(x->>'subtotal_cents')::bigint+(x->>'tax_cents_fixture')::bigint or (x->>'tax_cents_fixture')::bigint<>round((x->>'subtotal_cents')::numeric*0.13)::bigint or x->>'billing_trigger' is distinct from case when contract_row->>'billing_model'='milestone' then 'approved_milestone' else 'approved_period' end) then raise exception 'Complete balanced test contract and milestones required';end if;
 subtotal:=(m->>'subtotal_cents')::bigint;tax:=(m->>'tax_cents_fixture')::bigint;gross:=subtotal+tax;
 snap:=jsonb_build_object('contract',contract_row,'milestones',siblings);
 select r.source_snapshot,r.receipt into old_snap,receipt from yw617_demo_private.milestone_invoice_replays r where r.company_id=c and r.milestone_ref=p_milestone;
 if found then if old_snap is distinct from snap then raise exception 'Conflicting milestone replay';end if;return receipt||jsonb_build_object('idempotent_replay',true);end if;
 receipt:=jsonb_build_object('state','simulated_milestone_invoice_issued','company_id',c,'milestone_ref',p_milestone,'simulated_invoice_number','SIM-'||p_milestone,'subtotal_cents',subtotal,'tax_cents',tax,'gross_cents',gross,'balance_cents',gross,'live_invoice_issued',false,'posting_authorized',false,'external_actions_authorized',false,'idempotent_replay',false);
 insert into yw617_demo_private.milestone_invoice_replays(company_id,milestone_ref,source_snapshot,receipt) values(c,p_milestone,snap,receipt);
 return receipt;
end $f$;
revoke all on function public.ywi_617_issue_demo_milestone(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ywi_617_issue_demo_milestone(text,boolean) to authenticated;

commit;
