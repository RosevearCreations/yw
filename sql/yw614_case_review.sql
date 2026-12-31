CREATE OR REPLACE FUNCTION yw_demo_927.prepare(c uuid, j text, save_draft boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 if exists(
  select from yw_demo_927.records failed where failed.company_id=c and failed.kind='quality_inspections'
   and failed.body->>'work_order_ref'=j and failed.body->>'outcome'='rework_required' and not exists(
    select from yw_demo_927.records repair join yw_demo_927.records passed on passed.company_id=c and passed.kind='quality_inspections'
     and passed.body->>'work_order_ref'=j and passed.body->>'inspection_type'='reinspection' and passed.body->>'outcome'='pass_fixture'
     and (passed.body->>'inspected_at')::timestamp>(failed.body->>'inspected_at')::timestamp
     and (passed.body->>'inspected_at')::date>=(repair.body->>'completed_on')::date
    join yw_demo_927.records signed on signed.company_id=c and signed.kind='customer_signoffs'
     and signed.body->>'work_order_ref'=j and signed.body->>'customer_ref'=w->>'customer_ref'
     and signed.body->>'decision'='accepted_fixture' and (signed.body->>'signed_on')::date>=(passed.body->>'inspected_at')::date
    where repair.company_id=c and repair.kind='rework_records' and repair.body->>'inspection_ref'=failed.ref
     and repair.body->>'work_order_ref'=j and repair.body->>'status'='closed_fixture'
     and (repair.body->>'completed_on')::date>=(repair.body->>'requested_on')::date
  )) then return jsonb_build_object('hold','A linked closed repair, later passing reinspection and subsequent signoff are required.');end if;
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
end$function$; 
create table yw_demo_927.case_history(
 company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),
 incident text not null, revision int not null check(revision>0), step text not null check(step in ('investigate','assign','review','return','close','reopen')),
 measure text check(measure in ('briefing','equipment_review','site_review')), recorded_at timestamptz not null default clock_timestamp(),
 primary key(company_id,incident,revision));
revoke all on yw_demo_927.case_history from public,anon,authenticated;

create function yw_demo_927.case_review(c uuid,k text,cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare prev yw_demo_927.case_history%rowtype; v int; stage text; op text:=cmd->>'step'; m text; lead text; hist jsonb;
begin
 select cm.body->>'employee_ref' into strict lead from yw_demo_927.records i
 join yw_demo_927.records cm on cm.company_id=c and cm.kind='crew_memberships' and cm.body->>'crew_ref'=i.body->>'crew_ref'
 and cm.body->>'membership_role'='lead' and cm.body->>'status'='active_fixture'
 join yw_demo_927.records emp on emp.company_id=c and emp.kind='employees' and emp.ref=cm.body->>'employee_ref' and emp.body->>'status'='active_fixture'
 where i.company_id=c and i.kind='incident_scenarios' and i.ref=k and i.body->>'incident_type'='near_miss_simulated' and i.body->'synthetic'='true';
 perform pg_advisory_xact_lock(hashtextextended(k,614));
 select * into prev from yw_demo_927.case_history where company_id=c and incident=k order by revision desc limit 1;
 v:=coalesce(prev.revision,0);stage:=coalesce(prev.step,'reported');m:=prev.measure;
 if cmd is not null then
  if jsonb_typeof(cmd)<>'object' or cmd-array['revision','step','measure']<>'{}' or cmd->'revision' is distinct from to_jsonb(v) then raise exception 'Reload case';end if;
  if not coalesce((op='investigate' and stage in ('reported','reopen')) or (op='assign' and stage in ('investigate','return'))
   or (op='review' and stage='assign') or (op in ('return','close') and stage='review') or (op='reopen' and stage='close'),false)
   then raise exception 'Invalid review step';end if;
  if op='assign' then m:=cmd->>'measure';if m is null then raise exception 'Select a corrective action';end if;
  elsif cmd?'measure' then raise exception 'Assignment only';
  elsif op='reopen' then m:=null;end if;
  stage:=op;v:=v+1;
  insert into yw_demo_927.case_history(company_id,incident,revision,step,measure) values(c,k,v,stage,m);
 end if;
 select jsonb_agg(jsonb_build_object('step',step,'measure',measure,'revision',revision,'at',recorded_at) order by revision desc)
 into hist from yw_demo_927.case_history where company_id=c and incident=k and revision>v-20;
 return jsonb_build_object('incident',k,'lead',lead,'step',stage,'revision',v,'measure',m,'history',coalesce(hist,'[]'),'notify',false,'release',false);
end$$;
revoke all on function yw_demo_927.case_review(uuid,text,jsonb) from public,anon,authenticated;
create function public.ywi_927_case(p_company uuid,p_incident text,p_command jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'review',yw_demo_927.case_review(p_company,p_incident,p_command));
end$$;
revoke all on function public.ywi_927_case(uuid,text,jsonb) from public,anon;
grant execute on function public.ywi_927_case(uuid,text,jsonb) to authenticated;