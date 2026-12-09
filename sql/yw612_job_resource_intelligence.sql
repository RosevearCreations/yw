begin;
-- YW612 initial read-only job resource intelligence. No global inventory,
-- supplier contacts, other company records, purchasing or ledger writes.
create function public.ywi_612_owner_job_resources(p_company uuid,p_order uuid default null,p_after uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); w public.work_orders%rowtype; orders jsonb; planned jsonb:='[]'; received jsonb:='[]'; issued jsonb:='[]'; assets jsonb:='[]'; n integer; next_cursor uuid;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 -- Existing company and original customer/property links are the authority.
 if p_order is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into orders from (
   select o.id,o.work_order_number number,o.status from public.work_orders o
   join public.ywi_company_client_links_422 cl on cl.company_id=o.company_id and cl.client_id=o.client_id
   join public.ywi_company_site_links_422 sl on sl.company_id=o.company_id and sl.client_id=o.client_id and sl.client_site_id=o.client_site_id
   join public.clients c on c.id=o.client_id and c.is_active
   join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
   where o.company_id=p_company and (p_after is null or o.id>p_after) order by o.id limit 101
  ) x;
  if jsonb_array_length(orders)>100 then orders:=orders-100;next_cursor:=(orders->99->>'id')::uuid;end if;
  return jsonb_build_object('state','choose_order','company_id',p_company,'orders',orders,'next_cursor',next_cursor,'stock_posting',false,'purchase_authorized',false);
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
 select es.id,ei.id equipment_item_id,ei.equipment_code,ei.equipment_name,es.checked_out_at,es.returned_at,es.verification_status,es.checkout_safety_test_status,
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
revoke all on function public.ywi_612_owner_job_resources(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_612_owner_job_resources(uuid,uuid,uuid) to authenticated;
-- Private append-only supplier quote evidence; no purchase order or stock movement.
create table public.ywi_612_supplier_quote_drafts(
 id uuid primary key,
 company_id uuid not null references public.ywi_companies(id),
 work_order_id uuid not null references public.work_orders(id),
 work_order_line_id uuid not null references public.work_order_lines(id),
 actor uuid not null references public.profiles(id),
 supplier_label text not null check(length(btrim(supplier_label)) between 1 and 120),
 currency text not null check(currency in ('CAD','USD')),
 quantity numeric(14,3) not null check(quantity>0 and quantity<=1000000),
 unit_price numeric(14,4) not null check(unit_price>=0 and unit_price<=1000000),
 freight numeric(14,2) not null check(freight>=0 and freight<=1000000),
 valid_until date not null,
 created_at timestamptz not null default now()
);
alter table public.ywi_612_supplier_quote_drafts enable row level security;
revoke all on public.ywi_612_supplier_quote_drafts from public,anon,authenticated,service_role;
grant select on public.ywi_612_supplier_quote_drafts to service_role;
create index ywi_612_quote_order on public.ywi_612_supplier_quote_drafts(company_id,work_order_id,work_order_line_id);
create function public.ywi_612_supplier_quotes(p_company uuid,p_order uuid,p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare a uuid:=auth.uid(); evidence jsonb; q public.ywi_612_supplier_quote_drafts%rowtype; k uuid; l uuid; supplier text; curr text; qty numeric; price numeric; shipping numeric; expiry date; rows jsonb;
begin
 if p_order is null then raise exception 'Linked work order required' using errcode='42501';end if;
 evidence:=public.ywi_612_owner_job_resources(p_company,p_order);
 if evidence->>'state' is distinct from 'job_resources' then raise exception 'Linked resource evidence required';end if;
 if p_payload is not null then
  if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor company owner session required' using errcode='42501';end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>2000 or p_payload->>'confirmed' is distinct from 'true' then raise exception 'Confirm the private quote draft';end if;
  k:=(p_payload->>'operation_id')::uuid;l:=(p_payload->>'line_id')::uuid;supplier:=btrim(p_payload->>'supplier');curr:=p_payload->>'currency';qty:=(p_payload->>'quantity')::numeric;price:=(p_payload->>'unit_price')::numeric;shipping:=(p_payload->>'freight')::numeric;expiry:=(p_payload->>'valid_until')::date;
  if k is null or l is null or supplier is null or length(supplier) not between 1 and 120 or curr is null or curr not in ('CAD','USD') or qty is null or qty not between 0.001 and 1000000 or qty<>round(qty,3) or price is null or price not between 0 and 1000000 or price<>round(price,4) or shipping is null or shipping not between 0 and 1000000 or shipping<>round(shipping,2) or expiry is null or expiry<current_date or expiry>current_date+366 then raise exception 'Invalid quote values';end if;
  if not exists(select 1 from jsonb_array_elements(evidence->'planned') x where x->>'id'=l::text) then raise exception 'Original planned material line required' using errcode='42501';end if;
  perform 1 from public.ywi_companies c where c.id=p_company and c.owner_user_id=a for update;
  if not found then raise exception 'Company owner changed' using errcode='42501';end if;
  select * into q from public.ywi_612_supplier_quote_drafts where id=k;
  if found then
   if q.company_id is distinct from p_company or q.work_order_id is distinct from p_order or q.work_order_line_id is distinct from l or q.actor is distinct from a or q.supplier_label is distinct from supplier or q.currency is distinct from curr or q.quantity is distinct from qty or q.unit_price is distinct from price or q.freight is distinct from shipping or q.valid_until is distinct from expiry then raise exception 'Quote operation conflict' using errcode='23505';end if;
  else
   if (select count(*) from public.ywi_612_supplier_quote_drafts where company_id=p_company and work_order_id=p_order)>=100 then raise exception 'Quote roster full';end if;
   insert into public.ywi_612_supplier_quote_drafts(id,company_id,work_order_id,work_order_line_id,actor,supplier_label,currency,quantity,unit_price,freight,valid_until) values(k,p_company,p_order,l,a,supplier,curr,qty,price,shipping,expiry);
  end if;
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.currency,x.work_order_line_id,x.quantity,x.estimated_pre_tax_total,x.id),'[]') into rows from (
 select id,work_order_line_id,supplier_label,currency,quantity,unit_price,freight,valid_until,round(quantity*unit_price+freight,2) estimated_pre_tax_total,valid_until>=current_date current_quote from public.ywi_612_supplier_quote_drafts where company_id=p_company and work_order_id=p_order limit 101
 ) x;
 if jsonb_array_length(rows)>100 then raise exception 'Quote roster exceeds limit';end if;
 return jsonb_build_object('state','private_quote_drafts','company_id',p_company,'work_order_id',p_order,'quotes',rows,'purchase_authorized',false,'stock_posting',false);
