begin;
-- YW611: original company/property/zone/visit identities, append-only revisions.
-- A restricted visit is NOT released by a crew receipt or by an expired browser cache.
create table public.ywi_611_protection_revisions(
 company_id uuid not null references public.ywi_companies(id),
 site_id uuid not null references public.client_sites(id),
 zone_id uuid not null references public.client_site_zones(id),
 revision integer not null check(revision>0),
 layout_revision integer not null check(layout_revision>0),
 state text not null check(state in ('restricted','withdrawn')),
 reason text not null check(length(btrim(reason)) between 8 and 500),
 category text not null check(category in ('new_turf','plants','access','utilities','other')),
 visit_one uuid not null references public.dispatch_schedule_items(id),
 visit_two uuid not null references public.dispatch_schedule_items(id),
 operation_id uuid not null unique,
 actor uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 primary key(company_id,site_id,zone_id,revision),
 check(visit_one<>visit_two)
);
alter table public.ywi_611_protection_revisions enable row level security;
revoke all on public.ywi_611_protection_revisions from public,anon,authenticated,service_role;
grant select on public.ywi_611_protection_revisions to service_role;
create index ywi_611_protection_visit_one_idx on public.ywi_611_protection_revisions(visit_one);
create index ywi_611_protection_visit_two_idx on public.ywi_611_protection_revisions(visit_two);
create function yw602_private.protection_current_611(p_company uuid,p_site uuid)
returns setof public.ywi_611_protection_revisions language sql stable security invoker set search_path='' as $f$
 select distinct on (zone_id) r.* from public.ywi_611_protection_revisions r
 where r.company_id=p_company and r.site_id=p_site order by zone_id,revision desc
