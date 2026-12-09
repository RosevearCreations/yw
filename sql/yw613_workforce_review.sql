begin;
-- YW613 job-bound workforce/safety/QC evidence. No global employee directory,
-- personal certificates, attendance coordinates, medical narratives or payroll.
create function public.ywi_613_owner_workforce_review(p_company uuid,p_order uuid default null,p_after uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); w public.work_orders%rowtype; orders jsonb; next_cursor uuid; attendance jsonb; safety jsonb; quality jsonb; deficiencies jsonb; rework jsonb;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 if p_order is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into orders from (
   select o.id,o.work_order_number number,o.status from public.work_orders o
   join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
   where o.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,o.client_site_id)
   and (p_after is null or o.id>p_after) order by o.id limit 101) x;
  if jsonb_array_length(orders)>100 then orders:=orders-100;next_cursor:=(orders->99->>'id')::uuid;end if;
  return jsonb_build_object('state','choose_order','company_id',p_company,'orders',orders,'next_cursor',next_cursor,'payroll_authorized',false,'field_release_authorized',false);
 end if;
 select o.* into w from public.work_orders o join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
 where o.id=p_order and o.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,o.client_site_id);
 if not found then raise exception 'Exclusive linked company work order required' using errcode='42501';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor company owner session required' using errcode='42501';end if;
 -- Aggregate recorded times only through exact canonical session/job links.
 -- No names, location, photos, rates, attendance narratives or inferred payroll.
 select coalesce(jsonb_agg(to_jsonb(x) order by x.session_date,x.session_id),'[]') into attendance from (
 select s.id session_id,s.session_date,s.session_status,count(t.id) entry_count,
 coalesce(sum(t.paid_work_minutes),0) recorded_paid_minutes,
 coalesce(sum(t.unpaid_break_minutes),0) recorded_break_minutes,
 count(t.id) filter(where t.supervisor_approval_status is distinct from 'approved') review_required_count
 from public.job_sessions s left join public.employee_time_entries t on t.job_session_id=s.id and t.job_id is not distinct from s.job_id
 where s.work_order_id=w.id and (s.job_id is null or s.job_id=w.legacy_job_id)
 group by s.id,s.session_date,s.session_status order by s.session_date,s.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.field_date,x.id),'[]') into safety from (
 select p.id,p.plan_number,p.field_date,p.plan_status,p.stop_work_required,p.utility_locate_confirmed,p.supervisor_review_status
 from public.job_hazard_site_safety_plans p where p.work_order_id=w.id and p.client_site_id=w.client_site_id and (p.job_id is null or p.job_id=w.legacy_job_id)
 order by p.field_date,p.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into quality from (
 select q.id,q.run_status,q.review_status,q.crew_completed_at,q.reviewed_at
 from public.work_order_quality_control_runs q where q.work_order_id=w.id
 and (q.job_session_id is null or exists(select 1 from public.job_sessions s where s.id=q.job_session_id and s.work_order_id=w.id))
 order by q.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into deficiencies from (
 select d.id,d.qc_run_id,d.severity,d.deficiency_status,d.opened_at,d.resolved_at
 from public.work_order_quality_control_deficiencies d where exists(select 1 from jsonb_array_elements(quality) x where x->>'id'=d.qc_run_id::text)
 order by d.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.recorded_at,x.id),'[]') into rework from (
 select r.id,r.deficiency_id,r.event_type,r.recorded_at,(r.resolution_execution_proof_id is not null) proof_reference_present
 from public.work_order_quality_control_rework_events r where exists(select 1 from jsonb_array_elements(deficiencies) x where x->>'id'=r.deficiency_id::text)
 order by r.recorded_at,r.id limit 101) x;
 if greatest(jsonb_array_length(attendance),jsonb_array_length(safety),jsonb_array_length(quality),jsonb_array_length(deficiencies),jsonb_array_length(rework))>100 then raise exception 'Job evidence exceeds bounded review limit';end if;
 return jsonb_build_object('state','workforce_review','company_id',p_company,'work_order_id',p_order,'attendance',attendance,'safety',safety,'quality',quality,'deficiencies',deficiencies,'rework',rework,'payroll_authorized',false,'field_release_authorized',false,'qualification_verified',false,'legal_compliance_certified',false);
end $f$;
revoke all on function public.ywi_613_owner_workforce_review(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_613_owner_workforce_review(uuid,uuid,uuid) to authenticated;
commit;
