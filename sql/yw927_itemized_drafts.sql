-- YW614/615/618. Isolated simulations only. No provider or ledger writes.
create index if not exists yw927_job_lookup on yw_demo_927.records(company_id,kind,(body->>'work_order_ref'));
create index if not exists yw927_quote_lookup on yw_demo_927.records(company_id,kind,(body->>'quotation_ref'));
create index if not exists yw927_invoice_lookup on yw_demo_927.records(company_id,kind,(body->>'invoice_ref'));
create table yw_demo_927.drafts(
 company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),
 job text not null, snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key(company_id,job));
revoke all on yw_demo_927.drafts from public,anon,authenticated;

create function yw_demo_927.prepare(c uuid,j text,save_draft boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare
 w jsonb; q jsonb; b jsonb; i jsonb; lines jsonb; extras numeric; sub numeric; tax numeric;
 held numeric; paid bigint; doc jsonb; stored jsonb; valid boolean; quoted jsonb; actual jsonb;
begin
 select body into w from yw_demo_927.records where company_id=c and kind='work_orders' and ref=j;
 if w is null then raise exception 'Unknown demo job';end if;
 if w->>'status' is distinct from 'completed_fixture' or w->>'completed_at' is null then
  return jsonb_build_object('hold','Complete the job before drafting an invoice.');
 end if;
 select body into b from yw_demo_927.records where company_id=c and kind='bookings' and ref=w->>'booking_ref';
 select body into q from yw_demo_927.records where company_id=c and kind='quotations' and ref=w->>'quotation_ref';
 if (b->>'status'='completed' and q->>'status'='accepted' and q->>'booking_ref'=b->>'fixture_id'
 and b->>'quotation_ref'=q->>'fixture_id' and b->>'zone_ref'=w->>'zone_ref'
 and b->>'customer_ref'=w->>'customer_ref' and q->>'customer_ref'=w->>'customer_ref'
 and b->>'property_ref'=w->>'property_ref' and q->>'property_ref'=w->>'property_ref'
 and q->>'service_key'=w->>'service_key' and b->>'service_key'=w->>'service_key'
 and exists(select from yw_demo_927.services where company_id=c and service=w->>'service_key' and enabled)) is not true then
 return jsonb_build_object('hold','Review the accepted quote, booking, service and property.');end if;
 if (select body->>'outcome' from yw_demo_927.records where company_id=c and kind='quality_inspections'
 and body->>'work_order_ref'=j order by (body->>'inspected_at')::timestamptz desc,ref desc limit 1) is distinct from 'pass_fixture'
 or exists(select from yw_demo_927.records where company_id=c and kind='rework_records' and body->>'work_order_ref'=j and body->>'status' is distinct from 'closed_fixture')
 or not exists(select from yw_demo_927.records where company_id=c and kind='customer_signoffs' and body->>'work_order_ref'=j and body->>'customer_ref'=w->>'customer_ref' and body->>'decision'='accepted_fixture')
 then return jsonb_build_object('hold','Review rework, inspection and customer signoff.');end if;
 select coalesce(sum((body->>'subtotal_cad')::numeric),0) into extras from yw_demo_927.records
 where company_id=c and kind='change_orders' and body->>'work_order_ref'=j and body->>'status'='approved_fixture' and body->>'approval_actor'='customer_simulated' and body->>'approved_on' is not null;
 select jsonb_agg(v order by v) into quoted from (select body-array['quotation_ref','fixture_id'] v from yw_demo_927.records
 where company_id=c and kind='quotation_lines' and body->>'quotation_ref'=q->>'fixture_id') t;
 select jsonb_agg(v order by v) filter(where v->>'line_type'<>'extra'),jsonb_agg(body order by ref),
 sum((v->>'line_total_cad')::numeric),bool_and(((v->>'quantity')::numeric>0 and (v->>'unit_price_cad')::numeric>=0 and
 round((v->>'quantity')::numeric*(v->>'unit_price_cad')::numeric,2)=(v->>'line_total_cad')::numeric) is true)
 and coalesce(sum((v->>'line_total_cad')::numeric) filter(where v->>'line_type'='extra'),0)=extras
 into actual,lines,sub,valid from (select ref,body,body-array['work_order_ref','fixture_id'] v from yw_demo_927.records
 where company_id=c and kind='work_order_lines' and body->>'work_order_ref'=j) t;
 tax:=round(sub*(q->>'tax_rate_fixture')::numeric,2);
 if (valid and actual=quoted and extras=(w->>'approved_extra_cad')::numeric and sub=(q->>'subtotal_cad')::numeric+extras
 and sub=(w->>'subtotal_cad')::numeric and tax=(w->>'tax_cad')::numeric and sub+tax=(w->>'total_cad')::numeric) is not true
 then return jsonb_build_object('hold','Reconcile quote lines, approved extras, tax and job totals.');end if;
 select body into strict i from yw_demo_927.records where company_id=c and kind='invoices' and body->>'work_order_ref'=j;
 select coalesce(sum((body->>'disputed_amount_cad')::numeric),0) into held from yw_demo_927.records
 where company_id=c and kind='invoice_disputes' and body->>'invoice_ref'=i->>'fixture_id' and body->>'status'='open_fixture';
 if (i->>'posting_allowed'='false' and i->>'customer_ref'=w->>'customer_ref' and (i->>'gross_total_cad')::numeric=sub+tax
 and (i->>'disputed_cad')::numeric=held and held between 0 and (i->>'balance_cad')::numeric
 and sub+tax-(i->>'credit_total_cad')::numeric-(i->>'paid_cad')::numeric=(i->>'balance_cad')::numeric) is not true
 then return jsonb_build_object('hold','Reconcile original invoice and disputed amount.');end if;
 doc:=jsonb_build_object('job',j,'booking',w->>'booking_ref','quote',w->>'quotation_ref','property',w->>'property_ref',
 'zone',w->>'zone_ref','customer',w->>'customer_ref','invoice',i->>'fixture_id','lines',lines,'extras',extras,'subtotal',sub,'tax',tax,'gross',sub+tax,
 'balance',(i->>'balance_cad')::numeric,'held',held,'credit',(i->>'credit_total_cad')::numeric,'paid',(i->>'paid_cad')::numeric);
 if save_draft then
  insert into yw_demo_927.drafts(company_id,job,snapshot) values(c,j,doc) on conflict do nothing;
 end if;
 select snapshot into stored from yw_demo_927.drafts where company_id=c and job=j;
 if stored is not null and stored<>doc then raise exception 'Saved draft differs from source';end if;
 select amount into paid from yw_demo_927.sim_payments where company_id=c and invoice=i->>'fixture_id';
 return doc||jsonb_build_object('saved',stored is not null,'simulated',coalesce(paid,0)/100.0,'collectible',(i->>'balance_cad')::numeric-held-coalesce(paid,0)/100.0);
end$$;
revoke all on function yw_demo_927.prepare(uuid,text,boolean) from public,anon,authenticated;
create function public.ywi_927_draft(p_company uuid,p_job text,p_save boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'draft',yw_demo_927.prepare(p_company,p_job,p_save));
end$$;
revoke all on function public.ywi_927_draft(uuid,text,boolean) from public,anon;
grant execute on function public.ywi_927_draft(uuid,text,boolean) to authenticated;