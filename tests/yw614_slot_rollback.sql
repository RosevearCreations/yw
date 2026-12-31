begin;
do $$
declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; t record; r record; trial jsonb; n int:=0; total int:=0;
begin
 if has_function_privilege('anon','public.ywi_927_slot(uuid,text,timestamp,text)','execute') or has_function_privilege('authenticated','yw_demo_927.slot_check(uuid,text,timestamp,text)','execute') then raise exception 'Unexpected grant';end if;
 begin perform public.ywi_927_slot(c,'RL-DEMO-BKG-0001',localtimestamp);raise exception 'Session missing';exception when insufficient_privilege then null;end;
 for r in select ref,body from yw_demo_927.records where company_id=c and kind='bookings' loop
  trial:=yw_demo_927.slot_check(c,r.ref,(r.body->>'scheduled_start')::timestamp,null);
  if (trial->'holds'='[]'::jsonb) is distinct from (r.body->>'status'='confirmed') or trial->>'dispatch' is distinct from 'false' then raise exception 'Unexpected slot %',r.ref;end if;
  total:=total+1;
 end loop;
 for t in select a.ref,a.body->>'title' title,b.ref target,b.service,b.body
  from yw_demo_927.records a join yw_demo_927.records b on a.company_id=b.company_id and b.ref=a.body->>'target_fixture_ref'
  where a.company_id=c and a.kind='acceptance_cases' and a.body->>'title' in ('Crew scheduling conflict','Locked equipment','Disabled service entitlement') loop
  select ref,(body->>'scheduled_start')::timestamp st into strict r from yw_demo_927.records
   where kind='bookings' and company_id=c and service=t.service and body->>'status'='confirmed' order by ref limit 1;
  if t.title='Crew scheduling conflict' then
   trial:=yw_demo_927.slot_check(c,r.ref,(t.body->>'scheduled_start')::timestamp,null);
   if not (trial->'conflicts'?t.target and trial->'holds'?'Crew already assigned') then raise exception 'Missed conflict %',t.ref;end if;
   trial:=yw_demo_927.slot_check(c,r.ref,(t.body->>'scheduled_end')::timestamp,null);
   if trial->'conflicts'?t.target then raise exception 'End boundary %',t.ref;end if;
  elsif t.title='Locked equipment' then
   trial:=yw_demo_927.slot_check(c,r.ref,r.st,t.target);
   if not (trial->'holds'?'Equipment locked or unavailable') then raise exception 'Missed lockout %',t.ref;end if;
  else
   update yw_demo_927.services set enabled=false where company_id=c and service=t.service;
   trial:=yw_demo_927.slot_check(c,r.ref,r.st,null);
   if not (trial->'holds'?'Service disabled') then raise exception 'Missed entitlement %',t.ref;end if;
   update yw_demo_927.services set enabled=true where company_id=c and service=t.service;
  end if;
  n:=n+1;
 end loop;
 if total<>400 or n<>21 then raise exception 'Coverage % %',total,n;end if;
end$$;
rollback;