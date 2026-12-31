begin;
do $$
declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; wo record; d jsonb; a jsonb; n int:=0; held int:=0; denied boolean;
begin
 if has_function_privilege('anon','public.ywi_927_receivables(uuid,text,text,boolean)','execute') or has_table_privilege('authenticated','yw_demo_927.issued','insert')
 or has_function_privilege('authenticated','yw_demo_927.issue_trial(uuid,text,boolean)','execute') then raise exception 'Grants';end if;
 begin perform public.ywi_927_receivables(c,'RL-C001');raise exception 'Missing session';exception when insufficient_privilege then null;end;
 for wo in select ref from yw_demo_927.records where company_id=c and kind='work_orders' loop
  d:=yw_demo_927.prepare(c,wo.ref,true);
  if d?'hold' then
   denied:=false;
   begin perform yw_demo_927.issue_trial(c,wo.ref,true);exception when raise_exception then denied:=sqlerrm='Saved eligible draft required';end;
   if not denied then raise exception 'Unexpected issue';end if;
   held:=held+1;
  else
   a:=yw_demo_927.issue_trial(c,wo.ref,true);
   if a is distinct from yw_demo_927.issue_trial(c,wo.ref,true) or a->>'invoice' is distinct from d->>'invoice' then raise exception 'Replay mismatch';end if;
   n:=n+1;
  end if;
 end loop;
 if n<>240 or held<>60 or (select count(*) from yw_demo_927.issued)<>240 then raise exception 'Coverage';end if;
 if (select count(*) from yw_demo_927.records r cross join lateral jsonb_array_elements(yw_demo_927.statement_for(c,r.body->>'customer_ref')->'entries') e where r.kind='customer_account_statements' and r.company_id=c and e->>'issued_at' is not null)<>240 then raise exception 'Missing statement line';end if;
 denied:=false;
 begin perform yw_demo_927.issue_trial(c,'RL-DEMO-WO-0001',false);exception when raise_exception then denied:=sqlerrm='Explicit trial approval required';end;
 if not denied then raise exception 'Approval';end if;
 update yw_demo_927.records set body=body||'{"quantity":0}' where company_id=c and kind='invoice_lines' and ref='RL-DEMO-INVL-0001';
 denied:=false;
 begin perform yw_demo_927.issue_trial(c,'RL-DEMO-WO-0001',true);exception when raise_exception then denied:=sqlerrm='Invoice line mismatch';end;
 if not denied then raise exception 'Tampered invoice';end if;
end$$;
rollback;