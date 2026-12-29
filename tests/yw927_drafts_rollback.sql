-- Run as database maintainer. All test writes roll back.
begin;
do $$
declare
 c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; j text:='RL-DEMO-WO-0018';
 d jsonb; n int; r record;
begin
 begin
  perform public.ywi_927_draft(c,j,true);
  raise exception 'Unexpected access';
 exception when insufficient_privilege then null;end;
 if has_function_privilege('authenticated','yw_demo_927.prepare(uuid,text,boolean)','execute')
 or has_table_privilege('authenticated','yw_demo_927.drafts','insert')
 or has_function_privilege('anon','public.ywi_927_draft(uuid,text,boolean)','execute') then raise exception 'Unexpected grants';end if;
 for r in select ref,body from yw_demo_927.records where kind='work_orders' and company_id=c loop
  d:=yw_demo_927.prepare(c,r.ref,true);
  if (r.body->>'status'='completed_fixture') is distinct from (d->>'saved'='true' is true) then raise exception 'Job mismatch %',r.ref;end if;
  if d is distinct from yw_demo_927.prepare(c,r.ref,true) then raise exception 'Duplicate save %',r.ref;end if;
 end loop;
 select count(*) into n from yw_demo_927.drafts where company_id=c;
 if n<>240 then raise exception 'Unexpected draft count %',n;end if;
 if (yw_demo_927.prepare(c,'RL-DEMO-WO-0003')->>'collectible')::numeric is distinct from 525.45
 and not exists(select from yw_demo_927.sim_payments where invoice='RL-DEMO-INV-0003') then raise exception 'Dispute mismatch';end if;
 update yw_demo_927.records set body=body||'{"status":"pending"}' where kind='change_orders' and body->>'work_order_ref'=j;
 if not (yw_demo_927.prepare(c,j,true)?'hold') then raise exception 'Pending extra accepted';end if;
 update yw_demo_927.records set body=body||'{"quantity":0}' where kind='work_order_lines' and ref='RL-DEMO-WOL-0001';
 if not (yw_demo_927.prepare(c,'RL-DEMO-WO-0001',true)?'hold') then raise exception 'Bad quantity accepted';end if;
 update yw_demo_927.records set body=body||'{"outcome":"rework_required"}' where kind='quality_inspections' and ref='RL-DEMO-QC-0028';
 if not (yw_demo_927.prepare(c,'RL-DEMO-WO-0033',true)?'hold') then raise exception 'Rework accepted';end if;
end$$;
rollback;