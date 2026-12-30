begin;
do $$
declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; k text; id text; data jsonb; cmd jsonb; v int; n int:=0; jobs int:=0; a jsonb; bad boolean;
begin
 if has_function_privilege('anon','public.ywi_927_contract(uuid,text,int,jsonb)','execute') or has_function_privilege('authenticated','yw_demo_927.contract_step(uuid,text,int,jsonb)','execute') or has_table_privilege('authenticated','yw_demo_927.contract_events','insert') then raise exception 'grants';end if;
 begin perform public.ywi_927_contract(c,'RL-BILL-V2-CON-001');raise exception 'no session';exception when insufficient_privilege then null;end;
 for k in select ref from yw_demo_927.records where kind in ('supplemental_contracts','recurring_contracts') and company_id=c loop
  n:=n+1;
  data:=yw_demo_927.contract_step(c,k,null,null);
  v:=(data->>'revision')::int;
  data:=yw_demo_927.contract_step(c,k,v,'{"action":"reset"}');v:=v+1;
  for id in select x->>'id' from jsonb_array_elements(data->'state'->'rows') x loop
   jobs:=jobs+1;
   foreach a in array array['{"action":"issue"}'::jsonb,'{"action":"defer"}','{"action":"approve"}'] loop
    bad:=false;
    begin perform yw_demo_927.contract_step(c,k,v,a||jsonb_build_object('id',id));exception when raise_exception then bad:=true;end;
    if bad is distinct from (a->>'action'<>'defer') then raise exception 'hold check';end if;
    if not bad then v:=v+1;end if;
   end loop;
   data:=yw_demo_927.contract_step(c,k,v,'{"action":"reset"}');v:=v+1;
   foreach a in array array['{"action":"approve"}'::jsonb,'{"action":"issue"}','{"action":"deposit","arg":{"approved":true,"available":500,"amount":400}}',
    jsonb_build_object('action','refund','arg',jsonb_build_object('source','TRIAL-PAY-'||id,'amount',100))] loop
    cmd:=a||jsonb_build_object('id',id);
    data:=yw_demo_927.contract_step(c,k,v,cmd);
    if data is distinct from yw_demo_927.contract_step(c,k,v,cmd) or data is distinct from yw_demo_927.contract_step(c,k,null,null) then raise exception 'replay';end if;
    v:=v+1;
   end loop;
   if not exists(select from jsonb_array_elements(data->'state'->'rows') x where x->>'id'=id and x->>'refunded'='100' and x->>'applied'='400') then raise exception 'balance';end if;
   bad:=false;
   begin perform yw_demo_927.contract_step(c,k,v,jsonb_set(cmd,'{arg,amount}','301'));exception when raise_exception then bad:=true;end;
   if not bad then raise exception 'excess refund';end if;
  end loop;
  data:=yw_demo_927.contract_step(c,k,v,'{"action":"renew","arg":{"approved":true,"start":"2035-01-01","end":"2035-12-31"}}');v:=v+1;
  begin perform yw_demo_927.contract_step(c,k,v-1,'{"action":"cancel"}');raise exception 'stale';exception when serialization_failure then null;end;
  data:=yw_demo_927.contract_step(c,k,v,'{"action":"cancel"}');
  if data->'state'->>'status' is distinct from 'cancelled' then raise exception 'cancel';end if;
 end loop;
 if n<>64 or jobs<>26 then raise exception 'coverage';end if;
end$$;
rollback;