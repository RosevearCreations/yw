begin;
-- YW607: exact canonical package, original work/zone and an explicitly assigned property customer.
-- A private property code is not an employee login or a claim to external legal identity.
-- The original signoff is written once. Invoice release, review messages and final job completion remain separate.
create table public.ywi_607_closeout_offers (
 id uuid primary key, company_id uuid not null references public.ywi_companies(id),
 site_id uuid not null references public.client_sites(id),zone_id uuid not null references public.client_site_zones(id),
 work_order_id uuid not null references public.work_orders(id),closeout_package_id uuid not null references public.work_order_closeout_packages(id),
 quote_package_id uuid not null references public.estimate_quote_packages(id),
 customer_id uuid not null references public.ywi_602_customer_identities(id),offered_by uuid not null references public.profiles(id),
 snapshot jsonb not null,snapshot_sha256 text not null check(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null,created_at timestamptz not null default now(),revoked_at timestamptz,
 response_operation_id uuid,decision text check(decision in ('accept','dispute')),signer_name text,customer_note text,
 signoff_id uuid unique references public.work_order_customer_closeout_signoffs(id),responded_at timestamptz,
 repeat_draft_id uuid unique references public.ywi_604_service_drafts(id),
 feedback_operation_id uuid,feedback_rating integer check(feedback_rating between 1 and 5),feedback_note text check(length(feedback_note)<=1000),feedback_at timestamptz,
 check((feedback_operation_id is null and feedback_rating is null and feedback_note is null and feedback_at is null) or (feedback_operation_id is not null and feedback_rating is not null and feedback_at is not null and decision is not null and signoff_id is not null)),
 check((decision is null and responded_at is null and signoff_id is null and response_operation_id is null) or
 (decision is not null and responded_at is not null and signoff_id is not null and response_operation_id is not null and revoked_at is null))
);
create unique index ywi_607_one_pending_offer on public.ywi_607_closeout_offers(closeout_package_id) where responded_at is null and revoked_at is null;
alter table public.ywi_607_closeout_offers enable row level security;
revoke all on public.ywi_607_closeout_offers from public,anon,authenticated,service_role;
grant select on public.ywi_607_closeout_offers to service_role;

create function yw602_private.closeout_snapshot_607(p_company uuid,p_site uuid,p_client uuid,p_zone uuid,p_work uuid,p_package uuid,p_quote uuid)
returns jsonb language sql stable security invoker set search_path='' as $snap$
 select jsonb_build_object('work_order_id',w.id,'work_order_number',w.work_order_number,'zone_id',p_zone,
 'closeout_package_id',cp.id,'quote_package_id',qp.id,'estimate_id',e.id,'customer_summary',cp.customer_summary,
 'approved_at',cp.approved_at,'package_revision',cp.updated_at,'quote_render_version',qp.render_version,
 'quote_accepted_at',qp.accepted_at,'quote_revision',qp.updated_at,'work_revision',w.updated_at,
 'estimate_revision',e.updated_at,
 'qc_run_id',qc.id,'qc_revision',qc.updated_at,'session_id',sess.id,'session_revision',sess.updated_at)
 from public.work_orders w
 join public.work_order_closeout_packages cp on cp.work_order_id=w.id and cp.id=p_package
 join public.estimates e on e.id=w.estimate_id and e.company_id=w.company_id and e.client_id=w.client_id and e.client_site_id=w.client_site_id
 join public.estimate_quote_packages qp on qp.id=p_quote and qp.estimate_id=e.id
 join public.work_order_quality_control_runs qc on qc.work_order_id=w.id
 join lateral(select js.id,js.session_status,js.completion_state,js.workability_status,js.return_visit_required,js.updated_at
 from public.job_sessions js where js.work_order_id=w.id order by js.created_at desc,js.id desc limit 1) sess on true
 where w.id=p_work and w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client
 and lower(w.status)='completed' and cp.closeout_status='approved' and cp.customer_signoff_required
 and cp.customer_signoff_status='requested' and cp.approved_at is not null
 and cp.review_request_status not in ('queued','sent') and cp.invoice_readiness_status<>'ready'
 and length(btrim(cp.customer_summary)) between 2 and 4000
 and qp.package_status='accepted' and qp.accepted_at is not null
 and qc.review_status in ('approved','not_required') and public.ywi_quality_control_ready_for_closeout(qc.id)
 and sess.session_status='completed' and sess.completion_state='complete' and sess.workability_status not in ('delayed','stopped') and sess.return_visit_required=false
 and not exists(select 1 from public.job_sessions active where active.work_order_id=w.id and active.session_status in ('planned','in_progress','paused'))
 and exists(select 1 from public.client_site_zones z where z.id=p_zone and z.client_site_id=p_site and z.is_active=true)
 and (exists(select 1 from public.ywi_606_service_issues i where i.company_id=p_company and i.site_id=p_site and i.zone_id=p_zone and i.work_order_id=w.id and i.status in ('completed','closed'))
 or exists(select 1 from public.ywi_602_property_changes r join public.ywi_602_change_decisions d on d.request_id=r.id and d.decision='accept' where r.company_id=p_company and r.site_id=p_site and r.zone_id=p_zone and r.work_order_id=w.id))
$snap$;
revoke all on function yw602_private.closeout_snapshot_607(uuid,uuid,uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- Read only the original, reconciled Finance document on the authorized property.
-- A general manager, resident or site contact does not obtain payer authority.
-- Exact original job/estimate linkage and independently authorized, applied extra scope.
-- Read-only. Never convert gross customer quote cents to net invoice amounts or create an estimate.
create function yw602_private.original_scope_refs_607(p_company uuid,p_site uuid,p_client uuid,p_role text)
returns jsonb language sql stable security invoker set search_path='' as $scope$
 select case when p_role in ('owner','payer') then coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) else '[]'::jsonb end from (
 select w.id as work_order_id,w.work_order_number,e.id as estimate_id,e.estimate_number,
 (select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) from (
   select r.id as request_id,q.version,q.scope as accepted_scope,ch.change_order_number,
   q.total_cents as accepted_gross_cents,ch.scope_application_status
   from public.ywi_602_property_changes r
   join public.client_site_zones z on z.id=r.zone_id and z.client_site_id=p_site and z.is_active
   join public.ywi_602_change_handoffs h on h.request_id=r.id
   join public.ywi_602_change_decisions d on d.request_id=r.id and d.version=h.version and d.decision='accept'
   join public.ywi_602_change_quotes q on q.request_id=r.id and q.version=d.version
   join public.change_orders ch on ch.id=h.change_order_id and ch.work_order_id=w.id and ch.estimate_id=e.id
   where r.company_id=p_company and r.site_id=p_site and r.work_order_id=w.id and ch.status='approved'
   and ch.review_status='approved_for_pricing' and ch.customer_authorization_status='authorized' and ch.scope_application_status='applied'
   and not exists(select 1 from public.ywi_602_change_quotes newer where newer.request_id=q.request_id and newer.version>q.version)
   order by r.requested_at,r.id limit 100) v) as applied_extras
 from public.work_orders w join public.estimates e on e.id=w.estimate_id and e.company_id=w.company_id and e.client_id=w.client_id and e.client_site_id=w.client_site_id
 where p_role in ('owner','payer') and w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client
 order by w.created_at desc,w.id limit 100) k
$scope$;
revoke all on function yw602_private.original_scope_refs_607(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function yw602_private.invoice_refs_607(p_company uuid,p_site uuid,p_client uuid,p_role text)
returns jsonb language sql stable security invoker set search_path='' as $invoice$
 select case when p_role in ('owner','payer') then coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) else '[]'::jsonb end from (
 select a.id as invoice_id,a.invoice_number,a.invoice_status,w.id as work_order_id,w.work_order_number
 from public.work_orders w
 join public.work_order_closeout_packages cp on cp.work_order_id=w.id and cp.closeout_status='approved' and cp.customer_signoff_status='signed' and cp.invoice_readiness_status='ready'
 join public.estimates e on e.id=w.estimate_id and e.company_id=w.company_id and e.client_id=w.client_id and e.client_site_id=w.client_site_id
 join public.job_invoice_candidates c on c.work_order_id=w.id and c.estimate_id=e.id and c.client_id=w.client_id and c.client_site_id=w.client_site_id and c.candidate_status='posted'
 join public.job_invoice_postings p on p.invoice_candidate_id=c.id and p.posting_status='posted' and p.posted_at is not null
 join public.ar_invoices a on a.id=p.ar_invoice_id and a.work_order_id=w.id and a.client_id=w.client_id and a.invoice_status in ('issued','partial','paid','overdue')
 where p_role in ('owner','payer') and w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client and w.status='completed'
 and (select count(*) from public.job_invoice_candidates c2 where c2.work_order_id=w.id)=1
 and (select count(*) from public.job_invoice_postings p2 where p2.invoice_candidate_id=c.id)=1
 and (select count(*) from public.ar_invoices a2 where a2.work_order_id=w.id)=1
 and c.subtotal>0 and c.tax_total>=0 and c.total_amount=c.subtotal+c.tax_total
 and a.subtotal=c.subtotal and a.tax_total=c.tax_total and a.total_amount=c.total_amount
 and a.amount_paid>=0 and a.balance_due>=0 and a.amount_paid+a.balance_due=a.total_amount
 and (a.invoice_status<>'paid' or a.balance_due=0)
 order by w.id limit 100) k
