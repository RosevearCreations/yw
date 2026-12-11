begin;
-- A private close candidate and immutable simulated close receipt, not a live fiscal lock.
create table yw617_demo_private.financial_close_snapshots(
 company_id uuid not null references public.ywi_companies(id),
 as_of date not null, snapshot jsonb not null, recorded_by uuid not null,
 recorded_at timestamptz not null default now(), primary key(company_id,as_of)
);
alter table yw617_demo_private.financial_close_snapshots enable row level security;
revoke all on table yw617_demo_private.financial_close_snapshots from public,anon,authenticated,service_role;
create function public.ywi_621_demo_close_review()
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); ledger jsonb; report jsonb; saved jsonb;
begin
 ledger:=public.ywi_620_demo_ledger_review();
 with s as(select logical_table,fixture_id,payload p from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1'),
 h as(select fixture_id,p from s where logical_table='journal_headers'),
 a as(select p->>'account_code' code,p->>'account_type' kind from s where logical_table='chart_of_accounts'),
 l as(select h.p->>'journal_on' as journal_day,a.kind,a.code,(s.p->>'debit_cad')::numeric-(s.p->>'credit_cad')::numeric amount from s join h on h.fixture_id=s.p->>'journal_ref' join a on a.code=s.p->>'account_code' where s.logical_table='journal_lines'),
 m as(select left(journal_day,7) period,coalesce(-sum(amount) filter(where kind='revenue'),0) revenue,coalesce(sum(amount) filter(where kind='expense'),0) expense from l group by 1),
 stored as(select p->>'period' period,(p->>'revenue_cad')::numeric revenue,(p->>'expense_cad')::numeric expense,(p->>'net_income_cad')::numeric profit from s where logical_table='monthly_profit_loss'),
 periods as(select coalesce(m.period,t.period) period,coalesce(m.revenue,0) revenue,coalesce(m.expense,0) expense,coalesce(m.revenue,0)-coalesce(m.expense,0) profit,t.revenue recorded_revenue,t.expense recorded_expense,t.profit recorded_profit from m full join stored t using(period)),
 pos as(select coalesce(sum(amount) filter(where kind='asset'),0) assets,coalesce(-sum(amount) filter(where kind='liability'),0) liabilities,coalesce(-sum(amount) filter(where kind='equity'),0) capital,coalesce(-sum(amount) filter(where kind in ('revenue','expense')),0) profit from l),
 recorded as(select p from s where logical_table='financial_position'),
 cash as(select left(journal_day,7) period,coalesce(sum(amount) filter(where code='1000' and amount>0),0) inflow,coalesce(-sum(amount) filter(where code='1000' and amount<0),0) outflow from l group by 1)
 select jsonb_build_object('as_of',(select max(p->>'as_of') from recorded),'journal_start',(select min(journal_day) from l),'journal_end',(select max(journal_day) from l),
 'monthly_profit_loss',coalesce((select jsonb_agg(to_jsonb(x) order by period) from periods x),'[]'),
 'cash_movements',coalesce((select jsonb_agg(to_jsonb(x)||jsonb_build_object('net',inflow-outflow) order by period) from cash x),'[]'),
 'position',(select jsonb_build_object('assets',assets,'liabilities',liabilities,'capital',capital,'profit',profit,'equity',capital+profit,'difference',assets-liabilities-capital-profit) from pos),
 'pnl_errors',(select count(*) from periods where revenue is distinct from recorded_revenue or expense is distinct from recorded_expense or profit is distinct from recorded_profit)+(select count(*)-count(distinct period) from stored),
 'position_errors',(select case when count(*)=1 then 0 else 1 end from recorded)+(select count(*) from recorded r cross join pos x where x.assets is distinct from (r.p->>'assets_cad')::numeric or x.liabilities is distinct from (r.p->>'liabilities_cad')::numeric or x.capital is distinct from (r.p->>'contributed_equity_cad')::numeric or x.profit is distinct from (r.p->>'cumulative_profit_cad')::numeric or x.capital+x.profit is distinct from (r.p->>'total_equity_cad')::numeric or x.assets<>x.liabilities+x.capital+x.profit or (r.p->>'difference_cad')::numeric is distinct from 0::numeric or r.p->>'currency' is distinct from 'CAD' or (r.p->>'as_of')::date<(select max(journal_day)::date from l)),
 'unknown_account_types',(select count(*) from a where kind is null or kind not in ('asset','liability','equity','revenue','expense')),
 'cash_scope','Gross bank inflows and outflows only; not classified operating, investing and financing cash flows') into report;
 if jsonb_array_length(report->'monthly_profit_loss')>100 or jsonb_array_length(report->'cash_movements')>100 then raise exception 'Close review exceeds fixture limits';end if;
 report:=report||jsonb_build_object('ledger',ledger,'state','private_close_review','company_id',c,'posting_authorized',false,'external_actions_authorized',false,'live_period_locked',false,'gifi_certified',false,'independent_bank_verified',false);
 report:=report||jsonb_build_object('eligible_for_simulated_snapshot',coalesce((ledger->>'journal_count')::int>0 and report->>'as_of' is not null and (report->>'pnl_errors')::int+(report->>'position_errors')::int+(report->>'unknown_account_types')::int+(ledger->>'journal_errors')::int+(ledger->>'account_errors')::int+(ledger->>'tax_errors')::int+(ledger->>'bank_errors')::int=0,false));
 select snapshot into saved from yw617_demo_private.financial_close_snapshots where company_id=c and as_of=(report->>'as_of')::date;
 return report||jsonb_build_object('snapshot_recorded',saved is not null,'snapshot_matches_current',saved is not null and saved=report);
end $f$;
revoke all on function public.ywi_621_demo_close_review() from public,anon,authenticated,service_role;
grant execute on function public.ywi_621_demo_close_review() to authenticated;
create function public.ywi_621_record_demo_close(p_as_of date,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); r jsonb; old jsonb;
begin
 if p_confirm is distinct from true or p_as_of is null then raise exception 'Explicit simulated close confirmation required';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c::text,617));
 r:=public.ywi_621_demo_close_review();
 if r->>'eligible_for_simulated_snapshot' is distinct from 'true' or r->>'as_of' is distinct from p_as_of::text then raise exception 'Reconciled source snapshot required';end if;
 r:=r-'snapshot_recorded'-'snapshot_matches_current';
 select snapshot into old from yw617_demo_private.financial_close_snapshots where company_id=c and as_of=p_as_of;
 if found then
  if old is distinct from r then raise exception 'Existing close differs; correction workflow required';end if;
  return jsonb_build_object('state','simulated_close_recorded','company_id',c,'as_of',p_as_of,'idempotent_replay',true,'live_period_locked',false,'posting_authorized',false);
 end if;
 insert into yw617_demo_private.financial_close_snapshots(company_id,as_of,snapshot,recorded_by) values(c,p_as_of,r,auth.uid());
 return jsonb_build_object('state','simulated_close_recorded','company_id',c,'as_of',p_as_of,'idempotent_replay',false,'live_period_locked',false,'posting_authorized',false);
end $f$;
revoke all on function public.ywi_621_record_demo_close(date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ywi_621_record_demo_close(date,boolean) to authenticated;
commit;