end $f$;
revoke all on function public.ywi_612_supplier_quotes(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_612_supplier_quotes(uuid,uuid,jsonb) to authenticated;

-- Resolve scanned or typed equipment identifier only inside the reviewed job's
-- existing sign-outs. No unrestricted equipment or employee directory lookup.
create function public.ywi_612_owner_equipment_review(p_company uuid,p_order uuid,p_identifier text)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare evidence jsonb; matches jsonb; asset jsonb; asset_id bigint; legacy bigint; inspections jsonb; tasks jsonb;
begin
 if p_order is null or p_identifier is null or length(btrim(p_identifier)) not between 1 and 180 then raise exception 'Original job and equipment identifier required';end if;
 evidence:=public.ywi_612_owner_job_resources(p_company,p_order);
 select coalesce(jsonb_agg(x),'[]') into matches from jsonb_array_elements(evidence->'equipment') x
 where exists(select 1 from public.equipment_identifier_registry r where r.equipment_item_id=(x->>'equipment_item_id')::bigint and r.identifier_value=btrim(p_identifier));
 if jsonb_array_length(matches)=0 then return jsonb_build_object('state','identifier_unavailable','company_id',p_company,'work_order_id',p_order,'field_release_authorized',false);end if;
 -- Several sign-outs for the same asset are allowed; ambiguity across assets is not.
 asset:=matches->0;asset_id:=(asset->>'equipment_item_id')::bigint;
 if exists(select 1 from jsonb_array_elements(matches) x where (x->>'equipment_item_id')::bigint<>asset_id) then raise exception 'Ambiguous equipment identifier';end if;
 select legacy_job_id into legacy from public.work_orders where id=p_order and company_id=p_company;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.inspection_date desc,x.id),'[]') into inspections from (
 select i.id,i.inspection_date,i.inspection_stage,i.overall_status,i.safety_critical_failure,i.supervisor_review_status,i.return_to_service_status
 from public.equipment_daily_inspections i where i.equipment_item_id=asset_id and legacy is not null and i.job_id=legacy order by i.inspection_date desc,i.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.due_at,x.id),'[]') into tasks from (
 select t.id,t.task_type,t.task_status,t.priority,t.due_at,t.resolved_at
 from public.equipment_service_tasks t where t.equipment_item_id=asset_id
 and ((t.source_signout_id is not null and exists(select 1 from jsonb_array_elements(matches) y where (y->>'id')::bigint=t.source_signout_id))
 or (t.source_signout_id is null and legacy is not null and t.job_id=legacy))
 order by t.due_at,t.id limit 101) x;
 if greatest(jsonb_array_length(inspections),jsonb_array_length(tasks))>100 then raise exception 'Equipment evidence exceeds review limit';end if;
 return jsonb_build_object('state','equipment_review','company_id',p_company,'work_order_id',p_order,'equipment',asset,'inspections',inspections,'service_tasks',tasks,'field_release_authorized',false);
end $f$;
revoke all on function public.ywi_612_owner_equipment_review(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.ywi_612_owner_equipment_review(uuid,uuid,text) to authenticated;

commit;