$f$;
revoke all on function yw602_private.protection_current_611(uuid,uuid) from public,anon,authenticated,service_role;
create function public.ywi_611_owner_protection(p_action text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare a uuid:=auth.uid(); c uuid; s uuid; z uuid; v1 uuid; v2 uuid; op uuid; lr integer; expected integer; prior public.ywi_611_protection_revisions%rowtype; rr public.ywi_611_protection_revisions%rowtype; reason_value text; category_value text; state_value text; rows jsonb; visits jsonb; zones jsonb; n integer;
begin
 if a is null or jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>6000 then raise exception 'Verified owner and bounded request required' using errcode='42501';end if;
 c:=(p_payload->>'company_id')::uuid;s:=(p_payload->>'site_id')::uuid;
 -- Shared company lock serializes protection edits and the canonical session guard.
 perform 1 from public.ywi_companies x join public.profiles p on p.id=x.owner_user_id and p.is_active
 where x.id=c and x.owner_user_id=a for update of x;
 if not found or not yw602_private.dispatch_site_owned_608(c,s) then raise exception 'Company property authority required' using errcode='42501';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(x) order by x.zone_name),'[]') into zones from (select z.id,z.zone_name,l.revision from public.client_site_zones z join public.ywi_602_zone_layouts l on l.company_id=c and l.site_id=s and l.zone_id=z.id where z.client_site_id=s and z.is_active order by z.zone_name,z.id limit 101) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.scheduled_start),'[]') into visits from (select d.id,w.work_order_number,d.scheduled_start,d.scheduled_end from public.dispatch_schedule_items d join public.work_orders w on w.id=d.work_order_id where w.company_id=c and w.client_site_id=s and (d.client_site_id is null or d.client_site_id=s) and d.schedule_status in ('draft','scheduled') and d.scheduled_start>=now() and d.scheduled_end>d.scheduled_start order by d.scheduled_start,d.id limit 101) x;
  select coalesce(jsonb_agg(jsonb_build_object('zone_id',r.zone_id,'revision',r.revision,'layout_revision',r.layout_revision,'state',r.state,'reason',r.reason,'category',r.category,'visit_one',r.visit_one,'visit_two',r.visit_two,'layout_changed',l.revision is distinct from r.layout_revision) order by r.zone_id),'[]') into rows from yw602_private.protection_current_611(c,s) r left join public.ywi_602_zone_layouts l on l.company_id=c and l.site_id=s and l.zone_id=r.zone_id;
  if jsonb_array_length(zones)>100 or jsonb_array_length(visits)>100 or jsonb_array_length(rows)>100 then raise exception 'Bounded property protection roster exceeded';end if;
  return jsonb_build_object('state','protection_list','company_id',c,'site_id',s,'zones',zones,'visits',visits,'restrictions',rows);
 end if;
 if p_action not in ('restrict','withdraw') or p_payload->>'confirmed' is distinct from 'true' then raise exception 'Explicit owner confirmation required';end if;
 if auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions x where x.id=nullif(auth.jwt()->>'session_id','')::uuid and x.user_id=a and (x.not_after is null or x.not_after>now())) then raise exception 'Current two-factor owner session required' using errcode='42501';end if;
 z:=(p_payload->>'zone_id')::uuid;op:=(p_payload->>'operation_id')::uuid;expected:=(p_payload->>'expected_revision')::integer;reason_value:=btrim(p_payload->>'reason');
 if z is null or op is null or expected is null or expected<0 or reason_value is null or length(reason_value) not between 8 and 500 then raise exception 'Revision, zone, action key and reason required';end if;
 select * into prior from yw602_private.protection_current_611(c,s) x where x.zone_id=z;
 select * into rr from public.ywi_611_protection_revisions x where x.operation_id=op;
 if found then
  if rr.company_id=c and rr.site_id=s and rr.zone_id=z and rr.actor=a and rr.revision=expected+1 and rr.reason=reason_value and ((p_action='withdraw' and rr.state='withdrawn') or (p_action='restrict' and rr.state='restricted' and rr.category=p_payload->>'category' and rr.visit_one=(p_payload->>'visit_one')::uuid and rr.visit_two=(p_payload->>'visit_two')::uuid and rr.layout_revision=(p_payload->>'layout_revision')::integer)) then
   return jsonb_build_object('state','protection_saved','revision',rr.revision,'replayed',true);
  end if;
  raise exception 'Operation identity conflict' using errcode='23505';
 end if;
 if expected<>coalesce(prior.revision,0) then raise exception 'Protection changed; reload latest revision' using errcode='23514';end if;
 if p_action='withdraw' then
  if prior.state is distinct from 'restricted' then raise exception 'Current restriction required';end if;
  lr:=prior.layout_revision;v1:=prior.visit_one;v2:=prior.visit_two;category_value:=prior.category;state_value:='withdrawn';
 else
  select l.revision into lr from public.ywi_602_zone_layouts l join public.client_site_zones q on q.id=l.zone_id and q.client_site_id=s and q.is_active where l.company_id=c and l.site_id=s and l.zone_id=z;
  if lr is null or lr is distinct from (p_payload->>'layout_revision')::integer then raise exception 'Current zone layout revision required';end if;
  v1:=(p_payload->>'visit_one')::uuid;v2:=(p_payload->>'visit_two')::uuid;category_value:=p_payload->>'category';state_value:='restricted';
  select count(*) into n from public.dispatch_schedule_items d join public.work_orders w on w.id=d.work_order_id where d.id in(v1,v2) and w.company_id=c and w.client_site_id=s and (d.client_site_id is null or d.client_site_id=s) and d.schedule_status in ('draft','scheduled') and d.scheduled_start>=now() and d.scheduled_end>d.scheduled_start;
  if n<>2 or v1=v2 or category_value is null or category_value not in ('new_turf','plants','access','utilities','other') then raise exception 'Two distinct authorized upcoming visits and category required';end if;
  if exists(select 1 from public.job_sessions j where j.session_status='in_progress' and j.dispatch_schedule_item_id in(v1,v2)) then raise exception 'Stop and coordinate active visits before changing protection';end if;
 end if;
 insert into public.ywi_611_protection_revisions(company_id,site_id,zone_id,revision,layout_revision,state,reason,category,visit_one,visit_two,operation_id,actor)
 values(c,s,z,expected+1,lr,state_value,reason_value,category_value,v1,v2,op,a);
 return jsonb_build_object('state','protection_saved','revision',expected+1,'replayed',false);