$invoice$;
revoke all on function yw602_private.invoice_refs_607(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function yw602_private.closeout_overview_607(p_actor uuid,p_customer_company uuid,p_company uuid,p_site uuid,p_client uuid,p_role text)
returns jsonb language sql stable security invoker set search_path='' as $overview$
 select jsonb_build_object(
 'offers',(select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) from (
 select o.id,o.zone_id,o.work_order_id,o.snapshot,o.snapshot_sha256,o.expires_at,o.revoked_at,o.decision,o.customer_note,o.responded_at,o.signoff_id,o.feedback_rating,o.feedback_note,o.feedback_at,o.repeat_draft_id,
 case when p_role='owner' then o.customer_id else null end as customer_id,
 case when o.decision is not null then o.decision when o.revoked_at is not null then 'revoked' when o.expires_at<=now() then 'expired'
 when o.snapshot is distinct from yw602_private.closeout_snapshot_607(o.company_id,o.site_id,p_client,o.zone_id,o.work_order_id,o.closeout_package_id,o.quote_package_id) then 'stale'
 else 'awaiting_customer' end as state
 from public.ywi_607_closeout_offers o join public.work_orders w on w.id=o.work_order_id and w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client
 join public.client_site_zones z on z.id=o.zone_id and z.client_site_id=p_site and z.is_active=true
 where o.company_id=p_company and o.site_id=p_site and (p_role='owner' or (p_customer_company=p_company and p_role in ('manager','property_owner') and o.customer_id=p_actor))
 order by o.created_at desc,o.id limit 100) v),
 'candidates',case when p_role='owner' then (select coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) from (
 select w.id as work_order_id,w.work_order_number,z.id as zone_id,z.zone_name,cp.id as closeout_package_id,qp.id as quote_package_id
 from public.work_orders w join public.work_order_closeout_packages cp on cp.work_order_id=w.id
 join public.estimate_quote_packages qp on qp.estimate_id=w.estimate_id
 join public.client_site_zones z on z.client_site_id=w.client_site_id and z.is_active
 where w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client
 and yw602_private.closeout_snapshot_607(p_company,p_site,p_client,z.id,w.id,cp.id,qp.id) is not null
 and not exists(select 1 from public.ywi_607_closeout_offers o where o.closeout_package_id=cp.id and o.revoked_at is null and o.responded_at is null)
 order by w.created_at desc,w.id,z.id,qp.id limit 100) k) else '[]'::jsonb end
 )
