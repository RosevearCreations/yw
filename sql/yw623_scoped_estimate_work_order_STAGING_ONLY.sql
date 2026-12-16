-- YW623 / YW631 existing quote-to-job recovery. STAGING ONLY.
-- Not an automatically applied migration. Requires isolated schema and reviewed
-- rollback/production authority under #821/#927. Preserve existing RPC signature.
create or replace function public.ywi_rpc_create_scoped_work_order_421(
 p_company_id uuid,p_module_key text,p_title text,p_estimate_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid(); v_client uuid; v_site uuid;
begin
 if char_length(btrim(coalesce(p_title,''))) not between 3 and 120 then
  raise exception '421 work title must be 3 to 120 characters';
 end if;
 perform public.ywi_421_assert_company_new_work(p_company_id,p_module_key,null,null);
 if p_estimate_id is not null then
  -- Lock the exact authorized source until insertion; do not accept supplied
  -- customer/property IDs or infer rights from a foreign estimate.
  select e.client_id,e.client_site_id into v_client,v_site
  from public.estimates e where e.id=p_estimate_id and e.company_id=p_company_id
    and e.service_module_key=p_module_key for share;
  if not found or v_client is null or v_site is null then
   raise exception '421 linked work requires a verified source estimate and property';
  end if;
  perform public.ywi_421_assert_company_new_work(p_company_id,p_module_key,v_client,v_site);
 end if;
 insert into public.work_orders
 (id,work_order_number,work_type,internal_notes,estimate_id,client_id,client_site_id,
  company_id,service_module_key,status,created_by_profile_id)
 values(v_id,'YW-WO-421-'||replace(v_id::text,'-',''),p_module_key,btrim(p_title),
 p_estimate_id,v_client,v_site,p_company_id,p_module_key,'draft',auth.uid());
 return v_id;
end $$;
revoke all on function public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid) to authenticated;