end $f$;
revoke all on function public.ywi_611_owner_protection(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_611_owner_protection(text,jsonb) to authenticated;
-- Conservative canonical guard: without a verified zone-specific execution plan,
-- an affected visit cannot start. Finishing an existing active session is not blocked.
-- The whole visit remains held even if layout changes, until an owner revises/withdraws.
create function yw602_private.protection_session_guard_611()
returns trigger language plpgsql security definer set search_path='' as $f$
declare c uuid;s uuid;
begin
 if new.session_status is distinct from 'in_progress' then return new;end if;
 if tg_op='UPDATE' and old.session_status='in_progress' and old.dispatch_schedule_item_id is not distinct from new.dispatch_schedule_item_id and old.work_order_id is not distinct from new.work_order_id then return new;end if;
 select w.company_id,w.client_site_id into c,s from public.work_orders w where w.id=new.work_order_id;
 if c is null or s is null then return new;end if;
 perform 1 from public.ywi_companies x where x.id=c for update;
 if exists(select 1 from yw602_private.protection_current_611(c,s) r where r.state='restricted' and (new.dispatch_schedule_item_id is null or new.dispatch_schedule_item_id in (r.visit_one,r.visit_two))) then
  raise exception 'YW611 protected zone: visit on HOLD; owner must review and revise restrictions before starting' using errcode='23514';
 end if;
 return new;
end $f$;
revoke all on function yw602_private.protection_session_guard_611() from public,anon,authenticated,service_role;
create trigger ywi_611_protection_session_guard before insert or update of session_status,dispatch_schedule_item_id,work_order_id on public.job_sessions for each row execute function yw602_private.protection_session_guard_611();
-- Assigned crew can read the current restrictions, but cannot lift them.
create function public.ywi_611_crew_protection(p_dispatch uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare a uuid:=auth.uid(); c uuid;s uuid;d public.dispatch_schedule_items%rowtype; rows jsonb;
begin
 if a is null or not exists(select 1 from public.profiles p where p.id=a and p.is_active) then raise exception 'Active signed-in crew required' using errcode='42501';end if;
 select * into d from public.dispatch_schedule_items where id=p_dispatch;
 select w.company_id,w.client_site_id into c,s from public.work_orders w where w.id=d.work_order_id;
 if d.id is null or c is null or s is null or (d.client_site_id is not null and d.client_site_id<>s) or not yw602_private.dispatch_site_owned_608(c,s) then raise exception 'Assigned property visit required' using errcode='42501';end if;
 if not coalesce(d.lead_profile_id=a or d.assigned_supervisor_profile_id=a or (jsonb_typeof(d.assigned_crew_profile_ids)='array' and (d.assigned_crew_profile_ids ? a::text or d.assigned_crew_profile_ids @> jsonb_build_array(jsonb_build_object('profile_id',a)))) or exists(select 1 from public.crew_members m where m.crew_id=d.crew_id and m.profile_id=a and m.membership_status='active' and (m.active_from is null or m.active_from<=current_date) and (m.active_until is null or m.active_until>=current_date)),false) then raise exception 'Assigned crew only' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('zone',z.zone_name,'zone_id',r.zone_id,'revision',r.revision,'layout_revision',r.layout_revision,'current_layout_revision',l.revision,'state',r.state,'category',r.category,'reason',r.reason,'applies',r.state='restricted' and p_dispatch in(r.visit_one,r.visit_two)) order by r.zone_id),'[]') into rows
 from yw602_private.protection_current_611(c,s) r join public.client_site_zones z on z.id=r.zone_id and z.client_site_id=s
 left join public.ywi_602_zone_layouts l on l.company_id=c and l.site_id=s and l.zone_id=r.zone_id;
 if jsonb_array_length(rows)>100 then raise exception 'Protection roster too large';end if;
 return jsonb_build_object('state','current_protection','dispatch_id',p_dispatch,'revision_token',encode(extensions.digest(rows::text,'sha256'),'hex'),'restrictions',rows,'visit_on_hold',exists(select 1 from jsonb_array_elements(rows) x where x->>'applies'='true'),'field_release_authorized',false);
end $f$;
revoke all on function public.ywi_611_crew_protection(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ywi_611_crew_protection(uuid) to authenticated;

commit;
