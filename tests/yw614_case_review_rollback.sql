begin;
do $$
declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; k text; j text; n int:=0; a jsonb; cmd jsonb; op text; bad boolean;
begin
 if has_function_privilege('anon','public.ywi_927_case(uuid,text,jsonb)','execute') or has_function_privilege('authenticated','yw_demo_927.case_review(uuid,text,jsonb)','execute') or has_table_privilege('authenticated','yw_demo_927.case_history','insert') then raise exception 'Grants';end if;
 begin perform public.ywi_927_case(c,'RL-DEMO-INC-0001');raise exception 'No session';exception when insufficient_privilege then null;end;
 for k in select ref from yw_demo_927.records where kind='incident_scenarios' and company_id=c loop
  a:=yw_demo_927.case_review(c,k,null);
  if a->>'revision'<>'0' then raise exception 'Clean fixture required';end if;
  bad:=false;
  begin perform yw_demo_927.case_review(c,k,'{"revision":0,"step":"close"}');exception when raise_exception then bad:=sqlerrm='Invalid review step';end;
  if not bad then raise exception 'Closed too early';end if;
  foreach op in array array['investigate','assign','review','return','assign','review','close','reopen'] loop
   cmd:=jsonb_build_object('step',op,'revision',a->'revision');
   if op='assign' then cmd:=cmd||'{"measure":"site_review"}';end if;
   a:=yw_demo_927.case_review(c,k,cmd);
   if a->>'step'<>op or a->>'release'<>'false' or a->>'notify'<>'false' or a is distinct from yw_demo_927.case_review(c,k,null) then raise exception 'Bad case';end if;
   bad:=false;
   begin perform yw_demo_927.case_review(c,k,cmd);exception when raise_exception then bad:=sqlerrm='Reload case';end;
   if not bad then raise exception 'Replay';end if;
  end loop;
  n:=n+1;
 end loop;
 if n<>7 then raise exception 'Case coverage';end if;
 n:=0;
 for j in select body->>'work_order_ref' from yw_demo_927.records where company_id=c and kind='rework_records' loop
  if yw_demo_927.prepare(c,j,false)?'hold' then raise exception 'Expected eligible';end if;
  begin
   update yw_demo_927.records set body=body||'{"inspection_type":"completion"}' where company_id=c and kind='quality_inspections' and body->>'work_order_ref'=j and body->>'inspection_type'='reinspection';
   if not (yw_demo_927.prepare(c,j,true)?'hold') then raise exception 'Missing reinspection accepted';end if;
   raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null;end;
  update yw_demo_927.records set body=body||'{"signed_on":"2000-01-01"}' where company_id=c and kind='customer_signoffs' and body->>'work_order_ref'=j;
  if not (yw_demo_927.prepare(c,j,true)?'hold') then raise exception 'Premature signoff accepted';end if;
  n:=n+1;
 end loop;
 if n<>21 then raise exception 'Rework coverage';end if;
end$$;
rollback;