$overview$;
revoke all on function yw602_private.closeout_overview_607(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function yw602_private.closeout_action_607(p_actor uuid,p_customer_company uuid,p_company uuid,p_site uuid,p_client uuid,p_owner uuid,p_role text,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $action$
declare o public.ywi_607_closeout_offers%rowtype;v_id uuid;v_work uuid;v_zone uuid;v_package uuid;v_quote uuid;v_customer uuid;v_exp timestamptz;v_snapshot jsonb;v_hash text;v_op uuid;v_decision text;v_name text;v_note text;v_signoff uuid;v_rating integer;v_draft uuid;v_result jsonb;
begin
 if p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW607 explicit confirmation required';end if;
 v_id:=(p_payload->>'offer_id')::uuid;
 if v_id is null then raise exception 'YW607 operation identity required';end if;
 select * into o from public.ywi_607_closeout_offers x where x.id=v_id and x.company_id=p_company and x.site_id=p_site for update;
 if p_action='closeout_offer' then
  if p_role<>'owner' or p_customer_company is not null then raise exception 'YW607 owner offer required' using errcode='42501';end if;
  v_work:=(p_payload->>'work_order_id')::uuid;v_zone:=(p_payload->>'zone_id')::uuid;v_package:=(p_payload->>'closeout_package_id')::uuid;v_quote:=(p_payload->>'quote_package_id')::uuid;v_customer:=(p_payload->>'customer_id')::uuid;v_exp:=(p_payload->>'expires_at')::timestamptz;
  if v_exp is null or v_exp<=now() or v_exp>now()+interval '7 days' or not exists(
   select 1 from public.ywi_602_customer_identities i join public.ywi_602_property_access a on a.user_id=i.id and a.company_id=i.company_id
   where i.id=v_customer and i.company_id=p_company and i.issued_by=p_owner and i.revoked_at is null and i.expires_at>=v_exp
   and a.site_id=p_site and a.approved_by=p_owner and a.access_role in ('manager','property_owner') and a.revoked_at is null and a.expires_at>=v_exp)
  then raise exception 'YW607 explicitly granted current manager or property owner required' using errcode='42501';end if;
  perform 1 from public.work_orders w where w.id=v_work and w.company_id=p_company and w.client_id=p_client and w.client_site_id=p_site for update;
  if not found then raise exception 'YW607 original work authority required' using errcode='42501';end if;
  perform 1 from public.work_order_closeout_packages cp where cp.id=v_package and cp.work_order_id=v_work for update;
  if not found then raise exception 'YW607 original closeout required' using errcode='42501';end if;
  v_snapshot:=yw602_private.closeout_snapshot_607(p_company,p_site,p_client,v_zone,v_work,v_package,v_quote);
  if v_snapshot is null then raise exception 'YW607 completed work, accepted estimate, approved QC and exact property closeout required';end if;
  v_hash:=encode(extensions.digest(v_snapshot::text,'sha256'),'hex');
  if o.id is not null then
   if o.work_order_id=v_work and o.zone_id=v_zone and o.closeout_package_id=v_package and o.quote_package_id=v_quote and o.customer_id=v_customer and o.expires_at=v_exp and o.snapshot_sha256=v_hash and o.revoked_at is null and o.responded_at is null then return jsonb_build_object('state','closeout_offered','offer_id',o.id,'replayed',true);end if;
   raise exception 'YW607 offer identity conflict';
  end if;
  insert into public.ywi_607_closeout_offers(id,company_id,site_id,zone_id,work_order_id,closeout_package_id,quote_package_id,customer_id,offered_by,snapshot,snapshot_sha256,expires_at) values(v_id,p_company,p_site,v_zone,v_work,v_package,v_quote,v_customer,p_actor,v_snapshot,v_hash,v_exp);
  return jsonb_build_object('state','closeout_offered','offer_id',v_id,'snapshot_sha256',v_hash,'replayed',false,'billing_performed',false,'message_sent',false);
 end if;
 if o.id is null or not exists(select 1 from public.work_orders w join public.client_site_zones z on z.id=o.zone_id and z.client_site_id=w.client_site_id and z.is_active where w.id=o.work_order_id and w.company_id=p_company and w.client_id=p_client and w.client_site_id=p_site) then raise exception 'YW607 current closeout authority required' using errcode='42501';end if;
 if p_action='closeout_revoke' then
  if p_role<>'owner' or p_customer_company is not null or o.responded_at is not null then raise exception 'YW607 only owner may withdraw an unanswered offer' using errcode='42501';end if;
  if o.revoked_at is not null then return jsonb_build_object('state','closeout_revoked','replayed',true);end if;
  update public.ywi_607_closeout_offers set revoked_at=now() where id=o.id;
  return jsonb_build_object('state','closeout_revoked','replayed',false);
 end if;
 if p_action='closeout_repeat_draft' then
  if p_customer_company is distinct from p_company or p_role not in ('manager','property_owner') or o.customer_id<>p_actor or o.offered_by<>p_owner or o.signoff_id is null or o.decision is distinct from 'accept' or o.revoked_at is not null then raise exception 'YW607 current assigned customer and accepted closeout required' using errcode='42501';end if;
  v_draft:=(p_payload->>'draft_id')::uuid;
  if v_draft is null or p_payload->>'snapshot_sha256' is distinct from o.snapshot_sha256 then raise exception 'YW607 exact closeout and repeat draft identity required';end if;
  if not exists(select 1 from public.work_order_customer_closeout_signoffs x where x.id=o.signoff_id and x.closeout_package_id=o.closeout_package_id and x.quote_package_id=o.quote_package_id and x.signoff_status='signed') then raise exception 'YW607 original accepted signoff required';end if;
  if o.repeat_draft_id is not null then
   if o.repeat_draft_id=v_draft and exists(select 1 from public.ywi_604_service_drafts d where d.id=v_draft and d.company_id=p_company and d.site_id=p_site and d.zone_id=o.zone_id and d.actor_id=p_actor and d.customer_actor) then return jsonb_build_object('state','repeat_draft_saved','draft_id',v_draft,'replayed',true,'billing_performed',false);end if;
   raise exception 'YW607 repeat draft already linked';
  end if;
  -- Reuse the existing scoped wizard. Never copy the previous job ID, price, or accepted terms into a new commitment.
  if exists(select 1 from public.ywi_604_service_drafts d where d.id=v_draft) then raise exception 'YW607 fresh draft reference required';end if;
  v_result:=yw602_private.property_portal(p_actor,p_customer_company,'draft_save',jsonb_build_object('company_id',p_company,'site_id',p_site,'draft_id',v_draft,'expected_revision',0,'zone_id',o.zone_id,'mode','custom','quantity',1,'unit','visit','season','unspecified','description','Request a repeat visit for this property zone. Confirm new scope and dates before submitting.'));
  if v_result->>'state' is distinct from 'draft_saved' then raise exception 'YW607 canonical repeat draft failed';end if;
  update public.ywi_607_closeout_offers set repeat_draft_id=v_draft where id=o.id;
  return jsonb_build_object('state','repeat_draft_saved','draft_id',v_draft,'replayed',false,'billing_performed',false);
 end if;
 if p_action='closeout_feedback' then
  if p_customer_company is distinct from p_company or p_role not in ('manager','property_owner') or o.customer_id<>p_actor or o.offered_by<>p_owner or o.signoff_id is null or o.responded_at is null or o.revoked_at is not null then raise exception 'YW607 current assigned customer and recorded closeout required' using errcode='42501';end if;
  v_op:=(p_payload->>'operation_id')::uuid;v_rating:=(p_payload->>'rating')::integer;v_note:=nullif(btrim(p_payload->>'note'),'');
  if v_op is null or v_rating is null or v_rating not between 1 and 5 or length(v_note)>1000 or p_payload->>'snapshot_sha256' is distinct from o.snapshot_sha256 then raise exception 'YW607 exact closeout version and private rating required';end if;
  if not exists(select 1 from public.work_order_customer_closeout_signoffs x where x.id=o.signoff_id and x.closeout_package_id=o.closeout_package_id and x.quote_package_id=o.quote_package_id and x.signoff_status=case when o.decision='accept' then 'signed' else 'declined' end) then raise exception 'YW607 original signoff provenance required';end if;
  if o.feedback_at is not null then
   if o.feedback_operation_id=v_op and o.feedback_rating=v_rating and o.feedback_note is not distinct from v_note then return jsonb_build_object('state','closeout_feedback_recorded','replayed',true,'message_sent',false,'billing_performed',false);end if;
   raise exception 'YW607 recorded feedback is immutable';
  end if;
  update public.ywi_607_closeout_offers set feedback_operation_id=v_op,feedback_rating=v_rating,feedback_note=v_note,feedback_at=now() where id=o.id;
  return jsonb_build_object('state','closeout_feedback_recorded','replayed',false,'message_sent',false,'billing_performed',false);
 end if;
 if p_action<>'closeout_respond' or p_customer_company is distinct from p_company or p_role not in ('manager','property_owner') or o.customer_id<>p_actor then raise exception 'YW607 assigned customer authority required' using errcode='42501';end if;
 v_op:=(p_payload->>'operation_id')::uuid;v_decision:=p_payload->>'decision';v_name:=btrim(p_payload->>'signer_name');v_note:=nullif(btrim(p_payload->>'note'),'');
 if v_op is null or v_decision is null or v_decision not in ('accept','dispute') or v_name is null or length(v_name) not between 2 and 120 or (v_note is not null and length(v_note)>1000) or (v_decision='dispute' and (v_note is null or length(v_note)<8)) or p_payload->>'snapshot_sha256' is distinct from o.snapshot_sha256 then raise exception 'YW607 exact displayed version, name and decision required';end if;
 if o.responded_at is not null then
  if o.response_operation_id=v_op and o.decision=v_decision and o.signer_name=v_name and o.customer_note is not distinct from v_note then return jsonb_build_object('state','closeout_responded','signoff_id',o.signoff_id,'decision',o.decision,'replayed',true,'billing_performed',false,'message_sent',false);end if;
  raise exception 'YW607 completed signoff is immutable';
 end if;
 if o.revoked_at is not null or o.expires_at<=now() or o.offered_by<>p_owner then raise exception 'YW607 expired or revoked offer' using errcode='42501';end if;
 perform 1 from public.work_orders w where w.id=o.work_order_id and w.company_id=p_company and w.client_id=p_client and w.client_site_id=p_site for update;
 if not found then raise exception 'YW607 original work authority required' using errcode='42501';end if;
 perform 1 from public.work_order_closeout_packages cp where cp.id=o.closeout_package_id and cp.work_order_id=o.work_order_id for update;
 if not found then raise exception 'YW607 original closeout required' using errcode='42501';end if;
 v_snapshot:=yw602_private.closeout_snapshot_607(p_company,p_site,p_client,o.zone_id,o.work_order_id,o.closeout_package_id,o.quote_package_id);
 if v_snapshot is distinct from o.snapshot then raise exception 'YW607 source closeout changed or no longer eligible; request a new review';end if;
 -- Use the exact original signoff record, not the legacy quote RPC that selects the newest work order and queues messages.
 insert into public.work_order_customer_closeout_signoffs(closeout_package_id,quote_package_id,signoff_status,signer_name,customer_note)
 values(o.closeout_package_id,o.quote_package_id,case when v_decision='accept' then 'signed' else 'declined' end,v_name,v_note) returning id into v_signoff;
 if v_decision='accept' then
  update public.work_order_closeout_packages set customer_signoff_status='signed',signed_off_by_name=v_name,signed_off_by_email=null,signed_off_at=now(),updated_at=now() where id=o.closeout_package_id;
 else
  update public.work_order_closeout_packages set customer_signoff_status='declined',closeout_status='rework_required',invoice_readiness_status='blocked',review_request_status='cancelled',customer_change_request_note=v_note,updated_at=now() where id=o.closeout_package_id;
  update public.work_order_review_requests set request_status='cancelled',updated_at=now() where closeout_package_id=o.closeout_package_id and request_status<>'sent';
 end if;
 update public.ywi_607_closeout_offers set response_operation_id=v_op,decision=v_decision,signer_name=v_name,customer_note=v_note,signoff_id=v_signoff,responded_at=now() where id=o.id;
 return jsonb_build_object('state','closeout_responded','signoff_id',v_signoff,'decision',v_decision,'replayed',false,'billing_performed',false,'message_sent',false);
end;$action$;
revoke all on function yw602_private.closeout_action_607(uuid,uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
create or replace function yw602_private.property_portal(actor uuid,customer_company uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare
 company uuid; site uuid; zone uuid; work uuid; target uuid;
 owner_id uuid; actor_role text; client uuid; req public.ywi_602_property_changes%rowtype;
 q public.ywi_602_change_quotes%rowtype; d public.ywi_602_change_decisions%rowtype;
 v integer; result jsonb; nonce uuid; body text; role_value text; exp timestamptz; cap bigint; budget bigint; spent bigint; can_approve boolean:=false;
 draft public.ywi_604_service_drafts%rowtype; draft_id uuid; draft_revision integer; mode_value text; module_value text; measure numeric; unit_value text; season_value text; draft_description text; draft_result jsonb;
 pricing jsonb; existing_pricing public.ywi_605_quote_pricing%rowtype; quote_terms text;
 issue public.ywi_606_service_issues%rowtype; issue_event public.ywi_606_issue_events%rowtype; issue_id uuid; v_issue_op uuid; issue_kind text; issue_priority text; issue_state text; issue_note text; next_revision integer;
 canonical public.change_orders%rowtype; handoff public.ywi_602_change_handoffs%rowtype;
begin
 if actor is null then raise exception 'YW602 verified identity required' using errcode='42501';end if;
 if customer_company is not null and p_action not in ('list','overview','request','decide','draft_save','draft_submit','issue_report','issue_withdraw','closeout_respond','closeout_feedback','closeout_repeat_draft') then raise exception 'YW602 customer action denied' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>12000 then
 raise exception 'YW602 invalid request';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into result from (
   select l.company_id,l.client_site_id as site_id,c.name as company_name,s.site_name,
   case when customer_company is null then 'owner' else a.access_role end as access_role
   from public.ywi_company_site_links_422 l
   join public.ywi_companies c on c.id=l.company_id
   join public.client_sites s on s.id=l.client_site_id and s.client_id=l.client_id and s.is_active=true
   join public.ywi_company_client_links_422 cl on cl.company_id=l.company_id and cl.client_id=l.client_id
   left join public.ywi_602_property_access a on a.company_id=l.company_id and a.site_id=s.id and a.user_id=actor and a.approved_by=c.owner_user_id and a.revoked_at is null and a.expires_at>now()
   where ((customer_company is null and c.owner_user_id=actor) or (c.id=customer_company and a.user_id is not null))
   and not exists(select 1 from public.ywi_company_site_links_422 other where other.client_site_id=s.id and other.company_id<>c.id)
   order by c.name,s.site_name,s.id limit 101
  ) r;
  if jsonb_array_length(result)>100 then raise exception 'YW602 bounded roster exceeded';end if;
  return jsonb_build_object('state','authorized_properties','properties',result);
 end if;
 company:=(p_payload->>'company_id')::uuid;site:=(p_payload->>'site_id')::uuid;
 if customer_company is not null and customer_company is distinct from company then raise exception 'YW603 foreign tenant denied' using errcode='42501';end if;
 select c.owner_user_id into owner_id from public.ywi_companies c where c.id=company for update;
 if owner_id is null then raise exception 'YW602 tenant authority required' using errcode='42501';end if;
 select l.client_id into client from public.ywi_company_site_links_422 l
 join public.client_sites s on s.id=l.client_site_id and s.client_id=l.client_id and s.is_active=true
 join public.ywi_company_client_links_422 cl on cl.company_id=l.company_id and cl.client_id=l.client_id
 where l.company_id=company and l.client_site_id=site
 and not exists(select 1 from public.ywi_company_site_links_422 other where other.client_site_id=site and other.company_id<>company);
 if client is null then raise exception 'YW602 property authority required' using errcode='42501';end if;
 if customer_company is null and owner_id=actor then actor_role:='owner';
 elsif customer_company=company and exists(select 1 from public.ywi_602_customer_identities i where i.id=actor and i.company_id=company and i.issued_by=owner_id and i.revoked_at is null and i.expires_at>now()) then select a.access_role into actor_role from public.ywi_602_property_access a
 where a.company_id=company and a.site_id=site and a.user_id=actor and a.approved_by=owner_id
 and a.revoked_at is null and a.expires_at>now();end if;
 if actor_role is null then raise exception 'YW602 property access required' using errcode='42501';end if;
 if customer_company is not null then
  select l.per_quote_cents,l.total_cents into cap,budget from public.ywi_603_approval_limits l
  where l.company_id=company and l.site_id=site and l.customer_id=actor and l.expires_at>now() and l.approved_by=owner_id;
  can_approve:=actor_role in ('payer','manager','property_owner') and cap is not null and budget is not null;
  if can_approve then select coalesce(sum(qx.total_cents),0) into spent from public.ywi_602_change_decisions dx join public.ywi_602_change_quotes qx on qx.request_id=dx.request_id and qx.version=dx.version join public.ywi_602_property_changes rx on rx.id=dx.request_id where rx.company_id=company and rx.site_id=site and dx.decided_by=actor and dx.decision='accept';end if;
 end if;
 if p_action in ('closeout_offer','closeout_respond','closeout_revoke','closeout_feedback','closeout_repeat_draft') then
  return yw602_private.closeout_action_607(actor,customer_company,company,site,client,owner_id,actor_role,p_action,p_payload);
 end if;
 if p_action='approval_limit' then
  if actor_role<>'owner' or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW603 owner confirmation required' using errcode='42501';end if;
  target:=(p_payload->>'user_id')::uuid; cap:=(p_payload->>'per_quote_cents')::bigint;budget:=(p_payload->>'total_cents')::bigint;exp:=(p_payload->>'expires_at')::timestamptz;
  if cap is null or budget is null or cap<0 or budget<cap or budget>100000000 or exp is null or exp<=now() or not exists(select 1 from public.ywi_602_property_access a where a.company_id=company and a.site_id=site and a.user_id=target and a.approved_by=owner_id and a.revoked_at is null and a.expires_at>=exp and a.access_role in ('payer','manager','property_owner')) then raise exception 'YW603 valid scoped grant and bounded limit required';end if;
  insert into public.ywi_603_approval_limits(company_id,site_id,customer_id,per_quote_cents,total_cents,expires_at,approved_by) values(company,site,target,cap,budget,exp,actor)
  on conflict(company_id,site_id,customer_id) do update set per_quote_cents=excluded.per_quote_cents,total_cents=excluded.total_cents,expires_at=excluded.expires_at,approved_by=actor,updated_at=now();
  return jsonb_build_object('state','approval_limit_saved');
 end if;

 if p_action='customer_create' then
  if actor_role<>'owner' or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW602 confirmed owner required' using errcode='42501';end if;
  body:=encode(extensions.gen_random_bytes(32),'hex');
  insert into public.ywi_602_customer_identities(company_id,label,token_hash,issued_by,expires_at)
  values(company,btrim(p_payload->>'label'),extensions.digest(body,'sha256'),actor,now()+interval '7 days') returning id into target;
  return jsonb_build_object('state','customer_created','customer_id',target,'access_code',body);
 end if;
 if p_action='customer_rotate' or p_action='customer_disable' then
  if actor_role<>'owner' or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW602 confirmed owner required' using errcode='42501';end if;
  target:=(p_payload->>'user_id')::uuid;
  if not exists(select 1 from public.ywi_602_customer_identities i where i.id=target and i.company_id=company and i.issued_by=owner_id) then raise exception 'YW602 customer authority required' using errcode='42501';end if;
  if p_action='customer_disable' then
   update public.ywi_602_customer_identities set revoked_at=now() where id=target and company_id=company;
   return jsonb_build_object('state','customer_disabled');
  end if;
  body:=encode(extensions.gen_random_bytes(32),'hex');
  update public.ywi_602_customer_identities set token_hash=extensions.digest(body,'sha256'),expires_at=now()+interval '7 days',revoked_at=null where id=target and company_id=company;
  return jsonb_build_object('state','customer_rotated','customer_id',target,'access_code',body);
 end if;
 if p_action='grant' or p_action='revoke' then
  if actor_role<>'owner' then raise exception 'YW602 owner required' using errcode='42501';end if;
  target:=(p_payload->>'user_id')::uuid;
  if not exists(select 1 from public.ywi_602_customer_identities i where i.id=target and i.company_id=company and i.issued_by=owner_id) then raise exception 'YW602 separate customer identity required';end if;
  delete from public.ywi_603_approval_limits l where l.company_id=company and l.site_id=site and l.customer_id=target;
  if p_action='revoke' then
   update public.ywi_602_property_access a set revoked_at=now() where a.company_id=company and a.site_id=site and a.user_id=target and a.revoked_at is null;
   return jsonb_build_object('state','revoked');
  end if;
  role_value:=p_payload->>'access_role';exp:=(p_payload->>'expires_at')::timestamptz;
  if role_value is null or role_value not in ('manager','payer','resident','property_owner','site_contact') or exp is null or exp<=now() or exp>now()+interval '365 days' or p_payload->>'confirmed' is distinct from 'true'
  then raise exception 'YW602 explicit time-bounded property grant required';end if;
  insert into public.ywi_602_property_access(company_id,site_id,user_id,access_role,approved_by,expires_at)
  values(company,site,target,role_value,actor,exp)
  on conflict(company_id,site_id,user_id) do update set access_role=excluded.access_role,approved_by=excluded.approved_by,approved_at=now(),expires_at=excluded.expires_at,revoked_at=null;
  return jsonb_build_object('state','granted');
 end if;

 if p_action in ('draft_save','draft_submit','draft_link') then
  if actor_role='site_contact' or (p_action='draft_link' and actor_role<>'owner') then raise exception 'YW604 request authority required' using errcode='42501';end if;
  draft_id:=(p_payload->>'draft_id')::uuid;
  draft_revision:=(p_payload->>'expected_revision')::integer;
  if draft_id is null or draft_revision is null or draft_revision<0 then raise exception 'YW604 draft identity and revision required';end if;
  select * into draft from public.ywi_604_service_drafts x where x.id=draft_id and x.company_id=company and x.site_id=site;
  if draft.id is not null and not ((draft.actor_id=actor and draft.customer_actor=(customer_company is not null)) or (p_action='draft_link' and actor_role='owner' and draft.submitted_at is not null)) then raise exception 'YW604 draft authority required' using errcode='42501';end if;
  if p_action='draft_save' then
   zone:=(p_payload->>'zone_id')::uuid; work:=nullif(p_payload->>'work_order_id','')::uuid;
   mode_value:=p_payload->>'mode';module_value:=nullif(p_payload->>'module_key','');measure:=(p_payload->>'quantity')::numeric;unit_value:=p_payload->>'unit';season_value:=p_payload->>'season';draft_description:=btrim(p_payload->>'description');
   if mode_value is null or mode_value not in ('guided','custom') or (mode_value='guided' and module_value is null) or (module_value is not null and not exists(select 1 from public.ywi_company_service_modules m where m.company_id=company and m.module_key=module_value and m.enabled=true)) then raise exception 'YW604 enabled company service required';end if;
   if not exists(select 1 from public.client_site_zones z where z.id=zone and z.client_site_id=site and z.is_active=true) or (work is not null and not exists(select 1 from public.work_orders w where w.id=work and w.company_id=company and w.client_id=client and w.client_site_id=site)) then raise exception 'YW604 original property zone or work order required' using errcode='42501';end if;
   if measure is null or measure<=0 or measure>1000000 or scale(measure)>3 or unit_value is null or unit_value not in ('visit','sq_ft','sq_m','linear_ft','linear_m','cubic_yard','cubic_m','hours','each') or season_value is null or season_value not in ('unspecified','spring','summer','autumn','winter') or draft_description is null or length(draft_description) not between 8 and 1000 then raise exception 'YW604 bounded measurement and scope required';end if;
   if draft.id is not null and draft.revision=draft_revision+1 and draft.submitted_at is null and draft.zone_id=zone and draft.work_order_id is not distinct from work and draft.mode=mode_value and draft.module_key is not distinct from module_value and draft.quantity=measure and draft.unit=unit_value and draft.season=season_value and draft.description=draft_description then return jsonb_build_object('state','draft_saved','draft_id',draft_id,'revision',draft.revision,'replayed',true);end if;
   if (draft.id is null and draft_revision<>0) or (draft.id is not null and (draft.revision<>draft_revision or draft.submitted_at is not null)) then raise exception 'YW604 stale or submitted draft';end if;
   if draft.id is null then
    insert into public.ywi_604_service_drafts(id,company_id,site_id,zone_id,work_order_id,actor_id,customer_actor,mode,module_key,quantity,unit,season,description,revision) values(draft_id,company,site,zone,work,actor,customer_company is not null,mode_value,module_value,measure,unit_value,season_value,draft_description,1);
   else
    update public.ywi_604_service_drafts x set zone_id=zone,work_order_id=work,mode=mode_value,module_key=module_value,quantity=measure,unit=unit_value,season=season_value,description=draft_description,revision=x.revision+1,updated_at=now() where x.id=draft_id;
   end if;
   return jsonb_build_object('state','draft_saved','draft_id',draft_id,'revision',draft_revision+1,'replayed',false);
  end if;
  if draft.id is null or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW604 explicit request confirmation required';end if;
  if p_action='draft_submit' and draft.submitted_at is not null and draft.revision=draft_revision+1 then return jsonb_build_object('state','draft_submitted','draft_id',draft.id,'revision',draft.revision,'request_id',draft.request_id,'replayed',true,'billing_performed',false);end if;
  if p_action='draft_link' and draft.request_id is not null and draft.revision=draft_revision+1 and draft.work_order_id=(p_payload->>'work_order_id')::uuid then return jsonb_build_object('state','draft_linked','request_id',draft.request_id,'revision',draft.revision,'replayed',true);end if;
  if draft.revision<>draft_revision then raise exception 'YW604 stale draft revision';end if;
  if (p_action='draft_submit' and draft.submitted_at is not null) or (p_action='draft_link' and (draft.submitted_at is null or draft.request_id is not null)) then raise exception 'YW604 draft transition denied';end if;
  if draft.module_key is not null and not exists(select 1 from public.ywi_company_service_modules m where m.company_id=company and m.module_key=draft.module_key and m.enabled=true) then raise exception 'YW604 service no longer enabled';end if;
  if not exists(select 1 from public.client_site_zones z where z.id=draft.zone_id and z.client_site_id=site and z.is_active=true) then raise exception 'YW604 zone no longer active' using errcode='42501';end if;
  work:=case when p_action='draft_link' then (p_payload->>'work_order_id')::uuid else draft.work_order_id end;
  if work is not null then
   if not exists(select 1 from public.work_orders w where w.id=work and w.company_id=company and w.client_id=client and w.client_site_id=site) then raise exception 'YW604 original work order required' using errcode='42501';end if;
   draft_result:=yw602_private.property_portal(actor,customer_company,'request',jsonb_build_object('company_id',company,'site_id',site,'zone_id',draft.zone_id,'work_order_id',work,'nonce',draft.id,'description',draft.description||' | '||draft.mode||' / '||coalesce(draft.module_key,'custom')||' / '||draft.quantity||' '||draft.unit||' / preferred season: '||draft.season));
   if draft_result->>'state'<>'request_saved' then raise exception 'YW604 original request failed';end if;
  elsif p_action='draft_link' then raise exception 'YW604 choose existing work order';end if;
  update public.ywi_604_service_drafts x set work_order_id=work,request_id=(draft_result->>'request_id')::uuid,submitted_at=coalesce(x.submitted_at,now()),revision=x.revision+1,updated_at=now() where x.id=draft.id returning * into draft;
  return jsonb_build_object('state',case when p_action='draft_link' then 'draft_linked' else 'draft_submitted' end,'draft_id',draft.id,'request_id',draft.request_id,'revision',draft.revision,'replayed',false,'billing_performed',false);
 end if;
 if p_action in ('issue_report','issue_withdraw','issue_triage','issue_link') then
  if actor_role='site_contact' or (p_action in ('issue_triage','issue_link') and actor_role<>'owner') then raise exception 'YW606 scoped service issue authority required' using errcode='42501';end if;
  issue_id:=(p_payload->>'issue_id')::uuid;v_issue_op:=(p_payload->>'operation_id')::uuid;
  next_revision:=(p_payload->>'expected_revision')::integer;
  if issue_id is null or v_issue_op is null or next_revision is null or next_revision<0 or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW606 issue identity, version and confirmation required';end if;
  select * into issue from public.ywi_606_service_issues i where i.id=issue_id and i.company_id=company and i.site_id=site;
  if p_action='issue_report' then
   zone:=(p_payload->>'zone_id')::uuid;work:=nullif(p_payload->>'work_order_id','')::uuid;
   issue_kind:=p_payload->>'kind';issue_priority:=p_payload->>'priority';issue_note:=btrim(p_payload->>'description');
   if issue_kind is null or issue_kind not in ('maintenance','damage','service_request','safety_concern','other') or issue_priority is null or issue_priority not in ('routine','priority','urgent') or issue_note is null or length(issue_note) not between 8 and 1000 or next_revision<>0 then raise exception 'YW606 issue scope required';end if;
   if not exists(select 1 from public.client_site_zones z where z.id=zone and z.client_site_id=site and z.is_active=true) or (work is not null and not exists(select 1 from public.work_orders w where w.id=work and w.company_id=company and w.client_id=client and w.client_site_id=site)) then raise exception 'YW606 current zone or work authority required' using errcode='42501';end if;
   if issue.id is not null then
    if issue.reported_by=actor and issue.customer_actor=(customer_company is not null) and issue.zone_id=zone and issue.kind=issue_kind and issue.priority=issue_priority and issue.description=issue_note and exists(select 1 from public.ywi_606_issue_events e where e.issue_id=issue.id and e.operation_id=v_issue_op and e.revision=1 and e.event_kind='report' and e.linked_work_order_id is not distinct from work) then return jsonb_build_object('state','issue_reported','issue_id',issue.id,'revision',issue.revision,'replayed',true);end if;
    raise exception 'YW606 issue identity conflict';
   end if;
   insert into public.ywi_606_service_issues(id,company_id,site_id,zone_id,work_order_id,reported_by,customer_actor,kind,priority,description,status,revision) values(issue_id,company,site,zone,work,actor,customer_company is not null,issue_kind,issue_priority,issue_note,'reported',1);
   insert into public.ywi_606_issue_events(issue_id,revision,operation_id,actor_id,customer_actor,previous_status,next_status,note,event_kind,linked_work_order_id) values(issue_id,1,v_issue_op,actor,customer_company is not null,null,'reported',null,'report',work);
   return jsonb_build_object('state','issue_reported','issue_id',issue_id,'revision',1,'replayed',false,'billing_performed',false);
  end if;
  if issue.id is null or not exists(select 1 from public.client_site_zones z where z.id=issue.zone_id and z.client_site_id=site and z.is_active=true) or (issue.work_order_id is not null and not exists(select 1 from public.work_orders w where w.id=issue.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site)) then raise exception 'YW606 current issue authority required' using errcode='42501';end if;
  if p_action='issue_link' then
   work:=(p_payload->>'work_order_id')::uuid;issue_note:=btrim(p_payload->>'note');
   if work is null or issue_note is null or length(issue_note) not between 8 and 500 then raise exception 'YW606 existing work order and customer-safe reason required';end if;
   if not exists(select 1 from public.work_orders w where w.id=work and w.company_id=company and w.client_id=client and w.client_site_id=site and lower(w.status) not in ('cancelled','void','completed')) then raise exception 'YW606 current original work order required' using errcode='42501';end if;
   select * into issue_event from public.ywi_606_issue_events e where e.issue_id=issue.id and e.operation_id=v_issue_op;
   if issue_event.issue_id is not null then
    if issue_event.event_kind='work_link' and issue_event.actor_id=actor and issue_event.customer_actor=false and issue_event.revision=next_revision+1 and issue_event.linked_work_order_id=work and issue_event.note=issue_note then return jsonb_build_object('state','issue_updated','issue_id',issue.id,'revision',issue.revision,'replayed',true,'billing_performed',false);end if;
    raise exception 'YW606 operation reference conflict';
   end if;
   if issue.revision<>next_revision or issue.work_order_id is not null or issue.status not in ('reported','acknowledged') then raise exception 'YW606 issue cannot be linked or revision stale';end if;
   insert into public.ywi_606_issue_events(issue_id,revision,operation_id,actor_id,customer_actor,previous_status,next_status,note,event_kind,linked_work_order_id) values(issue.id,issue.revision+1,v_issue_op,actor,false,issue.status,issue.status,issue_note,'work_link',work);
   update public.ywi_606_service_issues i set work_order_id=work,revision=i.revision+1,updated_at=now() where i.id=issue.id;
   return jsonb_build_object('state','issue_updated','issue_id',issue.id,'revision',issue.revision+1,'replayed',false,'billing_performed',false);
  end if;
  if p_action='issue_withdraw' and (issue.reported_by<>actor or issue.customer_actor is distinct from (customer_company is not null)) then raise exception 'YW606 original reporter required' using errcode='42501';end if;
  issue_state:=case when p_action='issue_withdraw' then 'withdrawn' else p_payload->>'status' end;
  issue_note:=nullif(btrim(p_payload->>'note'),'');
  if issue_note is null or length(issue_note) not between 8 and 500 then raise exception 'YW606 customer-safe transition reason required';end if;
  select * into issue_event from public.ywi_606_issue_events e where e.issue_id=issue.id and e.operation_id=v_issue_op;
  if issue_event.issue_id is not null then
   if issue_event.event_kind='status' and issue_event.actor_id=actor and issue_event.customer_actor=(customer_company is not null) and issue_event.revision=next_revision+1 and issue_event.next_status=issue_state and issue_event.note=issue_note then return jsonb_build_object('state','issue_updated','issue_id',issue.id,'revision',issue.revision,'replayed',true);end if;
   raise exception 'YW606 operation reference conflict';
  end if;
  if issue.revision<>next_revision then raise exception 'YW606 stale issue revision';end if;
  if not coalesce((p_action='issue_withdraw' and issue.status in ('reported','acknowledged')) or (p_action='issue_triage' and ((issue.status='reported' and issue_state='acknowledged') or (issue.status='acknowledged' and issue_state='scheduled') or (issue.status='scheduled' and issue_state='in_progress') or (issue.status='in_progress' and issue_state='completed') or (issue.status='completed' and issue_state='closed'))),false) then raise exception 'YW606 issue transition denied';end if;
  if issue_state in ('scheduled','in_progress','completed') and issue.work_order_id is null then raise exception 'YW606 existing work order required; no automatic scheduling';end if;
  -- Mirror actual original work-order lifecycle rather than letting an issue status manufacture field activity.
  if issue_state in ('scheduled','in_progress','completed') and not exists(select 1 from public.work_orders w where w.id=issue.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site and lower(w.status)=issue_state) then raise exception 'YW606 corresponding original work order status required';end if;
  insert into public.ywi_606_issue_events(issue_id,revision,operation_id,actor_id,customer_actor,previous_status,next_status,note) values(issue.id,issue.revision+1,v_issue_op,actor,customer_company is not null,issue.status,issue_state,issue_note);
  update public.ywi_606_service_issues i set status=issue_state,revision=i.revision+1,updated_at=now() where i.id=issue.id;
  return jsonb_build_object('state','issue_updated','issue_id',issue.id,'revision',issue.revision+1,'replayed',false,'billing_performed',false);
 end if;
 if p_action='overview' then
  select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into result from (
   select z.id,z.zone_name,z.zone_type,z.sort_order,l.x,l.y,l.w,l.h,l.revision
   from public.client_site_zones z left join public.ywi_602_zone_layouts l on l.company_id=company and l.site_id=site and l.zone_id=z.id
   where z.client_site_id=site and z.is_active=true order by z.sort_order,z.id limit 101
  ) r;
  if jsonb_array_length(result)>100 then raise exception 'YW602 zone limit exceeded';end if;
  return jsonb_build_object('state','property_overview','itemized_quote_enabled',true,'company_id',company,'site_id',site,'access_role',actor_role,'can_approve',can_approve,'per_quote_cents',cap,'approval_budget_cents',budget,'approval_remaining_cents',case when can_approve then greatest(0,budget-spent) else null end,'zones',result,
  'closeout_reviews',yw602_private.closeout_overview_607(actor,customer_company,company,site,client,actor_role),
  'invoice_refs',yw602_private.invoice_refs_607(company,site,client,actor_role),
  'original_scope_refs',yw602_private.original_scope_refs_607(company,site,client,actor_role),
  'service_issues',(select coalesce(jsonb_agg(to_jsonb(k)),'[]'::jsonb) from (select i.id,i.zone_id,i.work_order_id,i.kind,i.priority,i.description,i.status,i.revision,i.created_at,i.updated_at,(i.reported_by=actor and i.customer_actor=(customer_company is not null)) as own_report,(select coalesce(jsonb_agg(jsonb_build_object('revision',e.revision,'status',e.next_status,'event_kind',e.event_kind,'note',e.note,'recorded_at',e.recorded_at) order by e.revision),'[]'::jsonb) from public.ywi_606_issue_events e where e.issue_id=i.id) as timeline from public.ywi_606_service_issues i where i.company_id=company and i.site_id=site and exists(select 1 from public.client_site_zones z where z.id=i.zone_id and z.client_site_id=site and z.is_active=true) and (i.work_order_id is null or exists(select 1 from public.work_orders w where w.id=i.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site)) and (actor_role='owner' or (i.reported_by=actor and i.customer_actor=(customer_company is not null))) order by i.updated_at desc limit 100) k),
  'service_modules',(select coalesce(jsonb_agg(m.module_key order by m.module_key),'[]'::jsonb) from public.ywi_company_service_modules m where m.company_id=company and m.enabled=true),
  'service_drafts',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from (select dr.id,dr.zone_id,dr.work_order_id,dr.mode,dr.module_key,dr.quantity,dr.unit,dr.season,dr.description,dr.revision,dr.submitted_at,dr.request_id from public.ywi_604_service_drafts dr where dr.company_id=company and dr.site_id=site and exists(select 1 from public.client_site_zones z where z.id=dr.zone_id and z.client_site_id=site and z.is_active=true) and (dr.work_order_id is null or exists(select 1 from public.work_orders w where w.id=dr.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site)) and ((dr.actor_id=actor and dr.customer_actor=(customer_company is not null)) or (actor_role='owner' and dr.submitted_at is not null)) order by dr.updated_at desc limit 100) x),
  'work_orders',(select coalesce(jsonb_agg(to_jsonb(w)),'[]'::jsonb) from
    (select wo.id,wo.work_order_number,wo.status from public.work_orders wo
    where wo.company_id=company and wo.client_site_id=site and wo.client_id=client
    order by wo.created_at desc,wo.id limit 100) w),
  'customers',case when actor_role='owner' then (select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from (select ci.id,ci.label,ci.expires_at,ci.revoked_at,a.access_role,a.expires_at as property_expires_at,a.revoked_at as property_revoked_at,(select to_jsonb(l)-'approved_by' from public.ywi_603_approval_limits l where l.company_id=company and l.site_id=site and l.customer_id=ci.id) as approval_limit from public.ywi_602_customer_identities ci left join public.ywi_602_property_access a on a.company_id=company and a.site_id=site and a.user_id=ci.id where ci.company_id=company and ci.issued_by=owner_id order by ci.created_at desc limit 100) i) else '[]'::jsonb end,
  'changes',(select coalesce(jsonb_agg(to_jsonb(ch)),'[]'::jsonb) from (
   select r.id,r.zone_id,r.work_order_id,r.description,r.requested_at,
   q1.version,q1.scope,q1.quantity,q1.unit,
   case when actor_role='owner' or can_approve then q1.total_cents else null end as total_cents,
   case when actor_role='owner' or can_approve then (select jsonb_build_object('lines',p.lines,'subtotal_cents',p.subtotal_cents,'tax_cents',p.tax_cents,'total_cents',p.total_cents,'deposit_cents',p.deposit_cents,'deposit_bps',p.deposit_bps,'terms',p.terms) from public.ywi_605_quote_pricing p where p.request_id=r.id and p.version=q1.version) else null end as itemized_pricing,
   q1.expires_at,(select h.change_order_id from public.ywi_602_change_handoffs h where h.request_id=r.id and actor_role='owner') as canonical_change_order_id,case when d1.decision='accept' then 'customer_accepted' when d1.decision='decline' then 'customer_declined'
   when q1.version is null then 'requested' when q1.expires_at<=now() then 'quote_expired' else 'awaiting_payer_approval' end as state
   from public.ywi_602_property_changes r
   left join lateral(select q2.* from public.ywi_602_change_quotes q2 where q2.request_id=r.id order by q2.version desc limit 1) q1 on true
   left join public.ywi_602_change_decisions d1 on d1.request_id=r.id and d1.version=q1.version
   where r.company_id=company and r.site_id=site and exists(select 1 from public.client_site_zones z where z.id=r.zone_id and z.client_site_id=site and z.is_active=true) and exists(select 1 from public.work_orders w where w.id=r.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site) order by r.requested_at desc,r.id limit 100
  ) ch),'billing_performed',false);
 end if;
 if p_action in ('layout','request') then
  zone:=(p_payload->>'zone_id')::uuid;
  if not exists(select 1 from public.client_site_zones z where z.id=zone and z.client_site_id=site and z.is_active=true)
  then raise exception 'YW602 zone authority required' using errcode='42501';end if;
 end if;
 if p_action='layout' then
  if actor_role<>'owner' then raise exception 'YW602 owner required' using errcode='42501';end if;
  v:=coalesce((p_payload->>'expected_revision')::integer,0);
  if coalesce((select l.revision from public.ywi_602_zone_layouts l where l.company_id=company and l.site_id=site and l.zone_id=zone),0)<>v then
  raise exception 'YW602 stale layout revision';end if;
  insert into public.ywi_602_zone_layouts(company_id,site_id,zone_id,x,y,w,h,revision,updated_by)
  values(company,site,zone,(p_payload->>'x')::integer,(p_payload->>'y')::integer,(p_payload->>'w')::integer,(p_payload->>'h')::integer,v+1,actor)
  on conflict(company_id,site_id,zone_id) do update set x=excluded.x,y=excluded.y,w=excluded.w,h=excluded.h,revision=excluded.revision,updated_by=actor,updated_at=now();
  return jsonb_build_object('state','layout_saved','revision',v+1);
 end if;
 if p_action='request' then
  if actor_role='site_contact' then raise exception 'YW603 site contact is read-only' using errcode='42501';end if;
  work:=(p_payload->>'work_order_id')::uuid;nonce:=(p_payload->>'nonce')::uuid;body:=btrim(p_payload->>'description');
  if nonce is null or body is null or length(body) not between 8 and 1500 then raise exception 'YW602 description and operation reference required';end if;
  if not exists(select 1 from public.work_orders w where w.id=work and w.company_id=company and w.client_id=client and w.client_site_id=site)
  then raise exception 'YW602 work order authority required' using errcode='42501';end if;
  select * into req from public.ywi_602_property_changes r where r.company_id=company and r.site_id=site and r.requested_by=actor and r.requested_by_customer=(customer_company is not null) and r.request_nonce=nonce;
  if req.id is not null then
   if req.zone_id<>zone or req.work_order_id<>work or req.description<>body then raise exception 'YW602 operation reference conflict';end if;
   return jsonb_build_object('state','request_saved','request_id',req.id,'replayed',true);
  end if;
  insert into public.ywi_602_property_changes(company_id,site_id,zone_id,work_order_id,requested_by,requested_by_customer,request_nonce,description)
  values(company,site,zone,work,actor,customer_company is not null,nonce,body) returning * into req;
  return jsonb_build_object('state','request_saved','request_id',req.id,'replayed',false);
 end if;
 select * into req from public.ywi_602_property_changes r where r.id=(p_payload->>'request_id')::uuid and r.company_id=company and r.site_id=site;
 if req.id is null or not exists(select 1 from public.work_orders w where w.id=req.work_order_id and w.company_id=company and w.client_id=client and w.client_site_id=site)
 or not exists(select 1 from public.client_site_zones z where z.id=req.zone_id and z.client_site_id=site and z.is_active=true)
 then raise exception 'YW602 request authority required' using errcode='42501';end if;
 select * into q from public.ywi_602_change_quotes x where x.request_id=req.id order by x.version desc limit 1;
 v:=coalesce(q.version,0);
 if p_action='quote_itemized' then
  if actor_role<>'owner' or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW605 owner quote confirmation required' using errcode='42501';end if;
  if exists(select 1 from public.ywi_602_change_decisions x where x.request_id=req.id and x.decision='accept') then raise exception 'YW602 accepted scope is immutable';end if;
  pricing:=yw602_private.calculate_quote_605(p_payload->'lines',p_payload->>'deposit_bps');
  quote_terms:=btrim(p_payload->>'terms');body:=btrim(p_payload->>'scope');exp:=(p_payload->>'expires_at')::timestamptz;
  if quote_terms is null or length(quote_terms) not between 8 and 1000 or body is null or length(body) not between 8 and 1500 or exp is null or exp<=now() or exp>now()+interval '30 days' then raise exception 'YW605 scope, terms and expiry required';end if;
  if (p_payload->>'expected_version')::integer=v-1 then
   select * into existing_pricing from public.ywi_605_quote_pricing p where p.request_id=req.id and p.version=v;
   if existing_pricing.request_id is not null and existing_pricing.lines=pricing->'lines' and existing_pricing.deposit_bps=(pricing->>'deposit_bps')::integer and existing_pricing.terms=quote_terms and q.scope=body and q.expires_at=exp then return jsonb_build_object('state','quote_issued','version',v,'replayed',true,'billing_performed',false);end if;
  end if;
  if (p_payload->>'expected_version')::integer is distinct from v then raise exception 'YW602 stale quote revision';end if;
  insert into public.ywi_602_change_quotes(request_id,version,scope,quantity,unit,total_cents,issued_by,expires_at) values(req.id,v+1,body,1,'itemized quote',(pricing->>'total_cents')::bigint,actor,exp);
  insert into public.ywi_605_quote_pricing(request_id,version,lines,subtotal_cents,tax_cents,total_cents,deposit_bps,deposit_cents,terms) values(req.id,v+1,pricing->'lines',(pricing->>'subtotal_cents')::bigint,(pricing->>'tax_cents')::bigint,(pricing->>'total_cents')::bigint,(pricing->>'deposit_bps')::integer,(pricing->>'deposit_cents')::bigint,quote_terms);
  return jsonb_build_object('state','quote_issued','version',v+1,'pricing',pricing,'replayed',false,'billing_performed',false);
 end if;
 if p_action='quote' then
  if exists(select 1 from public.ywi_605_quote_pricing p where p.request_id=req.id) then raise exception 'YW605 itemized quote revision required';end if;
  if actor_role<>'owner' then raise exception 'YW602 owner required' using errcode='42501';end if;
  if exists(select 1 from public.ywi_602_change_decisions x where x.request_id=req.id and x.decision='accept') then raise exception 'YW602 accepted scope is immutable';end if;
  if (p_payload->>'expected_version')::integer is distinct from v then raise exception 'YW602 stale quote revision';end if;
  exp:=(p_payload->>'expires_at')::timestamptz;
  if exp is null or exp<=now() or exp>now()+interval '30 days' then raise exception 'YW602 quote expiry required';end if;
  insert into public.ywi_602_change_quotes(request_id,version,scope,quantity,unit,total_cents,issued_by,expires_at)
  values(req.id,v+1,btrim(p_payload->>'scope'),(p_payload->>'quantity')::numeric,btrim(p_payload->>'unit'),(p_payload->>'total_cents')::bigint,actor,exp);
  return jsonb_build_object('state','quote_issued','version',v+1);
 end if;
 if p_action='handoff' then
  if actor_role<>'owner' or not exists(select 1 from public.profiles p where p.id=actor and p.is_active=true and lower(p.role) in ('site_leader','supervisor','hse','job_admin','admin')) or p_payload->>'confirmed' is distinct from 'true' then
   raise exception 'YW602 original field discovery authority and explicit owner confirmation required' using errcode='42501';end if;
  if v=0 or (p_payload->>'version')::integer is distinct from v then raise exception 'YW602 stale handoff version';end if;
  select * into d from public.ywi_602_change_decisions x where x.request_id=req.id and x.version=v and x.decision='accept';
  if d.request_id is null then raise exception 'YW602 accepted payer decision required';end if;
  select * into handoff from public.ywi_602_change_handoffs h where h.request_id=req.id;
  if handoff.request_id is not null then
   if handoff.version<>v or not exists(select 1 from public.change_orders ch where ch.id=handoff.change_order_id and ch.work_order_id=req.work_order_id) then raise exception 'YW602 canonical handoff mismatch';end if;
   return jsonb_build_object('state','handoff_saved','change_order_id',handoff.change_order_id,'replayed',true,'billing_performed',false);
  end if;
  -- Call the original discovery and evidence RPCs under the original actor rank.
  -- Canonical request remains pending review with zero cost/charge deltas.
  canonical:=public.ywi_rpc_change_order_discovery_save(jsonb_build_object('work_order_id',req.work_order_id,'field_discovery_summary',req.description,'scope_summary',q.scope,'reason','Customer portal accepted quote; office review and tax reconciliation required','notes','YW602 request '||req.id||' version '||v||'; zone '||req.zone_id||'; quantity '||q.quantity||' '||q.unit||'; accepted gross CAD cents '||q.total_cents),actor);
  if canonical.id is null or canonical.work_order_id is distinct from req.work_order_id or canonical.status<>'requested' or canonical.review_status<>'pending' or canonical.customer_authorization_status<>'not_requested' or canonical.scope_application_status<>'not_applied' then raise exception 'YW602 canonical draft mismatch';end if;
  perform public.ywi_rpc_change_order_evidence_save(jsonb_build_object('change_order_id',canonical.id,'evidence_type','customer_message','evidence_reference','YW602:'||req.id||':v'||v,'caption','Recorded independent private customer payer decision; exact accepted gross cents '||q.total_cents,'customer_safe',true,'captured_at',d.decided_at),actor);
  insert into public.ywi_602_change_handoffs(request_id,version,change_order_id,handed_by) values(req.id,v,canonical.id,actor);
  return jsonb_build_object('state','handoff_saved','change_order_id',canonical.id,'replayed',false,'billing_performed',false);
 end if;
 if p_action='decide' then
  if not can_approve or customer_company is null or p_payload->>'confirmed' is distinct from 'true'
  then raise exception 'YW602 separate authorized payer required' using errcode='42501';end if;
  if v=0 or (p_payload->>'version')::integer is distinct from v then raise exception 'YW602 stale quote revision';end if;
  role_value:=p_payload->>'decision';
  if role_value is null or role_value not in ('accept','decline') then raise exception 'YW602 decision required';end if;
  select * into d from public.ywi_602_change_decisions x where x.request_id=req.id and x.version=v;
  if d.request_id is not null then
   if d.decided_by=actor and d.decision=role_value then return jsonb_build_object('state','decision_saved','replayed',true,'decision',d.decision,'version',v);end if;
   raise exception 'YW602 existing decision cannot be replaced';
  end if;
  if q.expires_at<=now() then raise exception 'YW602 quote expired';end if;
  if role_value='accept' then
   select coalesce(sum(qx.total_cents),0) into spent from public.ywi_602_change_decisions dx join public.ywi_602_change_quotes qx on qx.request_id=dx.request_id and qx.version=dx.version join public.ywi_602_property_changes rx on rx.id=dx.request_id where rx.company_id=company and rx.site_id=site and dx.decided_by=actor and dx.decision='accept';
   if q.total_cents>cap or spent+q.total_cents>budget then raise exception 'YW603 spending authority exceeded' using errcode='42501';end if;
  end if;
  insert into public.ywi_602_change_decisions(request_id,version,decision,decided_by) values(req.id,v,role_value,actor);
  return jsonb_build_object('state','decision_saved','replayed',false,'decision',role_value,'version',v,'billing_performed',false);
 end if;
 raise exception 'YW602 unknown action';
end;$fn$;





revoke all on function yw602_private.property_portal(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
create or replace function public.ywi_602_customer_portal(p_access_code text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare customer uuid; tenant uuid; answer jsonb;
begin
 if (select auth.uid()) is not null or p_access_code is null or p_access_code !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('list','overview','request','decide','draft_save','draft_submit','issue_report','issue_withdraw','closeout_respond','closeout_feedback','closeout_repeat_draft')
 then raise exception 'YW602 customer access denied' using errcode='42501';end if;
 select i.id,i.company_id into customer,tenant from public.ywi_602_customer_identities i join public.ywi_companies c on c.id=i.company_id and c.owner_user_id=i.issued_by
 where exists(select 1 from public.profiles p where p.id=i.issued_by and p.is_active=true) and i.token_hash=extensions.digest(p_access_code,'sha256') and i.revoked_at is null and i.expires_at>now();
 if customer is null then raise exception 'YW602 customer access denied' using errcode='42501';end if;
 -- Serialize rotation/revocation and writes, then recheck the exact credential.
 perform 1 from public.ywi_companies c where c.id=tenant for update;
 if not exists(select 1 from public.ywi_602_customer_identities i join public.ywi_companies c on c.id=i.company_id and c.owner_user_id=i.issued_by where i.id=customer and i.company_id=tenant and exists(select 1 from public.profiles p where p.id=i.issued_by and p.is_active=true) and i.token_hash=extensions.digest(p_access_code,'sha256') and i.revoked_at is null and i.expires_at>now())
 then raise exception 'YW602 customer access denied' using errcode='42501';end if;
 answer:=yw602_private.property_portal(customer,tenant,p_action,p_payload);
 return answer||jsonb_build_object('customer_id',customer);
end;$fn$;
revoke all on function public.ywi_602_customer_portal(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_602_customer_portal(text,text,jsonb) to anon;



commit;
