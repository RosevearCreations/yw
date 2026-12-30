-- Run only as a database maintainer. Results are raised on failure. Never commit fixture edits.
begin;
do $$
declare
 c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; k text; id text; v int; t record; n int:=0;
 z jsonb; issue jsonb; cmd jsonb; expected text; caught text; bad boolean;
begin
 for t in select ref,body from yw_demo_927.records where company_id=c and kind='billing_acceptance_cases' order by ref loop
  k:=coalesce(t.body->>'contract_ref','RL-BILL-V2-CON-001');
  z:=yw_demo_927.contract_step(c,k,null,null);
  v:=(z->>'revision')::int;
  z:=yw_demo_927.contract_step(c,k,v,'{"action":"reset"}');v:=v+1;
  id:=z#>>'{state,rows,0,id}';
  if id is null then raise exception 'Missing source %',t.ref;end if;
  issue:=jsonb_build_object('action','issue','id',id);
  cmd:=issue;
  case t.body->>'title'
   when 'balanced allocation' then
    if exists(select from jsonb_array_elements(z#>'{state,rows}') x where x?'invoice' or x->>'state'<>'pending') then raise exception 'Not draft';end if;
   when 'allocation exceeds contract','duplicate milestone date','tax rounding' then
    caught:=null;
    begin
     if t.body->>'title'='allocation exceeds contract' then
      update yw_demo_927.records set body=jsonb_set(body,'{contract_subtotal_cents}',to_jsonb((body->>'contract_subtotal_cents')::bigint-1))
       where company_id=c and kind='supplemental_contracts' and ref=k;
     elsif t.body->>'title'='duplicate milestone date' then
      update yw_demo_927.records set body=jsonb_set(body,'{due_on}',z#>'{state,rows,0,date}') where company_id=c and kind='progress_billing_milestones' and ref=z#>>'{state,rows,1,id}';
     else
      update yw_demo_927.records set body=body||jsonb_build_object('tax_cents_fixture',(body->>'tax_cents_fixture')::bigint+1,'gross_cents',(body->>'gross_cents')::bigint+1)
       where company_id=c and kind='progress_billing_milestones' and ref=id;
     end if;
     perform yw_demo_927.contract_step(c,k,v,issue||'{"action":"approve"}');
    exception when raise_exception then caught:=sqlerrm;end;
    if caught is distinct from 'Invalid installment schedule' then raise exception 'Bad schedule accepted %',t.ref;end if;
   when 'duplicate billing event','partial deposit','refund after settlement' then
    perform yw_demo_927.contract_step(c,k,v,issue||'{"action":"approve"}');v:=v+1;
    z:=yw_demo_927.contract_step(c,k,v,issue);
    if z is distinct from yw_demo_927.contract_step(c,k,v,issue) or z#>>'{state,rows,0,invoice}' is distinct from 'TRIAL-'||id then raise exception 'Duplicate issue';end if;
    v:=v+1;
    if t.body->>'title'<>'duplicate billing event' then
     cmd:=issue||'{"action":"deposit","arg":{"approved":true,"amount":501,"available":500}}';
     bad:=false;
     begin perform yw_demo_927.contract_step(c,k,v,cmd);exception when raise_exception then bad:=sqlerrm='Invalid deposit';end;
     if not bad then raise exception 'Excess allowed';end if;
     z:=yw_demo_927.contract_step(c,k,v,jsonb_set(cmd,'{arg,amount}','400'));v:=v+1;
     if z#>>'{state,rows,0,applied}' is distinct from '400' then raise exception 'Deposit';end if;
     if t.body->>'title'='refund after settlement' then
      z:=yw_demo_927.contract_step(c,k,v,jsonb_build_object('action','refund','id',id,'arg',jsonb_build_object('source','TRIAL-PAY-'||id,'amount',400)));
      if z#>>'{state,rows,0,credit}' is distinct from 'TRIAL-CREDIT-TRIAL-PAY-'||id or z#>>'{state,rows,0,refunded}' is distinct from '400' then raise exception 'Refund';end if;
     end if;
    end if;
   when 'unapproved work','deferred or cancelled milestone' then
    if t.body->>'title'<>'unapproved work' then
     perform yw_demo_927.contract_step(c,k,v,issue||'{"action":"defer"}');v:=v+1;
    end if;
    bad:=false;
    begin perform yw_demo_927.contract_step(c,k,v,issue);exception when raise_exception then bad:=sqlerrm='Invalid transition';end;
    if not bad then raise exception 'Unapproved issuance';end if;
    if t.body->>'title'<>'unapproved work' then
     perform yw_demo_927.contract_step(c,k,v,issue||'{"action":"stop"}');v:=v+1;
     bad:=false;
     begin perform yw_demo_927.contract_step(c,k,v,issue);exception when raise_exception then bad:=sqlerrm='Closed installment';end;
     if not bad then raise exception 'Cancelled issuance';end if;
    end if;
   when 'foreign tenant' then
    begin perform public.ywi_927_contract('00000000-0000-0000-0000-000000000000',k);raise exception 'Foreign read';exception when insufficient_privilege then null;end;
    begin perform public.ywi_927_contract('00000000-0000-0000-0000-000000000000',k,v,issue);raise exception 'Foreign write';exception when insufficient_privilege then null;end;
   when 'renewal' then
    cmd:='{"action":"renew","arg":{"start":"2035-01-01","end":"2035-12-31","approved":false}}';
    bad:=false;
    begin perform yw_demo_927.contract_step(c,k,v,cmd);exception when raise_exception then bad:=sqlerrm='Invalid renewal';end;
    if not bad then raise exception 'Unapproved renewal';end if;
    z:=yw_demo_927.contract_step(c,k,v,jsonb_set(cmd,'{arg,approved}','true'));
    if z#>>'{state,term,start}' is distinct from '2035-01-01' then raise exception 'Term';end if;
   else raise exception 'Unmapped case %',t.ref;
  end case;
  n:=n+1;
 end loop;
 if n<>41 then raise exception 'Case coverage %',n;end if;
end$$;
rollback;