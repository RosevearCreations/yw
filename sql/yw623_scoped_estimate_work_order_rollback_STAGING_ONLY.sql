-- Restore exact original repository function from
-- sql/company_new_work_entitlement_421.sql, preserving the original grant.
-- Execute only in reviewed isolated rollback or separately authorized production rollback.
create or replace function public.ywi_rpc_create_scoped_work_order_421(
 p_company_id uuid,p_module_key text,p_title text,p_estimate_id uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid := gen_random_uuid();
begin
 if char_length(btrim(coalesce(p_title,''))) not between 3 and 120 then
    raise exception '421 work title must be 3 to 120 characters';
 end if;
 perform public.ywi_421_assert_company_new_work(p_company_id,p_module_key,null,null);
 insert into public.work_orders
 (id,work_order_number,work_type,internal_notes,estimate_id,
  company_id,service_module_key,status,created_by_profile_id)
 values (v_id,'YW-WO-421-'||replace(v_id::text,'-',''),p_module_key,btrim(p_title),
 p_estimate_id,p_company_id,p_module_key,'draft',auth.uid());
 return v_id;
end $$;
revoke all on function public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid) to authenticated;
