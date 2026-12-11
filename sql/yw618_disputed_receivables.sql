begin;
-- YW618 uses only uploaded private simulation data. No canonical ledger,
-- customer messaging, payment provider, subscription or permission changes.
create table yw617_demo_private.dispute_line_allocations(
 company_id uuid not null references public.ywi_companies(id),
 invoice_ref text not null, source_snapshot jsonb not null, allocations jsonb not null,
 recorded_by uuid not null, recorded_at timestamptz not null default now(),
 primary key(company_id,invoice_ref)
);
alter table yw617_demo_private.dispute_line_allocations enable row level security;
revoke all on table yw617_demo_private.dispute_line_allocations from public,anon,authenticated,service_role;

create function public.ywi_618_demo_receivables(p_invoice text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); summary jsonb; inv jsonb; lines jsonb; disputes jsonb; age_row jsonb; allocation jsonb; subtotal bigint; tax bigint; gross bigint; outstanding bigint; disputed bigint; paid bigint; credits bigint; recorded_dispute bigint; line_sum bigint; n int;
begin
 if p_invoice is null then
  with base as (
   select fixture_id,payload from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoices'
  ), d as (
   select payload->>'invoice_ref' ref,sum(yw617_demo_private.cents(payload->>'disputed_amount_cad')) amount
   from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoice_disputes' and payload->>'status'='open_fixture' group by 1
  ), r as (
   select b.fixture_id invoice_ref,b.payload->>'customer_ref' customer_ref,b.payload->>'due_on' due_on,
   yw617_demo_private.cents(b.payload->>'balance_cad') balance_cents,
   coalesce(d.amount,0) disputed_cents,yw617_demo_private.cents(b.payload->>'disputed_cad') source_disputed_cents,
   a.invoice_ref is not null allocation_recorded
   from base b left join d on d.ref=b.fixture_id left join yw617_demo_private.dispute_line_allocations a on a.company_id=c and a.invoice_ref=b.fixture_id
  )
  select jsonb_build_object('invoice_count',count(*),'outstanding_cents',coalesce(sum(balance_cents),0),'disputed_cents',coalesce(sum(disputed_cents),0),'undisputed_cents',coalesce(sum(greatest(balance_cents-disputed_cents,0)),0),'discrepancies',count(*) filter(where disputed_cents<>source_disputed_cents or disputed_cents>balance_cents),'invoices',coalesce(jsonb_agg(to_jsonb(r) - 'source_disputed_cents' order by invoice_ref),'[]')) into summary from r;
  if (summary->>'invoice_count')::int>500 then raise exception 'Simulation roster exceeds bounded review limit';end if;
  return summary||jsonb_build_object('state','private_receivable_roster','company_id',c,'posting_authorized',false,'external_actions_authorized',false,'reminder_delivery_allowed',false);
 end if;
 if p_invoice !~ '^RL-DEMO-INV-[0-9]{4}$' then raise exception 'Choose an original fixture invoice';end if;
 select payload into inv from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoices' and fixture_id=p_invoice;
 if not found or inv->>'posting_allowed' is distinct from 'false' or inv->>'currency' is distinct from 'CAD' then raise exception 'Original simulation invoice required';end if;
 subtotal:=yw617_demo_private.cents(inv->>'subtotal_cad');tax:=yw617_demo_private.cents(inv->>'tax_cad');gross:=yw617_demo_private.cents(inv->>'gross_total_cad');outstanding:=yw617_demo_private.cents(inv->>'balance_cad');paid:=yw617_demo_private.cents(inv->>'paid_cad');credits:=yw617_demo_private.cents(inv->>'credit_total_cad');
 if subtotal<=0 or gross<>subtotal+tax or outstanding<>gross-paid-credits then raise exception 'Invoice amount mismatch';end if;
 -- Original source does not allocate aggregate tax to each line. Derive a
 -- clearly labelled simulated proportional cap, conserving exact invoice cents.
 with raw as (
  select fixture_id line_ref,payload->>'description' description,payload->>'work_order_line_ref' work_order_line_ref,yw617_demo_private.cents(payload->>'line_subtotal_cad') subtotal_cents
  from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoice_lines' and payload->>'invoice_ref'=p_invoice
 ), cumulative as (
  select *,sum(subtotal_cents) over(order by line_ref rows unbounded preceding) running from raw
 ), caps as (
  select line_ref,description,work_order_line_ref,subtotal_cents,subtotal_cents+round(running*tax::numeric/subtotal)::bigint-round((running-subtotal_cents)*tax::numeric/subtotal)::bigint simulated_gross_cap_cents from cumulative
 )
 select count(*),coalesce(sum(subtotal_cents),0),coalesce(jsonb_agg(to_jsonb(caps) order by line_ref),'[]') into n,line_sum,lines from caps;
 if n not between 1 and 100 or line_sum<>subtotal then raise exception 'Original invoice lines do not reconcile';end if;
 select coalesce(jsonb_agg(jsonb_build_object('dispute_ref',fixture_id,'reason',payload->>'reason','opened_on',payload->>'opened_on','disputed_cents',yw617_demo_private.cents(payload->>'disputed_amount_cad')) order by fixture_id),'[]'),coalesce(sum(yw617_demo_private.cents(payload->>'disputed_amount_cad')),0) into disputes,disputed from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-OPS-2026-V1' and logical_table='invoice_disputes' and payload->>'invoice_ref'=p_invoice and payload->>'status'='open_fixture';
 recorded_dispute:=yw617_demo_private.cents(inv->>'disputed_cad');
 if disputed<>recorded_dispute or disputed>outstanding or jsonb_array_length(disputes)>100 then raise exception 'Dispute amount mismatch';end if;
 select payload into age_row from yw617_demo_private.source_rows where company_id=c and dataset_id='RL-COMPLEMENT-2026-V1' and logical_table='receivable_aging' and payload->>'invoice_ref'=p_invoice;
 if not found or age_row->>'customer_ref' is distinct from inv->>'customer_ref' or age_row->>'due_on' is distinct from inv->>'due_on' or yw617_demo_private.cents(age_row->>'outstanding_cad')<>outstanding or yw617_demo_private.cents(age_row->>'disputed_cad')<>disputed then raise exception 'Original aging evidence mismatch';end if;
 select a.allocations into allocation from yw617_demo_private.dispute_line_allocations a where a.company_id=c and a.invoice_ref=p_invoice;
 return jsonb_build_object('state','private_receivable_review','company_id',c,'invoice_ref',p_invoice,'customer_ref',inv->>'customer_ref','gross_cents',gross,'outstanding_cents',outstanding,'disputed_cents',disputed,'undisputed_cents',outstanding-disputed,'as_of',age_row->>'as_of','due_on',inv->>'due_on','aging_bucket',age_row->>'aging_bucket','lines',lines,'disputes',disputes,'allocation',allocation,'tax_allocation_method','simulated_proportional_invoice_tax','dispute_reminder_suppressed',disputed>0,'posting_authorized',false,'external_actions_authorized',false,'reminder_delivery_allowed',false);
