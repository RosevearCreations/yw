begin;
do $$
declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; j text; a jsonb; b jsonb; x jsonb; cmd jsonb; n int:=0; bad boolean;
begin
 if has_function_privilege('anon','public.ywi_927_job_review(uuid,text,jsonb)','execute') or has_function_privilege('authenticated','yw_demo_927.job_review(uuid,text,jsonb)','execute') or has_table_privilege('authenticated','yw_demo_927.time_reviews','insert') then raise exception 'Unexpected grants';end if;
 begin perform public.ywi_927_job_review(c,'RL-DEMO-WO-0001');raise exception 'Session required';exception when insufficient_privilege then null;end;
 for j in select ref from yw_demo_927.records where company_id=c and kind='work_orders' and body->>'status'='completed_fixture' loop
  a:=yw_demo_927.job_review(c,j);
  for x in select value from jsonb_array_elements(a->'staff') loop
   n:=n+1;
   if x->>'action'='propose' then raise exception 'Run on clean fixture only';end if;
   cmd:=jsonb_build_object('action','propose','sheet',x->>'ref','revision',x->'revision','minutes',coalesce((x->>'accepted')::int,(x->>'source_minutes')::int)-30,'reason','break');
   b:=yw_demo_927.job_review(c,j,cmd);
   if b->'labour'<>a->'labour' then raise exception 'Pending affects cost';end if;
   begin perform yw_demo_927.job_review(c,j,cmd);raise exception 'Stale replay';exception when serialization_failure then null;end;
   cmd:=jsonb_build_object('action','approve','sheet',x->>'ref','revision',(x->>'revision')::int+1);
   b:=yw_demo_927.job_review(c,j,cmd);
   if (b->>'labour')::numeric<>(a->>'labour')::numeric-(x->>'rate')::numeric/2 then raise exception 'Bad labour';end if;
   cmd:=jsonb_build_object('action','propose','sheet',x->>'ref','revision',(x->>'revision')::int+2,'minutes',x->'source_minutes','reason','restore');
   perform yw_demo_927.job_review(c,j,cmd);
   b:=yw_demo_927.job_review(c,j,jsonb_build_object('action','reject','sheet',x->>'ref','revision',(x->>'revision')::int+3));
   if b->'labour'=a->'labour' then raise exception 'Rejection removed correction';end if;
   perform yw_demo_927.job_review(c,j,cmd||jsonb_build_object('revision',(x->>'revision')::int+4));
   a:=yw_demo_927.job_review(c,j,jsonb_build_object('action','approve','sheet',x->>'ref','revision',(x->>'revision')::int+5));
  end loop;
 end loop;
 if n<>480 then raise exception 'Missing sheets';end if;
 begin perform yw_demo_927.job_review(c,'RL-DEMO-WO-0001','{"action":"propose","sheet":"RL-DEMO-TIME-0003","revision":0,"minutes":30,"reason":"break"}');raise exception 'Wrong job';exception when no_data_found then null;end;
end$$;
rollback;