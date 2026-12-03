\set ON_ERROR_STOP on
-- Disposable CI only; never run against a real database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema storage;
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb$$;
create table public.ywi_companies(id uuid primary key,name text,owner_user_id uuid);
create table public.profiles(id uuid primary key,is_active boolean);
create table public.clients(id uuid primary key default gen_random_uuid(),client_code text unique,legal_name text,display_name text,notes text,province text);
create table public.client_sites(id uuid primary key default gen_random_uuid(),client_id uuid references public.clients,site_code text,site_name text,province text,access_notes text,hazard_notes text);
create table public.client_site_zones(id uuid primary key default gen_random_uuid(),client_site_id uuid references public.client_sites,zone_code text,zone_name text,zone_type text,approximate_area numeric,area_unit text,hazard_notes text,recurring_instructions text,unique(client_site_id,zone_code));
create table public.ywi_602_zone_layouts(company_id uuid references public.ywi_companies,site_id uuid references public.client_sites,zone_id uuid references public.client_site_zones,x integer,y integer,w integer,h integer,updated_by uuid,primary key(company_id,site_id,zone_id),check(x>=0 and y>=0 and w>0 and h>0 and x+w<=10000 and y+h<=10000));
create table public.client_site_photos(id uuid primary key default gen_random_uuid(),client_site_id uuid references public.client_sites,zone_id uuid references public.client_site_zones,photo_kind text,storage_bucket text,storage_path text,caption text,metadata jsonb);
create table public.ywi_company_client_links_422(company_id uuid references public.ywi_companies,client_id uuid unique references public.clients,created_by uuid,primary key(company_id,client_id));
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid unique references public.client_sites,created_by uuid,foreign key(company_id,client_id) references public.ywi_company_client_links_422);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text references storage.buckets,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage,auth to authenticated,anon;
grant select,insert,update,delete on storage.objects to authenticated,anon;
insert into public.ywi_companies values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','Rosevear Landscaping','11111111-1111-4111-8111-111111111111');
insert into public.profiles values('11111111-1111-4111-8111-111111111111',true);
insert into auth.sessions values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',now()+interval '1 hour');
\ir ../sql/yw610_private_demo_import_STAGING_ONLY.sql
\ir ../sql/yw610_demo_canonical_import_STAGING_ONLY.sql
begin;
select set_config('test.uid','11111111-1111-4111-8111-111111111111',true);
select set_config('test.jwt','{"aal":"aal2","session_id":"22222222-2222-4222-8222-222222222222"}',true);
set local role authenticated;
do $$begin
 if not public.ywi_610_import_authorized() then raise exception 'owner auth failed';end if;
 if has_function_privilege(current_user,'public.ywi_610_commit_verified(uuid,uuid,text,jsonb)','EXECUTE') then raise exception 'browser must not commit directly';end if;
end$$;
insert into storage.objects values('yw610-rosevear-demo','03bcf48e-a4f5-4427-9aba-b0f91f39b16b/images/RL-P001-front/'||repeat('a',64)||'.webp');
do $$begin
 begin
 insert into storage.objects values('yw610-rosevear-demo','foreign/images/x.webp');
 raise exception 'foreign insert permitted';
 exception when insufficient_privilege then null;end;
 if (select count(*) from storage.objects)<>1 then raise exception 'private owner read failed';end if;
 update storage.objects set name='overwritten';if found then raise exception 'overwrite permitted';end if;
end$$;
select set_config('test.uid','33333333-3333-4333-8333-333333333333',true);
do $$begin
 if public.ywi_610_import_authorized() then raise exception 'foreign owner permitted';end if;
 if (select count(*) from storage.objects)<>0 then raise exception 'foreign object read';end if;
end$$;
reset role;
set local role service_role;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111';s uuid:='22222222-2222-4222-8222-222222222222';
 p jsonb:='{"property_id":"RL-P001","customer_id":"RL-C001","synthetic":true,"address":null,"map_coordinates":null,"geometry_status":"illustrative_unregistered_not_surveyed","zones":[{"zone":"front lawn","source":"synthetic_planning_fixture_not_measured","length_ft":20,"width_ft":10,"area_sq_ft":200,"perimeter_ft":60,"local_polygon_ft":[[0,0],[20,0],[20,10],[0,10],[0,0]]}]}';
 img jsonb; r jsonb;
begin
 r:=public.ywi_610_commit_verified(a,s,'property',p);if r->>'state'<>'imported' then raise exception 'property import failed';end if;
 r:=public.ywi_610_commit_verified(a,s,'property',p);if r->>'state'<>'already_imported' then raise exception 'property replay failed';end if;
 begin perform public.ywi_610_commit_verified('33333333-3333-4333-8333-333333333333',s,'property',p);raise exception 'foreign commit allowed';exception when insufficient_privilege then null;end;
 img:=jsonb_build_object('synthetic',true,'image_id','RL-P001-front','company_identifier','ROSEVEAR-LANDSCAPING-DEMO','category','properties','sha256',repeat('a',64),'object_path','03bcf48e-a4f5-4427-9aba-b0f91f39b16b/images/RL-P001-front/'||repeat('a',64)||'.webp','property_identifier','RL-P001','customer_identifier','RL-C001','property_zone','front lawn');
 r:=public.ywi_610_commit_verified(a,s,'image',img);if r->>'state'<>'imported' then raise exception 'image import failed';end if;
 r:=public.ywi_610_commit_verified(a,s,'image',img);if r->>'state'<>'already_imported' then raise exception 'image replay failed';end if;
end$$;
reset role;
do $$begin
 if (select count(*) from public.clients)<>1 or (select count(*) from public.client_sites)<>1 or (select count(*) from public.client_site_zones)<>1 or (select count(*) from public.client_site_photos)<>1 or (select count(*) from public.ywi_610_demo_records)<>4 then raise exception 'canonical cardinality failed';end if;
 if (select count(*) from public.ywi_602_zone_layouts)<>1 then raise exception 'synthetic schematic placement missing';end if;
 if not exists(select 1 from public.client_site_photos p join public.client_site_zones z on p.zone_id=z.id and p.client_site_id=z.client_site_id where z.approximate_area=200 and p.metadata->>'synthetic'='true') then raise exception 'photo zone linkage failed';end if;
end$$;
rollback;