end $f$;
revoke all on function public.ywi_618_demo_receivables(text) from public,anon,authenticated,service_role;
grant execute on function public.ywi_618_demo_receivables(text) to authenticated;

create function public.ywi_618_allocate_demo_dispute(p_invoice text,p_allocations jsonb,p_confirm_simulation boolean)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c uuid:=yw617_demo_private.owner_guard(); review jsonb; item jsonb; cap bigint; amount bigint; total bigint:=0; normalized jsonb; old_row yw617_demo_private.dispute_line_allocations%rowtype; snapshot jsonb;
begin
 if p_confirm_simulation is distinct from true or jsonb_typeof(p_allocations) is distinct from 'array' or jsonb_array_length(p_allocations) not between 1 and 100 or octet_length(p_allocations::text)>20000 then raise exception 'Explicit simulated allocation required';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c::text,617));
 review:=public.ywi_618_demo_receivables(p_invoice);
 if review->>'state'<>'private_receivable_review' or (review->>'disputed_cents')::bigint<=0 then raise exception 'Open original dispute required';end if;
 if (select count(distinct x->>'line_ref') from jsonb_array_elements(p_allocations) x)<>jsonb_array_length(p_allocations) then raise exception 'Duplicate or missing invoice line';end if;
 for item in select value from jsonb_array_elements(p_allocations) loop
  if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'amount_cents','') !~ '^[0-9]{1,10}$' then raise exception 'Invalid allocation amount';end if;
  select (x->>'simulated_gross_cap_cents')::bigint into cap from jsonb_array_elements(review->'lines') x where x->>'line_ref'=item->>'line_ref';
  amount:=(item->>'amount_cents')::bigint;
  if not found or amount<=0 or amount>cap then raise exception 'Allocation exceeds original simulated line capacity';end if;
  total:=total+amount;
 end loop;
 if total<>(review->>'disputed_cents')::bigint then raise exception 'Allocation must equal original disputed amount';end if;
 select jsonb_agg(jsonb_build_object('line_ref',x->>'line_ref','amount_cents',(x->>'amount_cents')::bigint) order by x->>'line_ref') into normalized from jsonb_array_elements(p_allocations) x;
 snapshot:=review-'allocation';
 select * into old_row from yw617_demo_private.dispute_line_allocations where company_id=c and invoice_ref=p_invoice;
 if found then
  if old_row.source_snapshot is distinct from snapshot or old_row.allocations is distinct from normalized then raise exception 'Existing simulation allocation differs; explicit revision workflow required';end if;
  return jsonb_build_object('state','simulated_dispute_allocation','company_id',c,'invoice_ref',p_invoice,'allocations',normalized,'idempotent_replay',true,'posting_authorized',false,'external_actions_authorized',false);
 end if;
 insert into yw617_demo_private.dispute_line_allocations(company_id,invoice_ref,source_snapshot,allocations,recorded_by) values(c,p_invoice,snapshot,normalized,auth.uid());
 return jsonb_build_object('state','simulated_dispute_allocation','company_id',c,'invoice_ref',p_invoice,'allocations',normalized,'idempotent_replay',false,'posting_authorized',false,'external_actions_authorized',false);
end $f$;
revoke all on function public.ywi_618_allocate_demo_dispute(text,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ywi_618_allocate_demo_dispute(text,jsonb,boolean) to authenticated;
commit;
