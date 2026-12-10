begin;
-- YW615: reconcile original scoped quote, job line and invoice evidence.
-- No new AR, tax, ledger, payment or external communication side effects.
create function public.ywi_615_owner_invoice_continuity(p_company uuid,p_order uuid default null,p_after uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); w public.work_orders%rowtype; e public.estimates%rowtype; jobs jsonb; next_cursor uuid; quote jsonb; joblines jsonb; extras jsonb; reviews jsonb; candidates jsonb; invoices jsonb; quote_total numeric; job_total numeric; mismatches integer;
begin
 if a is null or not exists(select 1 from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Active company owner required' using errcode='42501';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s where s.id=nullif(auth.jwt()->>'session_id','')::uuid and s.user_id=a and s.aal::text='aal2' and (s.not_after is null or s.not_after>now())) then raise exception 'Current two-factor company owner session required' using errcode='42501';end if;
 if p_order is null then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into jobs from (
  select o.id,o.work_order_number number,o.status from public.work_orders o join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
  where o.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,o.client_site_id) and (p_after is null or o.id>p_after) order by o.id limit 101) x;
  if jsonb_array_length(jobs)>100 then jobs:=jobs-100;next_cursor:=(jobs->99->>'id')::uuid;end if;
  return jsonb_build_object('state','choose_order','company_id',p_company,'orders',jobs,'next_cursor',next_cursor,'posting_authorized',false);
 end if;
 select o.* into w from public.work_orders o join public.client_sites s on s.id=o.client_site_id and s.client_id=o.client_id and s.is_active
 where o.id=p_order and o.company_id=p_company and yw602_private.dispatch_site_owned_608(p_company,o.client_site_id);
 if not found then raise exception 'Exclusive linked company work order required' using errcode='42501';end if;
 select x.* into e from public.estimates x where x.id=w.estimate_id and x.company_id=p_company and x.client_id=w.client_id and x.client_site_id=w.client_site_id and x.service_module_key=w.service_module_key;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.line_order,x.id),'[]') into quote from (
 select l.id,l.line_order,l.line_type,l.description,l.quantity,l.unit_price,l.discount_amount,l.line_total from public.estimate_lines l where l.estimate_id=e.id and l.client_visible is true order by l.line_order,l.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.line_order,x.id),'[]') into joblines from (
 select l.id,l.line_order,l.line_type,l.description,l.quantity,l.unit_price,l.discount_amount,l.line_total,l.change_order_id from public.work_order_lines l where l.work_order_id=w.id and l.client_visible is true order by l.line_order,l.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into extras from (
 select c.id,c.change_order_number,c.status,c.customer_authorization_status,c.scope_application_status,c.invoice_evidence_status,c.estimated_charge_delta,c.actual_charge_delta
 from public.change_orders c where c.work_order_id=w.id and (c.estimate_id is null or c.estimate_id=e.id) and (c.job_id is null or c.job_id=w.legacy_job_id) order by c.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into reviews from (
 select r.id,r.review_status,r.closeout_evidence_complete,r.supervisor_signoff_complete,r.client_signoff_complete,r.all_sessions_signed_off,r.accounting_ready,r.accounting_trigger_status
 from public.job_completion_reviews r where r.work_order_id=w.id and (r.estimate_id is null or r.estimate_id=e.id) and (r.job_id is null or r.job_id=w.legacy_job_id) order by r.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into candidates from (
 select c.id,c.candidate_number,c.candidate_status,c.subtotal,c.tax_total,c.total_amount
 from public.job_invoice_candidates c where c.work_order_id=w.id and c.client_id=w.client_id and c.client_site_id=w.client_site_id and (c.estimate_id is null or c.estimate_id=e.id) and (c.job_id is null or c.job_id=w.legacy_job_id) and exists(select 1 from jsonb_array_elements(reviews) r where r->>'id'=c.completion_review_id::text) order by c.id limit 101) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into invoices from (
 select i.id,i.invoice_number,i.invoice_status,i.invoice_date,i.subtotal,i.tax_total,i.total_amount,i.balance_due
 from public.ar_invoices i where i.work_order_id=w.id and i.client_id=w.client_id and (i.dispatch_id is null or exists(select 1 from public.dispatch_schedule_items d where d.id=i.dispatch_id and d.work_order_id=w.id and d.client_site_id=w.client_site_id and (d.job_id is null or d.job_id=w.legacy_job_id))) order by i.id limit 101) x;
 if greatest(jsonb_array_length(quote),jsonb_array_length(joblines),jsonb_array_length(extras),jsonb_array_length(reviews),jsonb_array_length(candidates),jsonb_array_length(invoices))>100 then raise exception 'Evidence exceeds bounded review limit';end if;
 select coalesce(sum((x->>'line_total')::numeric),0) into quote_total from jsonb_array_elements(quote) x;
 select coalesce(sum((x->>'line_total')::numeric),0) into job_total from jsonb_array_elements(joblines) x;
 select count(*) into mismatches from jsonb_array_elements(joblines) l where l->>'change_order_id' is not null and not exists(select 1 from jsonb_array_elements(extras) x where x->>'id'=l->>'change_order_id');
 return jsonb_build_object('state','invoice_continuity','company_id',p_company,'work_order_id',w.id,'estimate_link_verified',e.id is not null,'estimate_approval_status',e.approval_status,'order_approval_status',w.approval_status,'quote_lines',quote,'work_order_lines',joblines,'change_orders',extras,'completion_reviews',reviews,'invoice_candidates',candidates,'invoices',invoices,'quote_visible_line_total',quote_total,'job_visible_line_total',job_total,'visible_line_variance',case when e.id is not null then job_total-quote_total else null end,'unlinked_extra_line_count',mismatches,'posting_authorized',false,'invoice_generated',false,'financial_acceptance_certified',false);
end $f$;
revoke all on function public.ywi_615_owner_invoice_continuity(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_615_owner_invoice_continuity(uuid,uuid,uuid) to authenticated;
commit;
