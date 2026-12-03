begin;
-- Additive candidate; apply only after isolated acceptance and protected release.
-- Synthetic-only custody. No existing records are updated, no jobs/finance/entitlements.
create table public.ywi_610_demo_records (
 company_id uuid not null references public.ywi_companies(id),
 kind text not null check(kind in ('customer','property','zone','image')),
 external_id text not null check(length(external_id) between 1 and 180),
 canonical_id uuid,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 created_at timestamptz not null default now(),
 primary key(company_id,kind,external_id)
);
alter table public.ywi_610_demo_records enable row level security;
revoke all on public.ywi_610_demo_records from public,anon,authenticated,service_role;
grant select on public.ywi_610_demo_records to service_role;

-- Only the Edge verifier may invoke this RPC. Its actor originates from
-- auth/v1/user and an independently checked owner AAL2 session.
create function public.ywi_610_commit_verified(p_actor uuid,p_session uuid,p_kind text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 company constant uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 cust uuid; site uuid; zone_id uuid; photo uuid; old public.ywi_610_demo_records%rowtype;
 pid text; cid text; image_id text; layout_x integer; layout_y integer; layout_w integer; layout_h integer; layout_count integer; layout_index integer:=0; z jsonb; zn text; zid text; typ text; l numeric; w numeric; a numeric; per numeric; obj text; sha text; existing jsonb;
begin
 if p_actor is null or p_session is null or not exists(
 select 1 from public.ywi_companies c join auth.sessions s on s.user_id=c.owner_user_id
 join public.profiles pr on pr.id=c.owner_user_id and pr.is_active
 where c.id=company and c.name='Rosevear Landscaping' and c.owner_user_id=p_actor
 and s.id=p_session and (s.not_after is null or s.not_after>now())
 ) then raise exception 'YW610 owner session required' using errcode='42501';end if;
 if jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>100000 or p_payload->>'synthetic' is distinct from 'true' then
 raise exception 'YW610 synthetic bounded object required';end if;
 perform pg_advisory_xact_lock(hashtextextended(company::text,610));
 if p_kind='property' then
  pid:=p_payload->>'property_id'; cid:=p_payload->>'customer_id';
  if pid is null or pid !~ '^RL-P[0-9]{3,4}$' or cid is null or cid !~ '^RL-C[0-9]{3,4}$'
  or p_payload->>'address' is not null or p_payload->>'map_coordinates' is not null
  or p_payload->>'geometry_status' is distinct from 'illustrative_unregistered_not_surveyed'
  or jsonb_typeof(p_payload->'zones') is distinct from 'array' or jsonb_array_length(p_payload->'zones')>80 then
   raise exception 'YW610 invalid fictional property';end if;
  select * into old from public.ywi_610_demo_records where company_id=company and kind='property' and external_id=pid;
  if found then
   if old.payload<>p_payload or not exists(select 1 from public.ywi_company_site_links_422 x join public.client_sites s on s.id=x.client_site_id and s.client_id=x.client_id where x.company_id=company and x.client_site_id=old.canonical_id) then raise exception 'YW610 property replay conflict';end if;
   return jsonb_build_object('state','already_imported','id',old.canonical_id);
  end if;
  select canonical_id into cust from public.ywi_610_demo_records where company_id=company and kind='customer' and external_id=cid;
  if cust is null then
   insert into public.clients(client_code,legal_name,display_name,notes,province)
   values('YW610-'||cid,'DEMO ONLY — '||cid,'DEMO ONLY — '||cid,'Synthetic sample; no real contact or billing identity.','ON') returning id into cust;
   insert into public.ywi_company_client_links_422(company_id,client_id,created_by) values(company,cust,p_actor);
   insert into public.ywi_610_demo_records(company_id,kind,external_id,canonical_id,payload) values(company,'customer',cid,cust,jsonb_build_object('synthetic',true,'customer_id',cid));
  elsif not exists(select 1 from public.ywi_company_client_links_422 x where x.company_id=company and x.client_id=cust) then
   raise exception 'YW610 customer linkage drift';
  end if;
  if exists(select 1 from public.client_sites s where s.site_code='YW610-'||pid) then raise exception 'YW610 pre-existing site collision';end if;
  insert into public.client_sites(client_id,site_code,site_name,province,access_notes,hazard_notes)
  values(cust,'YW610-'||pid,'DEMO ONLY — '||pid,'ON','Fictional illustration; no verified address or geographic coordinates.','Not a surveyed property or safety assessment.') returning id into site;
  insert into public.ywi_company_site_links_422(company_id,client_id,client_site_id,created_by) values(company,cust,site,p_actor);
  insert into public.ywi_610_demo_records(company_id,kind,external_id,canonical_id,payload) values(company,'property',pid,site,p_payload);
  select count(*) into layout_count from jsonb_array_elements(p_payload->'zones') j(value) where j.value->>'source'='synthetic_planning_fixture_not_measured';
  for z in select value from jsonb_array_elements(p_payload->'zones') loop
   zn:=z->>'zone';
   if zn is null or zn !~ '^[a-z0-9 /&-]{1,80}$' or jsonb_typeof(z) is distinct from 'object' then raise exception 'YW610 invalid zone';end if;
   zid:=pid||':'||zn;
   l:=(z->>'length_ft')::numeric; w:=(z->>'width_ft')::numeric; a:=(z->>'area_sq_ft')::numeric; per:=(z->>'perimeter_ft')::numeric;
   if z->>'source'='unknown' then
    if l is not null or w is not null or a is not null or per is not null or z->>'local_polygon_ft' is not null then raise exception 'YW610 unknown geometry must remain unknown';end if;
   elsif z->>'source'='synthetic_planning_fixture_not_measured' then
    if l is null or w is null or a is null or per is null or l not between 1 and 1000 or w not between 1 and 1000 or a<>l*w or per<>2*(l+w)
       or jsonb_typeof(z->'local_polygon_ft') is distinct from 'array' or jsonb_array_length(z->'local_polygon_ft')<>5 then raise exception 'YW610 invalid synthetic measurement';end if;
   else raise exception 'YW610 measurement provenance required';end if;
   typ:=case when zn ~ 'lawn|meadow|turf|grounds' then 'lawn'
    when zn ~ 'driveway|parking lot|laneway|loading area' then 'driveway_parking'
    when zn ~ 'garden|bed|island' then 'garden_bed' when zn ~ 'hedge|shrub' then 'hedge_shrub'
    when zn ~ 'tree|brush' then 'tree_brush' when zn ~ 'septic|utility' then 'utility'
    when zn ~ 'drainage|swale' then 'drainage' when zn ~ 'walkway|sidewalk|gate|entrance' then 'access' else 'other' end;
   insert into public.client_site_zones(client_site_id,zone_code,zone_name,zone_type,approximate_area,area_unit,hazard_notes,recurring_instructions)
   values(site,'YW610-'||substr(md5(zid),1,20),zn,typ,a,'sq_ft','DEMO ONLY — no site safety assessment.',case when a is null then 'Dimensions unknown.' else 'Synthetic fixture: '||l||' ft x '||w||' ft; perimeter '||per||' ft. Not measured.' end) returning id into zone_id;
   insert into public.ywi_610_demo_records(company_id,kind,external_id,canonical_id,payload) values(company,'zone',zid,zone_id,z);
   -- Explicit illustrative, non-surveyed map. A grid, not a georeferenced
   -- aerial boundary; actual dimensions stay on the canonical zone record.
   if a is not null then
     layout_x:=100+((layout_index % 5)*1980);
     layout_y:=100+((layout_index / 5)*(9800 / greatest(1,((layout_count+4)/5))));
     layout_w:=1880;layout_h:=greatest(1,(9800/greatest(1,((layout_count+4)/5)))-100);
     insert into public.ywi_602_zone_layouts(company_id,site_id,zone_id,x,y,w,h,updated_by)
     values(company,site,zone_id,layout_x,layout_y,layout_w,layout_h,p_actor);
     layout_index:=layout_index+1;
   end if;
  end loop;
  return jsonb_build_object('state','imported','id',site);
 elsif p_kind='image' then
  image_id:=p_payload->>'image_id'; sha:=p_payload->>'sha256'; obj:=p_payload->>'object_path'; pid:=nullif(p_payload->>'property_identifier',''); cid:=nullif(p_payload->>'customer_identifier','');
  zn:=lower(nullif(p_payload->>'property_zone',''));
  if image_id is null or image_id !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$' or sha is null or sha !~ '^[a-f0-9]{64}$'
   or obj is distinct from company::text||'/images/'||image_id||'/'||sha||'.webp'
   or p_payload->>'company_identifier' is distinct from 'ROSEVEAR-LANDSCAPING-DEMO'
   or coalesce(p_payload->>'category','') not in ('properties','services','equipment','operations')
   or not exists(select 1 from storage.objects o where o.bucket_id='yw610-rosevear-demo' and o.name=obj)
   then raise exception 'YW610 invalid or missing verified image';end if;
  select * into old from public.ywi_610_demo_records where company_id=company and kind='image' and external_id=image_id;
  if found then
   if old.payload<>p_payload then raise exception 'YW610 image replay conflict';end if;
   return jsonb_build_object('state','already_imported','id',old.canonical_id);
  end if;
  if pid is not null then
   select r.canonical_id,r.payload into site,existing from public.ywi_610_demo_records r
   where r.company_id=company and r.kind='property' and r.external_id=pid;
   if site is null or existing->>'customer_id' is distinct from cid or not exists(select 1 from public.ywi_company_site_links_422 x join public.client_sites s on s.id=x.client_site_id and s.client_id=x.client_id where x.company_id=company and x.client_site_id=site) then raise exception 'YW610 image property/customer linkage required';end if;
   if zn is not null and zn<>'whole property' then
    select r.canonical_id into zone_id from public.ywi_610_demo_records r join public.client_site_zones z on z.id=r.canonical_id and z.client_site_id=site
    where r.company_id=company and r.kind='zone' and r.external_id=pid||':'||zn;
    if zone_id is null then raise exception 'YW610 image zone linkage required';end if;
   end if;
   insert into public.client_site_photos(client_site_id,zone_id,photo_kind,storage_bucket,storage_path,caption,metadata)
   values(site,zone_id,case when zone_id is not null then 'zone' else 'overview' end,'yw610-rosevear-demo',obj,
    'SYNTHETIC DEMO — '||image_id,jsonb_build_object('synthetic',true,'import_source','YW-IMG-001','sha256',sha,'image_id',image_id,'season',left(p_payload->>'season',40),'job_stage',left(p_payload->>'job_stage',40))) returning id into photo;
  end if;
  -- Non-property service/equipment/operations imagery is a private catalog
  -- record, never a fabricated employee, equipment or completed work proof.
  insert into public.ywi_610_demo_records(company_id,kind,external_id,canonical_id,payload) values(company,'image',image_id,photo,p_payload);
  return jsonb_build_object('state','imported','id',photo);
 else raise exception 'YW610 unsupported import record';end if;
end
$fn$;
revoke all on function public.ywi_610_commit_verified(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ywi_610_commit_verified(uuid,uuid,text,jsonb) to service_role;
commit;
