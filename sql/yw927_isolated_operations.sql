-- Rosevear simulation only. No provider, dispatch or accounting hooks.
create schema yw_demo_927;
revoke all on schema yw_demo_927 from public,anon,authenticated;
create table yw_demo_927.records(
 company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),kind text not null,ref text not null,
 service text,body jsonb not null,primary key(company_id,kind,ref));
create index on yw_demo_927.records(service,kind);
create table yw_demo_927.services(company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),service text not null,enabled boolean not null,primary key(company_id,service));
create table yw_demo_927.links(company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),kind text,ref text,relation text,target text,primary key(company_id,kind,ref,relation,target));
create index on yw_demo_927.links(target);
create table yw_demo_927.sim_payments(company_id uuid not null check(company_id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'),invoice text,amount bigint not null check(amount>0),actor uuid not null,created_at timestamptz default now(),primary key(company_id,invoice));
create function yw_demo_927.refresh() returns void language plpgsql set search_path='' as $$
declare c constant uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
begin
 perform pg_advisory_xact_lock(927623);
 if not exists(select from public.ywi_companies where id=c and name='Rosevear Landscaping') then raise exception 'Company mismatch';end if;
 insert into yw_demo_927.records
 select company_id,logical_table,fixture_id,coalesce(payload->>'service_key',case when logical_table='service_catalog' then fixture_id end),
 payload - array['existing_customer_uuid','existing_property_uuid','company_id']
 from yw617_demo_private.source_rows where company_id=c and payload->'synthetic'='true'::jsonb
 and payload->>'company_id'=c::text and payload->>'fixture_id'=fixture_id and payload->>'dataset_id'=dataset_id
 and dataset_id in ('RL-OPS-2026-V1','RL-COMPLEMENT-2026-V1','RL-BILLING-2026-V2')
 on conflict do nothing;
 if (select count(*) from yw_demo_927.records where kind not in ('images','image_groups'))<>16930
 or exists(select from yw617_demo_private.source_rows s left join yw_demo_927.records r on r.company_id=s.company_id and r.kind=s.logical_table and r.ref=s.fixture_id
 where s.company_id=c and r.body is distinct from (s.payload-array['existing_customer_uuid','existing_property_uuid','company_id'])) then raise exception 'Source mismatch';end if;
 insert into yw_demo_927.services select c,ref,true from yw_demo_927.records where kind='service_catalog' and ref in ('landscape','construction','snow_removal','snow_plowing','water_parks','septic','arboriculture') on conflict do nothing;
 if (select count(*) from yw_demo_927.services where enabled)<>7 then raise exception 'Incomplete demo services';end if;
 insert into yw_demo_927.records
 select c,'images',d.external_id,case d.payload->>'service_division'
 when 'Aquatic and recreational facilities' then 'water_parks' when 'Arboriculture' then 'arboriculture'
 when 'Construction and hardscaping' then 'construction' when 'Irrigation' then 'landscape'
 when 'Lawn, grounds and landscaping' then 'landscape' when 'Septic and rural services' then 'septic'
 when 'Snow plowing' then 'snow_plowing' when 'Snow removal and ice control' then 'snow_removal' end,
 jsonb_build_object('group_ref',d.payload->>'entity_id','category',d.payload->>'category','caption',d.payload->>'caption','object_path',o.name,'division',d.payload->>'service_division')
 from public.ywi_610_demo_records d join storage.objects o on o.bucket_id='yw610-rosevear-demo' and o.name=d.payload->>'object_path' and o.metadata->>'size'=d.payload->>'byte_count'
 where d.company_id=c and d.kind='image' on conflict do nothing;
 insert into yw_demo_927.records select c,'image_groups',body->>'group_ref',min(service),jsonb_build_object('category',body->>'category','photos',count(*)) from yw_demo_927.records where kind='images' group by body->>'group_ref',body->>'category' on conflict do nothing;
 insert into yw_demo_927.links select c,r.kind,r.ref,k,v from yw_demo_927.records r cross join lateral jsonb_each_text(r.body) e(k,v)
 where (right(k,4)='_ref' or k='service_key') and v<>'' on conflict do nothing;
 if (select count(*) from yw_demo_927.links where kind='images' and relation='group_ref')<>2000 then raise exception 'Photo coverage incomplete';end if;
end$$;
revoke all on function yw_demo_927.refresh() from public,anon,authenticated;
select yw_demo_927.refresh();
select yw_demo_927.refresh();
create function public.ywi_927_demo(p_company uuid,p_kind text default null,p_query text default '',p_service text default '',p_page int default 0,p_settle text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); n bigint; result jsonb;
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or a is null or auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=a) then raise exception 'Verified Rosevear owner required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 1000 or length(p_query)>100 or (p_service<>'' and not exists(select from yw_demo_927.services where service=p_service and enabled)) then raise exception 'Invalid filter';end if;
 if p_settle is not null then
  select round(((body->>'balance_cad')::numeric-(body->>'disputed_cad')::numeric)*100)::bigint into n from yw_demo_927.records
  where kind='invoices' and ref=p_settle and company_id=p_company and body->'posting_allowed'='false'::jsonb;
  if n is null or n<=0 or p_kind is distinct from 'invoices' then raise exception 'No undisputed balance';end if;
  insert into yw_demo_927.sim_payments(company_id,invoice,amount,actor) values(p_company,p_settle,n,a) on conflict do nothing;
 end if;
 if p_kind is null then
 select jsonb_build_object('kinds',(select jsonb_agg(jsonb_build_array(kind,num) order by kind) from (select kind,count(*) num from yw_demo_927.records group by kind) k),
 'services',(select jsonb_agg(service order by service) from yw_demo_927.services where enabled)) into result;
 else
 with matched as (select r.ref,r.body,r.service,p.amount from yw_demo_927.records r left join yw_demo_927.sim_payments p on r.kind='invoices' and p.invoice=r.ref and r.company_id=p.company_id
 where r.company_id=p_company and r.kind=p_kind and (p_service='' or r.service=p_service)
 and (p_query='' or strpos(lower(r.ref||' '||r.body::text),lower(p_query))>0)),
 page as (select * from matched order by ref limit 20 offset p_page*20)
 select jsonb_build_object('count',(select count(*) from matched),'rows',coalesce((select jsonb_agg(jsonb_build_object('ref',x.ref,'data',x.body,'paid',x.amount,
 'related',(select jsonb_agg(distinct l.kind) from yw_demo_927.links l where l.target=x.ref and l.company_id=p_company)) order by x.ref) from page x),'[]'::jsonb)) into result;
 end if;
 return result||jsonb_build_object('company',p_company,'simulation',true,'posting',false);
end$$;
revoke all on function public.ywi_927_demo(uuid,text,text,text,int,text) from public,anon;
grant execute on function public.ywi_927_demo(uuid,text,text,text,int,text) to authenticated;