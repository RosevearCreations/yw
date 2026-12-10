begin;
-- Existing agreements have no company_id. Require an original, exclusive company
-- estimate and property relationship, not a global agreement/employee directory.
create function public.ywi_616_owner_contract_preview(p_company uuid,p_agreement uuid default null,p_after uuid default null,p_from date default current_date,p_to date default current_date+30,p_plan jsonb default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); g public.recurring_service_agreements%rowtype; estimate_row public.estimates%rowtype; roster jsonb; cursor_id uuid; visits jsonb; invoices jsonb; documents jsonb; deposits jsonb; preview jsonb:=null; target bigint; total bigint; n int; valid int; distinct_dates int;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor company owner session required' using errcode='42501';end if;
 if p_agreement is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into roster from (
  select r.id,r.agreement_code,r.service_name,r.agreement_status,r.billing_method from public.recurring_service_agreements r
  join public.estimates e on e.id=r.estimate_id and e.company_id=p_company and e.client_id=r.client_id and e.client_site_id=r.client_site_id
  join public.client_sites s on s.id=r.client_site_id and s.client_id=r.client_id and s.is_active
  where yw602_private.dispatch_site_owned_608(p_company,r.client_site_id) and (p_after is null or r.id>p_after) order by r.id limit 101) x;
  if jsonb_array_length(roster)>100 then roster:=roster-100;cursor_id:=(roster->99->>'id')::uuid;end if;
  return jsonb_build_object('state','choose_agreement','company_id',p_company,'agreements',roster,'next_cursor',cursor_id,'posting_authorized',false,'external_actions_authorized',false);
 end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>62 then raise exception 'Choose a preview range of at most 63 days';end if;
 select r.* into g from public.recurring_service_agreements r join public.estimates e on e.id=r.estimate_id and e.company_id=p_company and e.client_id=r.client_id and e.client_site_id=r.client_site_id
 join public.client_sites s on s.id=r.client_site_id and s.client_id=r.client_id and s.is_active where r.id=p_agreement and yw602_private.dispatch_site_owned_608(p_company,r.client_site_id);
 if not found then raise exception 'Original company agreement and estimate required' using errcode='42501';end if;
 select * into estimate_row from public.estimates where id=g.estimate_id;
 -- Apply original recurrence rules only for this agreement. Explicit holds,
 -- delays and cancelled visits remain visible; none becomes a billable release.
 with base as (
 select d::date original_date from generate_series(p_from,p_to,interval '1 day') d
 where g.agreement_status in ('active','paused') and g.start_date is not null and d::date>=g.start_date and (g.open_end_date or g.end_date is null or d::date<=g.end_date)
 and public.ywi_recurring_date_in_season(d::date,g.season_start_month,g.season_start_day,g.season_end_month,g.season_end_day)
 and case g.recurrence_frequency
 when 'weekly' then d::date>=coalesce(g.recurrence_anchor_date,g.start_date) and mod(d::date-coalesce(g.recurrence_anchor_date,g.start_date),7*greatest(1,least(366,coalesce(g.recurrence_interval,1))))=0 and (g.preferred_weekday is null or extract(dow from d)::int=g.preferred_weekday)
 when 'biweekly' then d::date>=coalesce(g.recurrence_anchor_date,g.start_date) and mod(d::date-coalesce(g.recurrence_anchor_date,g.start_date),14*greatest(1,least(366,coalesce(g.recurrence_interval,1))))=0 and (g.preferred_weekday is null or extract(dow from d)::int=g.preferred_weekday)
 when 'custom_days' then d::date>=coalesce(g.recurrence_anchor_date,g.start_date) and mod(d::date-coalesce(g.recurrence_anchor_date,g.start_date),greatest(1,coalesce(g.custom_interval_days,g.recurrence_interval,1)))=0
 when 'seasonal_once' then extract(month from d)::int=coalesce(g.season_start_month,extract(month from g.start_date)::int) and extract(day from d)::int=coalesce(g.season_start_day,extract(day from g.start_date)::int)
 else false end
 ), rows as (
 select b.original_date,case when v.event_type in ('weather_delay','makeup') and v.effective_service_date is not null then v.effective_service_date else b.original_date end effective_date,
 case when v.event_type='cancel_visit' then 'cancelled' when v.event_type='skip' then 'skipped' when g.agreement_status='paused' or (g.customer_hold_reason is not null and (g.customer_hold_until is null or b.original_date<=g.customer_hold_until)) or v.event_type='customer_hold' then 'held' when v.event_type='weather_delay' then 'weather_delayed' when v.event_type='makeup' then 'makeup' else 'scheduled' end visit_state,
 v.event_type,v.workability_state,false billing_authorized
 from base b left join lateral(select x.event_type,x.effective_service_date,x.workability_state from public.recurring_service_visit_events x where x.agreement_id=g.id and x.original_service_date=b.original_date order by x.created_at desc,x.id desc limit 1) v on true
 )
 select coalesce(jsonb_agg(to_jsonb(x) order by x.original_date),'[]') into visits from rows x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.invoice_date,x.id),'[]') into invoices from (
 select i.id,i.invoice_number,i.invoice_status,i.invoice_date,i.total_amount,i.balance_due from public.ar_invoices i where i.recurring_service_agreement_id=g.id and i.client_id=g.client_id
 and (i.work_order_id is null or exists(select 1 from public.work_orders w where w.id=i.work_order_id and w.company_id=p_company and w.client_id=g.client_id and w.client_site_id=g.client_site_id))
 and (i.dispatch_id is null or exists(select 1 from public.dispatch_schedule_items d join public.work_orders w on w.id=d.work_order_id and w.company_id=p_company where d.id=i.dispatch_id and w.client_id=g.client_id and w.client_site_id=g.client_site_id and d.client_site_id=g.client_site_id and (i.work_order_id is null or d.work_order_id=i.work_order_id)))
 order by i.invoice_date,i.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into documents from (
 select d.id,d.document_number,d.document_status,d.effective_date,d.expiry_date,(d.signed_at is not null) signature_recorded from public.service_contract_documents d where d.agreement_id=g.id and d.client_id=g.client_id and d.client_site_id=g.client_site_id and (d.estimate_id is null or d.estimate_id=estimate_row.id) order by d.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into deposits from (
 select d.id,d.requested_amount,d.currency_code,d.deposit_status,d.paid_amount from public.customer_deposit_requests d where d.estimate_id=estimate_row.id and d.client_id=g.client_id order by d.id limit 101) x;
 if greatest(jsonb_array_length(invoices),jsonb_array_length(documents),jsonb_array_length(deposits))>100 then raise exception 'Evidence exceeds bounded review limit';end if;
 -- Explicit hypothetical progress allocation: exact integer cents, no inferred
 -- contract value, tax, deposit netting, milestone approval, or payment.
 if p_plan is not null then
  if jsonb_typeof(p_plan) is distinct from 'object' or length(p_plan::text)>10000 or jsonb_typeof(p_plan->'milestones') is distinct from 'array' or jsonb_array_length(p_plan->'milestones') not between 1 and 24 or coalesce(p_plan->>'target_cents','') !~ '^[0-9]{1,10}$' then raise exception 'Invalid progress plan';end if;
  target:=(p_plan->>'target_cents')::bigint;
  if target<1 or target>1000000000 then raise exception 'Invalid target amount';end if;
  select count(*),count(*) filter(where coalesce(x->>'amount_cents','') ~ '^[0-9]{1,10}$' and coalesce(x->>'date','') ~ '^\d{4}-\d{2}-\d{2}$' and length(btrim(coalesce(x->>'label',''))) between 1 and 100) into n,valid from jsonb_array_elements(p_plan->'milestones') x;
  if n<>valid then raise exception 'Invalid milestone fields';end if;
  select sum((x->>'amount_cents')::bigint),count(distinct (x->>'date')::date),count(*) filter(where (x->>'amount_cents')::bigint between 1 and target and g.start_date is not null and (x->>'date')::date>=g.start_date and (g.open_end_date or g.end_date is null or (x->>'date')::date<=g.end_date)) into total,distinct_dates,valid from jsonb_array_elements(p_plan->'milestones') x;
  if total<>target or distinct_dates<>n or valid<>n then raise exception 'Milestones must balance exactly, have distinct dates and fall within contract term';end if;
  select jsonb_build_object('target_cents',target,'allocated_cents',total,'milestones',jsonb_agg(jsonb_build_object('date',(x->>'date')::date,'label',btrim(x->>'label'),'amount_cents',(x->>'amount_cents')::bigint,'billing_authorized',false) order by (x->>'date')::date),'draft_only',true) into preview from jsonb_array_elements(p_plan->'milestones') x;
 end if;
 return jsonb_build_object('state','contract_preview','company_id',p_company,'agreement_id',g.id,'agreement',jsonb_build_object('code',g.agreement_code,'service',g.service_name,'status',g.agreement_status,'billing_method',g.billing_method,'frequency',g.recurrence_frequency,'start_date',g.start_date,'end_date',g.end_date,'visit_charge_total',g.visit_charge_total,'auto_create_session_candidates',g.auto_create_session_candidates,'auto_stage_invoice_candidates',g.auto_stage_invoice_candidates),'visits',visits,'invoices',invoices,'documents',documents,'deposits',deposits,'progress_preview',preview,'posting_authorized',false,'external_actions_authorized',false,'renewal_authorized',false,'acceptance_certified',false);
end $f$;
revoke all on function public.ywi_616_owner_contract_preview(uuid,uuid,uuid,date,date,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_616_owner_contract_preview(uuid,uuid,uuid,date,date,jsonb) to authenticated;
commit;
