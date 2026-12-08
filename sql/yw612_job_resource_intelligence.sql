begin;
-- YW612 initial read-only job resource intelligence. No global inventory,
-- supplier contacts, other company records, purchasing or ledger writes.
create function public.ywi_612_owner_job_resources(p_company uuid,p_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); w public.work_orders%rowtype; orders jsonb; planned jsonb:='[]'; received jsonb:='[]'; issued jsonb:='[]'; assets jsonb:='[]'; n integer;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 -- Existing company and original customer/property links are the authority.
 if p_order is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.number),'[]') into orders from (
   select o.id,o.work_order_number number,o.status from public.work_orders o
   join public.ywi_company_client_links_422 cl on cl.company_id=o.company_id and cl.client_id=o.client_id
   join public.ywi_company_site_links_422 sl on sl.company_id=o.company_id and sl.client_id=o.client_id and sl.client_site_id=o.client_site_id
   join public.clients c on c.id=o.client_id and c.is_active
   join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
   where o.company_id=p_company order by o.created_at desc,o.id limit 101
  ) x;
  if jsonb_array_length(orders)>100 then raise exception 'More than 100 linked jobs: narrower selection required';end if;
  return jsonb_build_object('state','choose_order','company_id',p_company,'orders',orders,'stock_posting',false,'purchase_authorized',false);
 end if;
 select o.* into w from public.work_orders o
 join public.ywi_company_client_links_422 cl on cl.company_id=o.company_id and cl.client_id=o.client_id
 join public.ywi_company_site_links_422 sl on sl.company_id=o.company_id and sl.client_id=o.client_id and sl.client_site_id=o.client_site_id
 join public.clients c on c.id=o.client_id and c.is_active
 join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
 where o.company_id=p_company and o.id=p_order;
 if not found then raise exception 'Linked company work order required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.line_order),'[]') into planned from (
 select l.id,l.line_order,l.description,l.material_id,l.unit_id,l.quantity,l.received_quantity,l.actual_quantity_received
 from public.work_order_lines l where l.work_order_id=w.id and l.material_id is not null order by l.line_order,l.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.receipt_date,x.line_order),'[]') into received from (
 select l.id,r.receipt_number,r.receipt_date,r.receipt_status,l.line_order,l.description,l.material_id,l.unit_id,l.quantity,l.work_order_line_id
 from public.material_receipts r join public.material_receipt_lines l on l.receipt_id=r.id
 where r.work_order_id=w.id and r.client_site_id=w.client_site_id
 and (l.work_order_line_id is null or exists(select 1 from public.work_order_lines a where a.id=l.work_order_line_id and a.work_order_id=w.id and a.material_id=l.material_id))
 order by r.receipt_date,r.id,l.line_order,l.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.issue_date,x.line_order),'[]') into issued from (
 select l.id,r.issue_number,r.issue_date,r.issue_status,l.line_order,l.description,l.material_id,l.unit_id,l.quantity,l.usage_type,l.work_order_line_id,
 case when p.id is null then 'not_recorded' when p.source_fingerprint=public.ywi_423_source_fingerprint('material',l.id::text) then 'verified' else 'stale' end allocation_evidence
 from public.material_issues r join public.material_issue_lines l on l.issue_id=r.id
 left join public.ywi_work_order_allocation_proofs_423 p on p.material_issue_line_id=l.id and p.company_id=p_company and p.work_order_id=w.id
 where r.work_order_id=w.id and r.client_site_id=w.client_site_id
 and (l.work_order_line_id is null or exists(select 1 from public.work_order_lines a where a.id=l.work_order_line_id and a.work_order_id=w.id and a.material_id=l.material_id))
 order by r.issue_date,r.id,l.line_order,l.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.checked_out_at),'[]') into assets from (
 select es.id,ei.equipment_code,ei.equipment_name,es.checked_out_at,es.returned_at,es.verification_status,es.checkout_safety_test_status,
 ei.is_locked_out,ei.defect_status,ei.next_service_due_date,ei.next_inspection_due_date,
 exists(select 1 from public.equipment_identifier_registry i where i.equipment_item_id=ei.id) identifier_registered,
 (select count(*) from public.equipment_service_tasks t where t.equipment_item_id=ei.id and t.task_status not in ('completed','resolved','cancelled','closed')) open_service_tasks,
 case when p.id is null then 'not_recorded' when p.source_fingerprint=public.ywi_423_source_fingerprint('equipment',es.id::text) then 'verified' else 'stale' end allocation_evidence,
 'review_required'::text field_release
 from public.equipment_signouts es join public.equipment_items ei on ei.id=es.equipment_item_id
 left join public.ywi_work_order_allocation_proofs_423 p on p.equipment_signout_id=es.id and p.company_id=p_company and p.work_order_id=w.id
 where es.work_order_id=w.id and (es.job_id is null or es.job_id=w.legacy_job_id)
 and not exists(select 1 from public.equipment_signouts o left join public.work_orders ow on ow.id=o.work_order_id where o.equipment_item_id=ei.id and o.id<>es.id and ow.company_id is distinct from p_company)
 order by es.checked_out_at,es.id limit 101) x;
 if greatest(jsonb_array_length(planned),jsonb_array_length(received),jsonb_array_length(issued),jsonb_array_length(assets))>100 then raise exception 'Resource review exceeds bounded limit';end if;
 return jsonb_build_object('state','job_resources','company_id',p_company,'work_order_id',p_order,'planned',planned,'received',received,'issued',issued,'equipment',assets,'stock_posting',false,'purchase_authorized',false,'field_release_authorized',false,'global_stock_balance_verified',false);
end $f$;
revoke all on function public.ywi_612_owner_job_resources(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_612_owner_job_resources(uuid,uuid) to authenticated;
commit;
