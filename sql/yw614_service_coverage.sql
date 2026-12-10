begin;
-- YW614 evidence coverage, not automatic acceptance or entitlement changes.
create function public.ywi_614_owner_service_coverage(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); coverage jsonb;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 with service_keys(module_key,ordinal) as (values ('landscape',1),('snow_removal',2),('snow_plowing',3),('construction',4),('arboriculture',5),('septic',6),('water_parks',7)),
 scoped_orders as (
 select o.id,o.service_module_key,o.estimate_id,o.client_id,o.client_site_id,o.legacy_job_id
 from public.work_orders o join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
 where o.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,o.client_site_id)
 ),
 scoped_estimates as (
 select e.id,e.service_module_key,e.client_id,e.client_site_id from public.estimates e join public.client_sites s on s.id=e.client_site_id and s.client_id=e.client_id and s.is_active
 where e.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,e.client_site_id)
 ),
 observations as (
 select k.module_key,k.ordinal,coalesce(m.enabled,false) enabled,m.company_id is not null entitlement_recorded,
 (select count(*) from scoped_estimates e where e.service_module_key=k.module_key) estimate_count,
 (select count(*) from scoped_orders o where o.service_module_key=k.module_key) work_order_count,
 (select count(*) from scoped_orders o join scoped_estimates e on e.id=o.estimate_id and e.service_module_key=o.service_module_key and e.client_id=o.client_id and e.client_site_id=o.client_site_id where o.service_module_key=k.module_key) linked_estimate_order_count,
 (select count(*) from scoped_orders o join public.dispatch_schedule_items d on d.work_order_id=o.id and d.client_site_id=o.client_site_id and (d.job_id is null or d.job_id=o.legacy_job_id) where o.service_module_key=k.module_key) dispatch_count,
 (select count(*) from scoped_orders o join public.job_sessions s on s.work_order_id=o.id and (s.job_id is null or s.job_id=o.legacy_job_id) where o.service_module_key=k.module_key and s.session_status='completed') completed_session_count,
 (select count(*) from scoped_orders o join public.work_order_quality_control_runs q on q.work_order_id=o.id where o.service_module_key=k.module_key and (q.job_session_id is null or exists(select 1 from public.job_sessions s where s.id=q.job_session_id and s.work_order_id=o.id and (s.job_id is null or s.job_id=o.legacy_job_id)))) quality_run_count
 from service_keys k left join public.ywi_company_service_modules m on m.company_id=p_company and m.module_key=k.module_key
 )
 select jsonb_agg(to_jsonb(x) - 'ordinal' || jsonb_build_object('coverage_state',case when not x.enabled then 'disabled' when least(x.estimate_count,x.work_order_count,x.linked_estimate_order_count,x.dispatch_count,x.completed_session_count,x.quality_run_count)=0 then 'missing_evidence' else 'evidence_present_review_required' end,'acceptance_certified',false) order by x.ordinal) into coverage from observations x;
 return jsonb_build_object('state','service_coverage','company_id',p_company,'services',coverage,'acceptance_certified',false,'entitlement_changes_authorized',false,'external_actions_authorized',false,'observed_at',statement_timestamp());
end $f$;
revoke all on function public.ywi_614_owner_service_coverage(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_614_owner_service_coverage(uuid) to authenticated;
commit;
