-- YW613 and YW619. Synthetic time review only. Immutable source hours and pay rates.
create table yw_demo_927.time_reviews(
 company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),
 sheet text not null, revision int not null check(revision>0),
 action text not null check(action in ('propose','approve','reject')),
 minutes int not null check(minutes between 1 and 1440),
 reason text not null check(reason in ('break','late_start','early_finish','extra_time','restore')),
 recorded_at timestamptz not null default clock_timestamp(),
 primary key(company_id,sheet,revision));
revoke all on yw_demo_927.time_reviews from public,anon,authenticated;

create function yw_demo_927.job_review(c uuid,j text,cmd jsonb default null)
returns jsonb language plpgsql set search_path='' as $$
declare p jsonb; original numeric; revised numeric; material numeric; revenue numeric; staff jsonb; ok boolean;
 t text:=cmd->>'sheet'; op text:=cmd->>'action'; old yw_demo_927.time_reviews%rowtype; v int; mins int; why text; base int; current_mins int;
begin
 select body into strict p from yw_demo_927.records where company_id=c and kind='job_profitability' and body->>'work_order_ref'=j and body->'synthetic'='true';
 if not exists(select from yw_demo_927.records where company_id=c and kind='work_orders' and ref=j and body->>'status'='completed_fixture' and body->'field_release_authorized'='false') then raise exception 'Completed demonstration job required';end if;
 if cmd is not null then
  if jsonb_typeof(cmd)<>'object' or octet_length(cmd::text)>400 or cmd-array['sheet','action','revision','minutes','reason']<>'{}' or op is null then raise exception 'Invalid correction';end if;
  perform pg_advisory_xact_lock(hashtextextended(j,613));
  select (body->>'hours')::numeric*60 into strict base from yw_demo_927.records where company_id=c and kind='timesheets' and ref=t
    and body->>'work_order_ref'=j and body->'payroll_posted'='false' and body->>'status'='approved_fixture';
  select * into old from yw_demo_927.time_reviews where company_id=c and sheet=t order by revision desc limit 1;
  v:=coalesce(old.revision,0);
  if cmd->'revision' is distinct from to_jsonb(v) then raise exception 'Stale time review' using errcode='40001';end if;
  if op='propose' then
   if old.action='propose' or (cmd->>'minutes' ~ '^[1-9][0-9]{0,3}$' and jsonb_typeof(cmd->'minutes')='number') is not true then raise exception 'Invalid proposal';end if;
   mins:=(cmd->>'minutes')::int;why:=cmd->>'reason';
   select minutes into current_mins from yw_demo_927.time_reviews where company_id=c and sheet=t and action='approve' order by revision desc limit 1;
   current_mins:=coalesce(current_mins,base);
   if mins=current_mins or not (why='restore' and mins=base or why='extra_time' and mins>current_mins or why in ('break','late_start','early_finish') and mins<current_mins) then raise exception 'Check duration and reason';end if;
  elsif op in ('approve','reject') and old.action='propose' and not (cmd ?| array['minutes','reason']) then
   mins:=old.minutes;why:=old.reason;
  else raise exception 'Pending proposal required';end if;
  insert into yw_demo_927.time_reviews(company_id,sheet,revision,action,minutes,reason) values(c,t,v+1,op,mins,why);
 end if;
 with hours as (
 select s.ref,s.body->>'employee_ref' employee,e.body->>'display_name' employee_name,(s.body->>'hours')::numeric*60 source_minutes,
 (e.body->>'hourly_cost_cad')::numeric rate,latest.action,latest.reason,latest.minutes requested,coalesce(latest.revision,0) revision,approved.minutes accepted,
 s.body->'payroll_posted'='false' and s.body->>'status'='approved_fixture' and e.body->'synthetic'='true' and e.body->>'service_key'=p->>'service_key' valid
 from yw_demo_927.records s left join yw_demo_927.records e on e.company_id=c and e.kind='employees' and e.ref=s.body->>'employee_ref'
 left join lateral (select * from yw_demo_927.time_reviews where company_id=c and sheet=s.ref order by revision desc limit 1) latest on true
 left join lateral (select minutes from yw_demo_927.time_reviews where company_id=c and sheet=s.ref and action='approve' order by revision desc limit 1) approved on true
 where s.company_id=c and s.kind='timesheets' and s.body->>'work_order_ref'=j)
 select jsonb_agg(to_jsonb(h) order by ref),sum(round(rate*source_minutes/60,2)),sum(round(rate*coalesce(accepted,source_minutes)/60,2)),
 bool_and((valid and rate>=0 and source_minutes>0) is true) into staff,original,revised,ok from hours h;
 select sum((body->>'total_cost_cad')::numeric) into material from yw_demo_927.records where company_id=c and kind='material_issues' and body->>'work_order_ref'=j and body->'stock_posting'='false';
 revenue:=(p->>'revenue_net_tax_cad')::numeric;
 if (ok and original=(p->>'direct_labour_cad')::numeric and material=(p->>'direct_material_cad')::numeric
 and revenue-material-original=(p->>'contribution_before_overhead_cad')::numeric) is not true then raise exception 'Original costs do not reconcile';end if;
 return jsonb_build_object('job',j,'staff',staff,'original',original,'labour',revised,'materials',material,'revenue',revenue,'contribution',revenue-material-revised,'variance',revised-original);
end$$;
revoke all on function yw_demo_927.job_review(uuid,text,jsonb) from public,anon,authenticated;
create function public.ywi_927_job_review(p_company uuid,p_job text,p_command jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'review',yw_demo_927.job_review(p_company,p_job,p_command));
end$$;
revoke all on function public.ywi_927_job_review(uuid,text,jsonb) from public,anon;
grant execute on function public.ywi_927_job_review(uuid,text,jsonb) to authenticated;