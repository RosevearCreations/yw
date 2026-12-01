begin;
-- YW608 uses the original route, territory, property, dispatch, crew and equipment records.
-- A review is a revision-bound planning artifact, not a second schedule or operational clearance.
-- No road ETA, automatic rescheduling, resource allocation or field release is implied.
create table public.ywi_608_dispatch_reviews (
 id uuid primary key, company_id uuid not null references public.ywi_companies(id),
 anchor_site_id uuid not null references public.client_sites(id),
 route_id uuid not null references public.routes(id),service_date date not null,timezone_name text not null,
 owner_id uuid not null references public.profiles(id),snapshot jsonb not null,
 snapshot_sha256 text not null check(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 decision text check(decision in ('approve_order','reject')),decision_note text,decision_operation_id uuid,
 decided_at timestamptz,canonical_order_applied boolean not null default false,
 check((decision is null and decision_note is null and decision_operation_id is null and decided_at is null and not canonical_order_applied)
 or (decision is not null and decision_note is not null and decision_operation_id is not null and decided_at is not null
 and canonical_order_applied=(decision='approve_order')))
);
alter table public.ywi_608_dispatch_reviews enable row level security;
revoke all on public.ywi_608_dispatch_reviews from public,anon,authenticated,service_role;
grant select on public.ywi_608_dispatch_reviews to service_role;

create function yw602_private.dispatch_site_owned_608(p_company uuid,p_site uuid)
returns boolean language sql stable security invoker set search_path='' as $owned$
 select exists(select 1 from public.ywi_company_site_links_422 l
 join public.client_sites s on s.id=l.client_site_id and s.client_id=l.client_id and s.is_active
 join public.ywi_company_client_links_422 cl on cl.company_id=l.company_id and cl.client_id=l.client_id
 where l.company_id=p_company and l.client_site_id=p_site)
 and not exists(select 1 from public.ywi_company_site_links_422 l where l.client_site_id=p_site and l.company_id<>p_company)
$owned$;
revoke all on function yw602_private.dispatch_site_owned_608(uuid,uuid) from public,anon,authenticated,service_role;

create function yw602_private.dispatch_routes_608(p_company uuid,p_site uuid,p_client uuid,p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $routes$
 select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) from (
 select distinct r.id,r.name,t.territory_name
 from public.routes r join public.route_territories t on t.id=r.territory_id and t.territory_status='active' and t.owner_profile_id=p_owner
 join public.route_territory_sites ts on ts.territory_id=t.id and ts.client_site_id=p_site and ts.is_active
 join public.dispatch_schedule_items d on d.route_id=r.id
 join public.work_orders w on w.id=d.work_order_id and w.company_id=p_company and w.client_site_id=p_site and w.client_id=p_client
 where r.is_active and (d.client_site_id is null or d.client_site_id=p_site)
 and not exists(select 1 from public.route_territory_sites s where s.territory_id=t.id and s.is_active and not yw602_private.dispatch_site_owned_608(p_company,s.client_site_id))
 and not exists(select 1 from public.route_stops s where s.route_id=r.id and s.is_active and not yw602_private.dispatch_site_owned_608(p_company,s.client_site_id))
 order by r.name,r.id limit 100) v
$routes$;
revoke all on function yw602_private.dispatch_routes_608(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function yw602_private.dispatch_snapshot_608(p_owner uuid,p_company uuid,p_site uuid,p_route uuid,p_date date,p_timezone text)
returns jsonb language plpgsql stable security invoker set search_path='' as $snap$
declare r public.routes%rowtype;t public.route_territories%rowtype;v_start timestamptz;v_end timestamptz;v_rows jsonb;v_count integer;v_minutes integer;v_km numeric;v_missing integer;v_ready boolean;v_stops jsonb;
begin
 if p_date is null or p_timezone is null or length(p_timezone)>80 or not exists(select 1 from pg_timezone_names n where n.name=p_timezone) then raise exception 'YW608 valid local service date and timezone required';end if;
 v_start:=p_date::timestamp at time zone p_timezone;v_end:=(p_date+1)::timestamp at time zone p_timezone;
 if v_start<now()-interval '1 day' or v_start>now()+interval '180 days' then raise exception 'YW608 service date outside planning horizon';end if;
 if not yw602_private.dispatch_site_owned_608(p_company,p_site) then raise exception 'YW608 anchor site authority required' using errcode='42501';end if;
 select * into r from public.routes x where x.id=p_route and x.is_active;
 select * into t from public.route_territories x where x.id=r.territory_id and x.territory_status='active' and x.owner_profile_id=p_owner;
 if r.id is null or t.id is null or not exists(select 1 from public.route_territory_sites s where s.territory_id=t.id and s.client_site_id=p_site and s.is_active) or not exists(select 1 from public.dispatch_schedule_items d join public.work_orders w on w.id=d.work_order_id where d.route_id=r.id and w.company_id=p_company and w.client_site_id=p_site and (d.client_site_id is null or d.client_site_id=p_site)) then raise exception 'YW608 owner-linked original route required' using errcode='42501';end if;
 if exists(select 1 from public.route_territory_sites s where s.territory_id=t.id and s.is_active and not yw602_private.dispatch_site_owned_608(p_company,s.client_site_id))
 or exists(select 1 from public.route_stops s where s.route_id=r.id and s.is_active and not yw602_private.dispatch_site_owned_608(p_company,s.client_site_id))
 or exists(select 1 from public.dispatch_schedule_items d left join public.work_orders w on w.id=d.work_order_id where d.route_id=r.id and d.schedule_status not in ('cancelled','superseded','completed') and (d.scheduled_start is null or d.scheduled_end is null or (d.scheduled_start<v_end and d.scheduled_end>v_start)) and (w.company_id is distinct from p_company or not yw602_private.dispatch_site_owned_608(p_company,w.client_site_id) or (d.client_site_id is not null and d.client_site_id is distinct from w.client_site_id) or not exists(select 1 from public.ywi_company_site_links_422 l where l.company_id=p_company and l.client_site_id=w.client_site_id and l.client_id=w.client_id))) then raise exception 'YW608 route includes unscoped or inconsistent original records' using errcode='42501';end if;
 select count(*) into v_count from public.dispatch_schedule_items d where d.route_id=r.id and d.schedule_status not in ('cancelled','superseded','completed') and (d.scheduled_start is null or d.scheduled_end is null or (d.scheduled_start<v_end and d.scheduled_end>v_start));
 if v_count=0 or v_count>60 then raise exception 'YW608 bounded original schedule required';end if;
 if exists(select 1 from public.dispatch_schedule_items d where d.route_id=r.id and d.schedule_status not in ('cancelled','superseded','completed') and (d.scheduled_start is null or d.scheduled_end is null or (d.scheduled_start<v_end and d.scheduled_end>v_start)) and (d.scheduled_start is null or d.scheduled_end is null or d.scheduled_start<v_start or d.scheduled_end>v_end or d.scheduled_end<=d.scheduled_start or jsonb_typeof(d.assigned_crew_profile_ids) is distinct from 'array' or jsonb_typeof(d.assigned_equipment_item_ids) is distinct from 'array')) then raise exception 'YW608 incomplete or cross-day original schedule';end if;
 with visits as (
 select d.id,d.work_order_id,w.work_order_number,w.client_site_id,s.site_name,d.schedule_status,d.scheduled_start,d.scheduled_end,d.route_order,d.updated_at,d.crew_id,d.workability_state,
 s.latitude,s.longitude,
 ceil(extract(epoch from (d.scheduled_end-d.scheduled_start))/60)::integer as minutes,
 coalesce(d.travel_allowance_minutes,0) as allowance,
 row_number() over(order by d.scheduled_start,d.scheduled_end,d.id)::integer as proposed_order,
 lag(s.latitude) over(order by d.scheduled_start,d.scheduled_end,d.id) as prior_lat,
 lag(s.longitude) over(order by d.scheduled_start,d.scheduled_end,d.id) as prior_lon,
 lag(d.scheduled_end) over(order by d.scheduled_start,d.scheduled_end,d.id) as prior_end,
 (exists(select 1 from public.route_territory_sites ts where ts.territory_id=t.id and ts.client_site_id=w.client_site_id and ts.is_active)) as territory_ok,
 (d.crew_id is not null and exists(select 1 from public.crews c where c.id=d.crew_id and c.crew_status='active' and c.seasonal_status<>'inactive' and (c.active_from is null or c.active_from<=p_date) and (c.active_until is null or c.active_until>=p_date))
 and jsonb_array_length(d.assigned_crew_profile_ids)>0 and jsonb_array_length(d.assigned_crew_profile_ids)<=30
 and not exists(select 1 from jsonb_array_elements_text(d.assigned_crew_profile_ids) member where not exists(select 1 from public.crew_members cm join public.profiles p on p.id=cm.profile_id and p.is_active where cm.crew_id=d.crew_id and cm.profile_id::text=member.value and cm.membership_status='active' and (cm.active_from is null or cm.active_from<=p_date) and (cm.active_until is null or cm.active_until>=p_date)
 and exists(select 1 from public.workforce_availability_windows aw where aw.profile_id=p.id and aw.is_active and aw.availability_status in ('available','preferred') and aw.day_of_week=extract(dow from p_date)::integer and (aw.effective_from is null or aw.effective_from<=p_date) and (aw.effective_until is null or aw.effective_until>=p_date) and aw.start_time<=(d.scheduled_start at time zone p_timezone)::time and aw.end_time>=(d.scheduled_end at time zone p_timezone)::time)
 and not exists(select 1 from public.workforce_availability_windows aw where aw.profile_id=p.id and aw.is_active and aw.availability_status='unavailable' and aw.day_of_week=extract(dow from p_date)::integer and (aw.effective_from is null or aw.effective_from<=p_date) and (aw.effective_until is null or aw.effective_until>=p_date) and aw.start_time<(d.scheduled_end at time zone p_timezone)::time and aw.end_time>(d.scheduled_start at time zone p_timezone)::time)))) as crew_ok,
 (jsonb_array_length(d.assigned_equipment_item_ids)<=20 and nullif(btrim(r.default_equipment_requirements),'') is null
 and not exists(select 1 from (select value as key from jsonb_array_elements_text(d.assigned_equipment_item_ids) union select d.assigned_truck_equipment_item_id::text where d.assigned_truck_equipment_item_id is not null union select d.assigned_trailer_equipment_item_id::text where d.assigned_trailer_equipment_item_id is not null) asset where not exists(select 1 from public.equipment_items e where e.id::text=asset.key and e.status='available' and e.is_locked_out=false))) as equipment_ok,
 coalesce(v.conflict_count=0,false) as conflict_free
 from public.dispatch_schedule_items d join public.work_orders w on w.id=d.work_order_id and w.company_id=p_company
 join public.client_sites s on s.id=w.client_site_id
 left join public.v_crew_dispatch_schedule v on v.id=d.id
 where d.route_id=r.id and d.schedule_status not in ('cancelled','superseded','completed') and d.scheduled_start<v_end and d.scheduled_end>v_start
 ), scored as (
 select *,case when proposed_order=1 then null else public.ywi_route_distance_km(prior_lat,prior_lon,latitude,longitude) end as leg_km,
 (prior_end is null or prior_end<=scheduled_start) as appointment_clear
 from visits
 )
 select coalesce(jsonb_agg(jsonb_build_object('dispatch_id',id,'work_order_id',work_order_id,'work_order_number',work_order_number,'site_id',client_site_id,'site_name',site_name,'status',schedule_status,'start',scheduled_start,'end',scheduled_end,'original_order',route_order,'proposed_order',proposed_order,'source_revision',updated_at,'crew_id',crew_id,'workability',workability_state,'service_minutes',minutes,'existing_travel_allowance_minutes',allowance,'straight_line_leg_km',leg_km,'territory_ok',territory_ok,'crew_ok',crew_ok,'equipment_ok',equipment_ok,'conflict_free',conflict_free,'appointment_clear',appointment_clear) order by proposed_order),'[]'::jsonb),
 coalesce(sum(minutes+allowance),0)::integer, sum(leg_km),count(*) filter(where latitude is null or longitude is null)::integer,
 coalesce(bool_and(coalesce(schedule_status in ('draft','scheduled') and workability_state='workable' and territory_ok and crew_ok and equipment_ok and conflict_free and appointment_clear,false)),false)
 into v_rows,v_minutes,v_km,v_missing,v_ready from scored;
 v_ready:=v_ready and r.daily_capacity_minutes is not null and v_minutes<=r.daily_capacity_minutes and jsonb_array_length(v_rows)=v_count;
 return jsonb_build_object('route_id',r.id,'route_name',r.name,'territory_id',t.id,'territory_name',t.territory_name,'route_revision',r.updated_at,'territory_revision',t.updated_at,'service_date',p_date,'timezone',p_timezone,'method','existing_appointment_order','distance_method','straight_line_between_saved_sites_only','road_eta_available',false,'stops',v_rows,'stop_count',v_count,'capacity_minutes',r.daily_capacity_minutes,'scheduled_minutes_with_existing_allowance',v_minutes,'straight_line_km',case when v_missing=0 then coalesce(v_km,0) else null end,'missing_coordinate_count',v_missing,'order_eligible',v_ready,'dispatch_authorized',false,'billing_performed',false);
end;$snap$;
revoke all on function yw602_private.dispatch_snapshot_608(uuid,uuid,uuid,uuid,date,text) from public,anon,authenticated,service_role;

create function yw602_private.dispatch_action_608(p_owner uuid,p_company uuid,p_site uuid,p_action text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $action$
declare v_id uuid;v_route uuid;v_date date;v_timezone text;v_snapshot jsonb;v_hash text;v_note text;v_decision text;v_op uuid;v_review public.ywi_608_dispatch_reviews%rowtype;v_row jsonb;v_count integer:=0;
begin
 if p_action in ('dispatch_route_preview','dispatch_route_save') then
  v_route:=(p_payload->>'route_id')::uuid;v_date:=(p_payload->>'service_date')::date;v_timezone:=p_payload->>'timezone';
  v_snapshot:=yw602_private.dispatch_snapshot_608(p_owner,p_company,p_site,v_route,v_date,v_timezone);
  v_hash:=encode(extensions.digest(v_snapshot::text,'sha256'),'hex');
  if p_action='dispatch_route_preview' then
   v_id:=nullif(p_payload->>'resume_review_id','')::uuid;
   if v_id is not null then
    select * into v_review from public.ywi_608_dispatch_reviews x where x.id=v_id and x.company_id=p_company and x.anchor_site_id=p_site and x.owner_id=p_owner and x.route_id=v_route and x.service_date=v_date and x.timezone_name=v_timezone and x.decision is null;
    if v_review.id is null then raise exception 'YW608 current scoped unanswered review required' using errcode='42501';end if;
    if v_review.snapshot_sha256 is distinct from v_hash or v_review.snapshot is distinct from v_snapshot then raise exception 'YW608 saved review is stale; create a new review';end if;
   end if;
   return jsonb_build_object('state','dispatch_preview','snapshot',v_snapshot,'snapshot_sha256',v_hash,'resumed_review_id',v_id);
  end if;
  v_id:=(p_payload->>'review_id')::uuid;
  if v_id is null or p_payload->>'confirmed' is distinct from 'true' or p_payload->>'snapshot_sha256' is distinct from v_hash then raise exception 'YW608 exact preview and confirmation required';end if;
  select * into v_review from public.ywi_608_dispatch_reviews x where x.id=v_id and x.company_id=p_company and x.anchor_site_id=p_site and x.owner_id=p_owner;
  if v_review.id is not null then
   if v_review.snapshot_sha256=v_hash then return jsonb_build_object('state','dispatch_review_saved','review_id',v_id,'replayed',true);end if;
   raise exception 'YW608 review identity conflict';
  end if;
  insert into public.ywi_608_dispatch_reviews(id,company_id,anchor_site_id,route_id,service_date,timezone_name,owner_id,snapshot,snapshot_sha256) values(v_id,p_company,p_site,v_route,v_date,v_timezone,p_owner,v_snapshot,v_hash);
  return jsonb_build_object('state','dispatch_review_saved','review_id',v_id,'replayed',false);
 end if;
 if p_action<>'dispatch_route_decide' then raise exception 'YW608 unknown action';end if;
 v_id:=(p_payload->>'review_id')::uuid;v_op:=(p_payload->>'operation_id')::uuid;v_decision:=p_payload->>'decision';v_note:=btrim(p_payload->>'note');
 if v_id is null or v_op is null or v_decision is null or v_decision not in ('approve_order','reject') or v_note is null or length(v_note) not between 8 and 500 or p_payload->>'confirmed' is distinct from 'true' then raise exception 'YW608 exact review decision and rationale required';end if;
 select * into v_review from public.ywi_608_dispatch_reviews x where x.id=v_id and x.company_id=p_company and x.anchor_site_id=p_site and x.owner_id=p_owner for update;
 if v_review.id is null or p_payload->>'snapshot_sha256' is distinct from v_review.snapshot_sha256 then raise exception 'YW608 scoped original review required' using errcode='42501';end if;
 if v_review.decision is not null then
  if v_review.decision_operation_id=v_op and v_review.decision=v_decision and v_review.decision_note=v_note then return jsonb_build_object('state','dispatch_review_decided','review_id',v_id,'canonical_order_applied',v_review.canonical_order_applied,'replayed',true,'dispatch_authorized',false);end if;
  raise exception 'YW608 immutable decision';
 end if;
 if v_decision='approve_order' then
  -- Short, fail-fast serialization against legacy dispatch writes. No appointment or allocation changes.
  lock table public.dispatch_schedule_items in share row exclusive mode nowait;
  v_snapshot:=yw602_private.dispatch_snapshot_608(p_owner,p_company,p_site,v_review.route_id,v_review.service_date,v_review.timezone_name);
  if v_snapshot is distinct from v_review.snapshot or v_snapshot->>'order_eligible' is distinct from 'true' then raise exception 'YW608 stale or unresolved territory, capacity, workability, crew or equipment review';end if;
  for v_row in select value from jsonb_array_elements(v_snapshot->'stops') loop
   update public.dispatch_schedule_items d set route_order=(v_row->>'proposed_order')::integer,updated_at=now()
   where d.id=(v_row->>'dispatch_id')::uuid and d.route_id=v_review.route_id and d.schedule_status in ('draft','scheduled') and d.updated_at=(v_row->>'source_revision')::timestamptz and exists(select 1 from public.work_orders w where w.id=d.work_order_id and w.company_id=p_company and w.client_site_id=(v_row->>'site_id')::uuid);
   if not found then raise exception 'YW608 original schedule changed';end if;
   v_count:=v_count+1;
  end loop;
  if v_count<>(v_snapshot->>'stop_count')::integer then raise exception 'YW608 incomplete order update';end if;
 end if;
 update public.ywi_608_dispatch_reviews set decision=v_decision,decision_note=v_note,decision_operation_id=v_op,decided_at=now(),canonical_order_applied=(v_decision='approve_order') where id=v_id;
 return jsonb_build_object('state','dispatch_review_decided','review_id',v_id,'canonical_order_applied',v_decision='approve_order','replayed',false,'dispatch_authorized',false,'billing_performed',false);
end;$action$;
revoke all on function yw602_private.dispatch_action_608(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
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
 if p_action in ('dispatch_route_preview','dispatch_route_save','dispatch_route_decide') then
  if actor_role<>'owner' or customer_company is not null then raise exception 'YW608 company owner dispatch review required' using errcode='42501';end if;
  return yw602_private.dispatch_action_608(actor,company,site,p_action,p_payload);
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
  'dispatch_routes',case when actor_role='owner' then yw602_private.dispatch_routes_608(company,site,client,actor) else '[]'::jsonb end,
  'crew_assignments',case when actor_role='owner' then (select coalesce(jsonb_agg(to_jsonb(crew_assignment_608)),'[]'::jsonb) from (
   select w.id as work_order_id,w.work_order_number,assigned_dispatch_608.id as dispatch_id,assigned_dispatch_608.schedule_status,assigned_dispatch_608.scheduled_start,assigned_dispatch_608.scheduled_end,assigned_dispatch_608.workability_state,
    case when c.id is not null and c.crew_status='active' then 'active_original_crew_record' else 'unverified_assignment' end as assignment_state
   from public.work_orders w join public.dispatch_schedule_items assigned_dispatch_608 on assigned_dispatch_608.work_order_id=w.id and (assigned_dispatch_608.client_site_id is null or assigned_dispatch_608.client_site_id=w.client_site_id)
   left join public.crews c on c.id=assigned_dispatch_608.crew_id
   where w.company_id=company and w.client_site_id=site and w.client_id=client and assigned_dispatch_608.schedule_status not in ('cancelled','superseded')
   order by assigned_dispatch_608.scheduled_start desc nulls last,assigned_dispatch_608.id limit 100) crew_assignment_608) else '[]'::jsonb end,
  'dispatch_reviews',case when actor_role='owner' then (select coalesce(jsonb_agg(to_jsonb(review_row_608)),'[]'::jsonb) from (select r.id,r.route_id,r.service_date,r.timezone_name,r.snapshot_sha256,r.decision,r.canonical_order_applied from public.ywi_608_dispatch_reviews r where r.company_id=company and r.anchor_site_id=site and r.owner_id=actor order by r.created_at desc limit 60) review_row_608) else '[]'::jsonb end,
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
commit;
