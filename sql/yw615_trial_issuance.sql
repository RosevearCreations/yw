-- YW615 / YW618. Immutable trial copies only. No provider, customer or ledger calls.
create table yw_demo_927.issued (
 company_id uuid not null, job text not null, invoice text not null, snapshot jsonb not null,
 issued_at timestamptz not null default now(),primary key(company_id,job),unique(company_id,invoice),
 foreign key(company_id,job) references yw_demo_927.drafts(company_id,job));
revoke all on yw_demo_927.issued from public,anon,authenticated;

create function yw_demo_927.issue_trial(c uuid,j text,approved boolean)
returns jsonb language plpgsql set search_path='' as $$
declare d jsonb; src jsonb; receipt yw_demo_927.issued%rowtype;
begin
 if approved is not true then raise exception 'Explicit trial approval required';end if;
 d:=yw_demo_927.prepare(c,j,false);
 if d->'saved' is distinct from 'true'::jsonb then raise exception 'Saved eligible draft required';end if;
 src:=d-array['saved','simulated','collectible'];
 if exists(
  with expected as (select v->>'fixture_id' id,v->>'description' label,v->>'quantity' qty,v->>'unit_price_cad' price,v->>'line_total_cad' total from jsonb_array_elements(d->'lines') v),
  actual as (select body->>'work_order_line_ref' id,body->>'description' label,body->>'quantity' qty,body->>'unit_price_cad' price,body->>'line_subtotal_cad' total
   from yw_demo_927.records where company_id=c and kind='invoice_lines' and body->>'invoice_ref'=d->>'invoice')
  (select * from expected except all select * from actual) union all
  (select * from actual except all select * from expected)
 ) then raise exception 'Invoice line mismatch';end if;
 insert into yw_demo_927.issued(company_id,job,invoice,snapshot) values(c,j,d->>'invoice',src) on conflict do nothing;
 select * into strict receipt from yw_demo_927.issued where company_id=c and job=j;
 if receipt.snapshot is distinct from src then raise exception 'Trial source changed';end if;
 return jsonb_build_object('invoice',receipt.invoice,'issued_at',receipt.issued_at,'job',j);
end$$;
revoke all on function yw_demo_927.issue_trial(uuid,text,boolean) from public,anon,authenticated;

create function yw_demo_927.statement_for(c uuid,customer text)
returns jsonb language plpgsql stable set search_path='' as $$
declare s jsonb; result jsonb; ok boolean;
begin
 select body into strict s from yw_demo_927.records where company_id=c and kind='customer_account_statements'
 and body->>'customer_ref'=customer and body->'statement_delivery_allowed'='false';
 with entries as (
 select r.ref,r.body->>'due_on' due,(r.body->>'gross_total_cad')::numeric gross,(r.body->>'credit_total_cad')::numeric credit,
 (r.body->>'paid_cad')::numeric paid,(r.body->>'balance_cad')::numeric balance,(r.body->>'disputed_cad')::numeric held,
 coalesce(p.amount,0)/100.0 trial,i.issued_at,
 (select coalesce(sum((a.body->>'disputed_amount_cad')::numeric),0) from yw_demo_927.records a
 where a.company_id=c and a.kind='invoice_disputes' and a.body->>'invoice_ref'=r.ref and a.body->>'status'='open_fixture') disputes
 from yw_demo_927.records r left join yw_demo_927.sim_payments p on p.company_id=c and p.invoice=r.ref
 left join yw_demo_927.issued i on i.company_id=c and i.invoice=r.ref
 where r.company_id=c and r.kind='invoices' and r.body->>'customer_ref'=customer and r.body->'posting_allowed'='false')
 select jsonb_build_object('customer',customer,'as_of',s->>'as_of','gross',sum(gross),'credits',sum(credit),'paid',sum(paid),
 'original',sum(balance),'held',sum(held),'trial',sum(trial),'outstanding',sum(balance-trial),'available',sum(balance-trial-held),
 'unapplied',(s->>'unapplied_deposits_cad')::numeric,
 'entries',jsonb_agg(jsonb_build_object('invoice',ref,'due',due,'issued_at',issued_at,'held',held,'trial',trial,'remaining',balance-trial,'available',balance-trial-held) order by due,ref)),
 count(*)=(s->>'invoice_count')::int and sum(gross)=(s->>'gross_invoiced_cad')::numeric and sum(credit)=(s->>'credits_cad')::numeric
 and sum(paid)=(s->>'net_payments_cad')::numeric and sum(balance)=(s->>'outstanding_cad')::numeric
 and bool_and((gross-credit-paid=balance and held=disputes and trial>=0 and held>=0 and held+trial<=balance) is true)
 into result,ok from entries;
 if ok is not true then raise exception 'Statement reconciliation failed';end if;
 return result;
end$$;
revoke all on function yw_demo_927.statement_for(uuid,text) from public,anon,authenticated;

create function public.ywi_927_receivables(p_company uuid,p_customer text,p_issue_job text default null,p_approved boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb;
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 if p_issue_job is not null then
  if not exists(select from yw_demo_927.drafts where company_id=p_company and job=p_issue_job and snapshot->>'customer'=p_customer)
  then raise exception 'Original customer required';end if;
  receipt:=yw_demo_927.issue_trial(p_company,p_issue_job,p_approved);
 end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'receipt',receipt,'statement',yw_demo_927.statement_for(p_company,p_customer));
end$$;
revoke all on function public.ywi_927_receivables(uuid,text,text,boolean) from public,anon;
grant execute on function public.ywi_927_receivables(uuid,text,text,boolean) to authenticated;