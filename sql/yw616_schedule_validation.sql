create or replace function yw_demo_927.contract_step(c uuid,k text,expected int,cmd jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
 agreement jsonb; original jsonb; state jsonb; previous jsonb; r jsonb; rev int; pos int;
 op text:=cmd->>'action'; id text:=cmd->>'id'; a jsonb:=cmd->'arg'; amt bigint; d date; hist jsonb;
begin
 select body into strict agreement from yw_demo_927.records where company_id=c and ref=k
 and kind in ('recurring_contracts','supplemental_contracts') and body->>'synthetic'='true' and body->>'auto_renew'='false';
 perform pg_advisory_xact_lock(hashtextextended(k,616));
 select coalesce(jsonb_agg(jsonb_build_object('id',ref,'date',body->>'due_on','gross',body->'gross_cents',
 'state','pending','applied',0,'refunded',0) order by ref),'[]') into original
 from yw_demo_927.records where company_id=c and kind='progress_billing_milestones' and body->>'contract_ref'=k;
 if agreement->>'billing_model' in ('seasonal_fixed','milestone') then
  if (agreement->>'currency'='CAD' and agreement->>'status'='draft_fixture' and agreement->'posting_allowed'='false'
   and agreement->'automatic_charge'='false' and agreement->'external_actions_allowed'='false'
   and (select count(*) between 1 and 24 and count(distinct body->>'due_on')=count(*)
    and sum((body->>'subtotal_cents')::bigint)=(agreement->>'contract_subtotal_cents')::bigint
    and bool_and((body->'synthetic'='true' and body->'approval_required'='true' and body->'posting_allowed'='false'
     and body->'external_actions_allowed'='false' and body->>'invoice_state'='not_issued'
     and (body->>'due_on')::date between (agreement->>'contract_start')::date and (agreement->>'contract_end')::date
     and body->>'billing_trigger'=case when agreement->>'billing_model'='milestone' then 'approved_milestone' else 'approved_period' end
     and (body->>'subtotal_cents')::bigint>0 and (body->>'tax_cents_fixture')::bigint=round((body->>'subtotal_cents')::numeric*0.13)
     and (body->>'gross_cents')::bigint=(body->>'subtotal_cents')::bigint+(body->>'tax_cents_fixture')::bigint) is true)
    from yw_demo_927.records where company_id=c and kind='progress_billing_milestones' and body->>'contract_ref'=k)) is not true
   then raise exception 'Invalid installment schedule';end if;
 elsif (agreement->>'billing_model' in ('per_event','per_visit') and agreement->>'status'='active_fixture' and agreement->'external_notice_allowed'='false' and original='[]') is not true
 then raise exception 'Invalid recurring agreement';end if;
 select revision,snapshot,command into rev,state,previous from yw_demo_927.contract_events
 where company_id=c and contract=k order by revision desc limit 1;
 rev:=coalesce(rev,0);
 if state is null or op='reset' then state:=jsonb_build_object('status','active','term',null,'rows',original);end if;
 if cmd is not null then
  if expected is null or expected<0 or jsonb_typeof(cmd)<>'object' or octet_length(cmd::text)>512 or op is null
   or cmd-array['action','id','arg']<>'{}' or (cmd?'arg' and jsonb_typeof(a)<>'object')
   or (op in ('reset','renew','cancel') and cmd?'id') then raise exception 'Invalid request';end if;
  if expected<>rev then
   if expected=rev-1 and cmd=previous then cmd:=null;
   else raise exception 'Reload latest revision' using errcode='40001';end if;
  end if;
 end if;
 if cmd is not null then
  if op='reset' then null;
  elsif state->>'status'<>'active' then raise exception 'Closed agreement';
  elsif op='renew' then
   if (state->'term'='null' and a->'approved'='true' and a->>'start' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and a->>'end' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (a->>'start')::date>(agreement->>'contract_end')::date
    and (a->>'end')::date>(a->>'start')::date) is not true then raise exception 'Invalid renewal';end if;
   state:=state||jsonb_build_object('term',a-'approved');
  elsif op='cancel' then
   state:=jsonb_build_object('status','cancelled','term',null,'rows',coalesce((select jsonb_agg(case when x?'invoice' then x else x||'{"state":"cancelled"}' end order by n) from jsonb_array_elements(state->'rows') with ordinality t(x,n)),'[]'));
  else
   select x,n-1 into strict r,pos from jsonb_array_elements(state->'rows') with ordinality t(x,n) where x->>'id'=id;
   if op in ('deposit','refund') then
    if (r?'invoice' and jsonb_typeof(a->'amount')='number' and a->>'amount' ~ '^[1-9][0-9]{0,9}$') is not true then raise exception 'Invalid amount';end if;
    amt:=(a->>'amount')::bigint;
    if op='deposit' then
     if (not (r?'transaction') and a->'approved'='true' and jsonb_typeof(a->'available')='number'
      and a->>'available' ~ '^[1-9][0-9]{0,9}$' and amt<=(a->>'available')::bigint and amt<=(r->>'gross')::bigint) is not true then raise exception 'Invalid deposit';end if;
     r:=r||jsonb_build_object('applied',amt,'transaction','TRIAL-PAY-'||id);
    else
     if (a->>'source'=r->>'transaction' and amt<=(r->>'applied')::bigint-(r->>'refunded')::bigint) is not true then raise exception 'Invalid refund';end if;
     r:=r||jsonb_build_object('refunded',amt+(r->>'refunded')::bigint,'credit','TRIAL-CREDIT-'||(r->>'transaction'));
    end if;
   elsif r?'invoice' or r->>'state'='cancelled' then raise exception 'Closed installment';
   elsif op='defer' then r:=r||'{"state":"deferred"}';
   elsif op='stop' then r:=r||'{"state":"cancelled"}';
   elsif op='reschedule' and r->>'state'='deferred' then
    d:=(a->>'date')::date;
    if (a->'approved'='true' and d::text=a->>'date' and d between (agreement->>'contract_start')::date and (agreement->>'contract_end')::date
     and not exists(select from jsonb_array_elements(state->'rows') x where x->>'date'=d::text)) is not true then raise exception 'Invalid date';end if;
    r:=r||jsonb_build_object('date',d,'state','pending');
   elsif op='approve' and r->>'state'='pending' then r:=r||'{"state":"approved"}';
   elsif op='issue' and r->>'state'='approved' then r:=r||jsonb_build_object('state','issued','invoice','TRIAL-'||id);
   else raise exception 'Invalid transition';end if;
   state:=jsonb_set(state,array['rows',pos::text],r);
  end if;
  rev:=rev+1;
  insert into yw_demo_927.contract_events(company_id,contract,revision,command,snapshot) values(c,k,rev,cmd,state);
 end if;
 select jsonb_agg(jsonb_build_object('revision',revision,'action',command->>'action','id',command->>'id','amount',command->'arg'->'amount','at',created_at) order by revision desc)
 into hist from yw_demo_927.contract_events where company_id=c and contract=k and revision>rev-20;
 return jsonb_build_object('contract',k,'revision',rev,'state',state,'history',coalesce(hist,'[]'));
end$$;
revoke all on function yw_demo_927.contract_step(uuid,text,int,jsonb) from public,anon,authenticated;
