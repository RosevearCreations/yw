begin;
-- Service issues are distinct from financial service requests. Only link an existing authorized job; never create one implicitly.
create table public.ywi_606_service_issues(
 id uuid primary key,company_id uuid not null references public.ywi_companies(id),site_id uuid not null references public.client_sites(id),zone_id uuid not null references public.client_site_zones(id),work_order_id uuid references public.work_orders(id),reported_by uuid not null,customer_actor boolean not null,kind text not null check(kind in ('maintenance','damage','service_request','safety_concern','other')),priority text not null check(priority in ('routine','priority','urgent')),description text not null check(length(description) between 8 and 1000),status text not null check(status in ('reported','acknowledged','scheduled','in_progress','completed','closed','withdrawn')),revision integer not null check(revision>0),created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index ywi_606_service_issues_site on public.ywi_606_service_issues(company_id,site_id,updated_at desc);
create table public.ywi_606_issue_events(
 issue_id uuid not null references public.ywi_606_service_issues(id),revision integer not null,operation_id uuid not null,actor_id uuid not null,customer_actor boolean not null,previous_status text,next_status text not null,note text,event_kind text not null default 'status' check(event_kind in ('report','status','work_link')),linked_work_order_id uuid references public.work_orders(id),recorded_at timestamptz not null default now(),primary key(issue_id,revision),unique(issue_id,operation_id)
);
alter table public.ywi_606_service_issues enable row level security;
alter table public.ywi_606_issue_events enable row level security;
revoke all on public.ywi_606_service_issues,public.ywi_606_issue_events from public,anon,authenticated,service_role;
grant select on public.ywi_606_service_issues,public.ywi_606_issue_events to service_role;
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
 if customer_company is not null and p_action not in ('list','overview','request','decide','draft_save','draft_submit','issue_report','issue_withdraw') then raise exception 'YW602 customer action denied' using errcode='42501';end if;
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
 if (select auth.uid()) is not null or p_access_code is null or p_access_code !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('list','overview','request','decide','draft_save','draft_submit','issue_report','issue_withdraw')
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
