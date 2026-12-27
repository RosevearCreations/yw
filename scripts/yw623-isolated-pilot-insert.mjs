import {deepStrictEqual} from 'node:assert';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
// Only disposable GitHub CI Postgres; never a production migration or import entrypoint.
if(process.env.PGDATABASE!=='yw617_ci'||process.env.PGHOST!=='127.0.0.1'||process.env.GITHUB_ACTIONS!=='true')throw Error('Disposable CI database required');
const read=p=>readFileSync(p,'utf8');
const get=(p,n)=>{
 const s=read(p),start=s.indexOf('create or replace function public.'+n+'('),end=s.indexOf('end $$;',start);
 if(start<0||end<0)throw Error('Original guard missing: '+n);
 return s.slice(start,end+7);
};
const guards=[
 get('sql/company_customer_property_continuity_422.sql','ywi_422_assert_owner'),
 get('sql/company_customer_property_continuity_422.sql','ywi_422_assert_link'),
 get('sql/pms_septic_arboriculture_451.sql','ywi_421_assert_company_new_work'),
 get('sql/company_customer_property_continuity_422.sql','ywi_421_before_new_work'),
 get('sql/company_new_work_entitlement_421.sql','ywi_421_receipt_new_work')
].join('\n');
// Minimized exact monetary projection of eight original RL-P001 staged jobs, 2026-12-14.
// Identifiers here are fictional fixture refs only. No production UUIDs, addresses or credentials.
const expected=Array.from({length:8},(_,i)=>{
 const snow=i>=4,quote=[1,2,3,5,6,7,8,10][i],ref='RL-DEMO-WO-'+String(i+1).padStart(4,'0');
 return {ref,quote:'RL-DEMO-QUO-'+String(quote).padStart(4,'0'),booking:'RL-DEMO-BKG-'+String(quote).padStart(4,'0'),service:snow?'snow_removal':'landscape',source_status:[3,7].includes(i)?'scheduled_fixture':'completed_fixture',subtotal:snow?'310.88':'620.00',tax:snow?'40.41':'80.60',total:snow?'351.29':'700.60',lines:(snow?[['labour','4','62.00','248.00'],['equipment','2','30.00','60.00'],['material','2','1.44','2.88']]:[['labour','6','65.00','390.00'],['equipment','3','45.00','135.00'],['material','2','47.50','95.00']]).map(([type,quantity,price,total],j)=>({ref:'RL-DEMO-WOL-'+String(i*3+j+1).padStart(4,'0'),type,quantity,price,total}))};
});
// Actual synthetic projection from the read-only preflight, 2026-12-27.
const jobs=JSON.parse(read('scripts/fixtures/yw623-rl-p001-drafts.json'));
deepStrictEqual(jobs,expected,'Staged pilot changed. Reconcile before inserting drafts.');
const literal=JSON.stringify(jobs).replaceAll("'","''");
const full=JSON.parse(read('scripts/fixtures/yw623-all-drafts.json'));
if(full.length!==300||new Set(full.map(x=>x.property)).size!==30||
 full.some((x,i)=>x.ref!=='RL-DEMO-WO-'+String(i+1).padStart(4,'0')||!/^RL-P[0-9]{3}$/.test(x.property)))
 throw Error('Invalid full draft projection');
deepStrictEqual(full.filter(x=>x.property==='RL-P001').map(({property,...job})=>job),jobs);
const fullLiteral=JSON.stringify(full).replaceAll("'","''");
const sql=`
begin;
do $$begin if current_database()<>'yw617_ci' then raise exception 'Wrong database';end if;end$$;
-- Minimal canonical-shaped tables; exercise original production guard functions,
-- not a claim of complete migration/trigger parity or real field workflow.
alter table public.profiles add column role text;
update public.profiles set role='owner';
create table public.app_profile_module_permissions(profile_id uuid,module_key text,access_level text,primary key(profile_id,module_key));
create table public.app_role_module_permissions(role text,module_key text,access_level text,primary key(role,module_key));
create table public.clients(id uuid primary key,is_active boolean not null default true);
create table public.client_sites(id uuid primary key,client_id uuid not null references public.clients,is_active boolean not null default true);
create table public.ywi_company_client_links_422(company_id uuid,client_id uuid,primary key(company_id,client_id));
create table public.ywi_company_site_links_422(company_id uuid,client_id uuid,client_site_id uuid,primary key(company_id,client_id,client_site_id));
create table public.ywi_company_service_modules(company_id uuid,module_key text,enabled boolean not null,primary key(company_id,module_key));
create table public.estimates(id uuid primary key,company_id uuid not null,service_module_key text not null,client_id uuid,client_site_id uuid,status text not null,estimate_number text unique not null,foreign key(company_id,service_module_key) references public.ywi_company_service_modules);
create table public.work_orders(id uuid primary key,company_id uuid not null,service_module_key text not null,client_id uuid,client_site_id uuid,estimate_id uuid references public.estimates,status text not null,work_order_number text unique not null,subtotal numeric(12,2),tax_total numeric(12,2),total_amount numeric(12,2),foreign key(company_id,service_module_key) references public.ywi_company_service_modules);
create table public.work_order_lines(id uuid primary key,work_order_id uuid references public.work_orders not null,line_order integer not null,line_type text not null,description text not null,quantity numeric(12,2) not null,unit_price numeric(12,2) not null,line_total numeric(12,2) not null,unique(work_order_id,line_order));
-- Selected lifecycle defaults and checks from the public catalog, 2026-12-27.
alter table public.estimates add column approval_status text default 'draft'
 check(approval_status in ('draft','pending','approved','rejected','converted'));
alter table public.work_orders
 add column approval_status text default 'draft' check(approval_status in ('draft','pending','approved','rejected','released','completed')),
 add column completion_review_status text default 'draft' check(completion_review_status in ('draft','pending','approved','rejected','ready_for_accounting')),
 add column accounting_trigger_status text default 'pending' check(accounting_trigger_status in ('pending','queued','posted','failed','not_required'));
create table public.ywi_new_work_gate_receipts_421(company_id uuid,service_module_key text,target_table text,target_id uuid,actor_user_id uuid,unique(target_table,target_id));
-- YW631 #927. Calculation functions from the YW public catalog, 2026-12-22.
-- Only columns used by the original triggers are added to the disposable schema.
alter table public.work_orders add column actual_material_cost_total numeric,
 add column total_cost numeric, add column line_count integer, add column margin_amount numeric,
 add column margin_percent numeric, add column received_cost_total numeric,
 add column rollup_updated_at timestamptz, add column updated_at timestamptz;
alter table public.work_order_lines add column unit_cost numeric default 0,
 add column actual_material_cost numeric default 0, add column updated_at timestamptz,
 add column material_id uuid, add column equipment_master_id uuid, add column unit_id uuid;
create table public.materials_catalog(id uuid primary key,unit_id uuid,default_unit_cost numeric,default_bill_rate numeric);
create table public.equipment_master(id uuid primary key,cost_rate_hourly numeric,bill_rate_hourly numeric);
create table public.material_receipts(id uuid primary key,work_order_id uuid references public.work_orders);
create table public.material_receipt_lines(receipt_id uuid references public.material_receipts,
 work_order_line_id uuid references public.work_order_lines,line_total numeric);
CREATE OR REPLACE FUNCTION public.ywi_next_line_order(parent_table regclass, parent_column text, parent_id uuid, current_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
declare
  v_sql text;
  v_next integer;
begin
  if parent_id is null then
    return 10;
  end if;

  v_sql := format(
    'select coalesce(max(line_order), 0) + 10 from %s where %I = $1 and ($2 is null or id <> $2)',
    parent_table,
    parent_column
  );

  execute v_sql into v_next using parent_id, current_id;
  return coalesce(v_next, 10);
end;
$function$;
CREATE OR REPLACE FUNCTION public.ywi_normalize_money(value numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select round(coalesce(value, 0)::numeric, 2)
$function$;
CREATE OR REPLACE FUNCTION public.ywi_round_money(v numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select round(coalesce(v, 0)::numeric, 2)
$function$;
CREATE OR REPLACE FUNCTION public.ywi_safe_percent(part numeric, whole numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when coalesce(whole, 0) = 0 then 0
    else round((coalesce(part, 0) / nullif(whole, 0)) * 100, 2)
  end
$function$;
CREATE OR REPLACE FUNCTION public.ywi_after_work_order_line_recalc()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.ywi_recalc_work_order_totals(new.work_order_id);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.ywi_recalc_work_order_totals(old.work_order_id);
  end if;
  return null;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ywi_after_work_order_line_write()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  v_new_work_order_id uuid := case when tg_op <> 'DELETE' then new.work_order_id else null end;
  v_old_work_order_id uuid := case when tg_op <> 'INSERT' then old.work_order_id else null end;
begin
  perform public.ywi_rollup_work_order(coalesce(v_new_work_order_id, v_old_work_order_id));
  if tg_op = 'UPDATE' and v_new_work_order_id is distinct from v_old_work_order_id then
    perform public.ywi_rollup_work_order(v_old_work_order_id);
  end if;
  return coalesce(new, old);
end
$function$;
CREATE OR REPLACE FUNCTION public.ywi_before_work_order_line()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.line_order is null or new.line_order <= 0 then
    new.line_order := public.ywi_next_line_order('public.work_order_lines'::regclass, 'work_order_id', new.work_order_id, new.id);
  end if;
  new.quantity := coalesce(new.quantity, 1);
  new.unit_cost := public.ywi_normalize_money(new.unit_cost);
  new.unit_price := public.ywi_normalize_money(new.unit_price);
  new.line_total := public.ywi_normalize_money(coalesce(new.quantity, 0) * coalesce(new.unit_price, 0));
  new.updated_at := now();
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ywi_before_work_order_line_write()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  v_material record;
  v_equipment record;
begin
  if new.material_id is not null then
    select unit_id, default_unit_cost, default_bill_rate
      into v_material
      from public.materials_catalog
     where id = new.material_id;
    if new.unit_id is null then new.unit_id := v_material.unit_id; end if;
    if coalesce(new.unit_cost, 0) = 0 then new.unit_cost := coalesce(v_material.default_unit_cost, 0); end if;
    if coalesce(new.unit_price, 0) = 0 then new.unit_price := coalesce(v_material.default_bill_rate, 0); end if;
  end if;

  if new.equipment_master_id is not null then
    select cost_rate_hourly, bill_rate_hourly
      into v_equipment
      from public.equipment_master
     where id = new.equipment_master_id;
    if coalesce(new.unit_cost, 0) = 0 then new.unit_cost := coalesce(v_equipment.cost_rate_hourly, 0); end if;
    if coalesce(new.unit_price, 0) = 0 then new.unit_price := coalesce(v_equipment.bill_rate_hourly, 0); end if;
  end if;

  if coalesce(new.line_order, 0) <= 0 then
    select coalesce(max(line_order), 0) + 10 into new.line_order from public.work_order_lines where work_order_id = new.work_order_id and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
  end if;

  new.quantity := coalesce(new.quantity, 0);
  new.unit_cost := public.ywi_round_money(new.unit_cost);
  new.unit_price := public.ywi_round_money(new.unit_price);
  new.line_total := public.ywi_round_money(new.quantity * new.unit_price);
  new.updated_at := now();
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.ywi_recalc_work_order_totals(p_work_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare
  v_subtotal numeric := 0;
  v_tax numeric := 0;
  v_actual_material_cost numeric := 0;
begin
  if p_work_order_id is null then
    return;
  end if;

  select coalesce(sum(line_total), 0), coalesce(sum(actual_material_cost), 0)
    into v_subtotal, v_actual_material_cost
  from public.work_order_lines
  where work_order_id = p_work_order_id;

  select coalesce(tax_total, 0)
    into v_tax
  from public.work_orders
  where id = p_work_order_id;

  update public.work_orders
  set subtotal = public.ywi_normalize_money(v_subtotal),
      total_amount = public.ywi_normalize_money(v_subtotal + v_tax),
      actual_material_cost_total = public.ywi_normalize_money(v_actual_material_cost),
      updated_at = now()
  where id = p_work_order_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ywi_rollup_work_order(p_work_order_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare
  v_subtotal numeric := 0;
  v_cost numeric := 0;
  v_tax numeric := 0;
  v_count integer := 0;
  v_received numeric := 0;
begin
  if p_work_order_id is null then return; end if;

  select coalesce(sum(line_total), 0),
         coalesce(sum(quantity * unit_cost), 0),
         count(*)::integer
    into v_subtotal, v_cost, v_count
    from public.work_order_lines
   where work_order_id = p_work_order_id;

  select coalesce(sum(
           case
             when mrl.work_order_line_id is not null and wol.work_order_id = p_work_order_id then mrl.line_total
             when mrl.work_order_line_id is null and mr.work_order_id = p_work_order_id then mrl.line_total
             else 0
           end
         ), 0)
    into v_received
    from public.material_receipt_lines mrl
    left join public.work_order_lines wol on wol.id = mrl.work_order_line_id
    left join public.material_receipts mr on mr.id = mrl.receipt_id;

  select coalesce(tax_total, 0) into v_tax from public.work_orders where id = p_work_order_id;

  update public.work_orders
     set subtotal = public.ywi_round_money(v_subtotal),
         total_cost = public.ywi_round_money(v_cost),
         total_amount = public.ywi_round_money(v_subtotal + v_tax),
         line_count = v_count,
         margin_amount = public.ywi_round_money(v_subtotal - v_cost),
         margin_percent = public.ywi_safe_percent(v_subtotal - v_cost, v_subtotal),
         received_cost_total = public.ywi_round_money(v_received),
         rollup_updated_at = now(),
         updated_at = now()
   where id = p_work_order_id;
end
$function$;
create trigger trg_ywi_before_work_order_line before insert or update on public.work_order_lines for each row execute function public.ywi_before_work_order_line();
create trigger trg_ywi_before_work_order_line_write before insert or update on public.work_order_lines for each row execute function public.ywi_before_work_order_line_write();
create trigger trg_ywi_after_work_order_line_recalc after insert or delete or update on public.work_order_lines for each row execute function public.ywi_after_work_order_line_recalc();
create trigger trg_ywi_after_work_order_line_write after insert or delete or update on public.work_order_lines for each row execute function public.ywi_after_work_order_line_write();
${guards}
create trigger ywi_421_guard_estimate before insert or update on public.estimates for each row execute function public.ywi_421_before_new_work();
create trigger ywi_421_guard_work_order before insert or update on public.work_orders for each row execute function public.ywi_421_before_new_work();
create trigger ywi_421_audit_estimate after insert on public.estimates for each row execute function public.ywi_421_receipt_new_work();
create trigger ywi_421_audit_work_order after insert on public.work_orders for each row execute function public.ywi_421_receipt_new_work();
insert into public.clients values('30000000-0000-4000-8000-000000000001',true);
insert into public.client_sites values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',true);
insert into public.ywi_company_client_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001');
insert into public.ywi_company_site_links_422 values('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
insert into public.ywi_company_service_modules select '03bcf48e-a4f5-4427-9aba-b0f91f39b16b',k,false from unnest(array['landscape','construction','water_parks','snow_removal','snow_plowing','septic','arboriculture']) k;
create temp table pilot_source as select value as job from jsonb_array_elements('${literal}'::jsonb);
-- Bind execution and replay to the reviewed, minimized RL-P001 snapshot.
-- This is a CI fixture, never a substitute for live owner approval.
create temp table pilot_review as select job->>'ref' as ref,job from pilot_source;
alter table pilot_review add primary key(ref);
-- Transactional, replay-safe draft import only. Historical fixture statuses are never
-- copied into canonical status. No dispatch, accounting, real billing or user provisioning.
create function pg_temp.import_pilot(batch_size integer default 8) returns integer language plpgsql as $$
declare j jsonb;l jsonb; n integer; inserted integer:=0; c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';cl uuid:='30000000-0000-4000-8000-000000000001';site uuid:='40000000-0000-4000-8000-000000000001';e uuid;w uuid;lid uuid;amt numeric;
begin
 if current_database()<>'yw617_ci' or batch_size is null or batch_size not in(8,300) or (select count(*) from pilot_source)<>batch_size then raise exception 'Wrong pilot scope';end if;
 if (select count(distinct job->>'ref') from pilot_source)<>batch_size
    or (select count(distinct job->>'booking') from pilot_source)<>batch_size
    or (select count(distinct job->>'quote') from pilot_source)<>batch_size then raise exception 'Duplicate or missing pilot identity';end if;
 for j in select job from pilot_source order by job->>'ref' loop
  if batch_size=300 then
   cl:=md5('client:'||(j->>'property'))::uuid;
   site:=md5('site:'||(j->>'property'))::uuid;
  end if;
  perform public.ywi_421_assert_company_new_work(c,j->>'service',cl,site);
  if j->>'ref' !~ '^RL-DEMO-WO-[0-9]{4}$' or j->>'quote' !~ '^RL-DEMO-QUO-[0-9]{4}$' or jsonb_array_length(j->'lines') not in (3,4) then raise exception 'Invalid fixture';end if;
  select sum((value->>'total')::numeric) into amt from jsonb_array_elements(j->'lines');
  if amt<>(j->>'subtotal')::numeric or amt+(j->>'tax')::numeric<>(j->>'total')::numeric then raise exception 'Unbalanced fixture';end if;
  if not exists(select from pilot_review r where r.ref=j->>'ref' and r.job=j)
   then raise exception 'Pilot snapshot changed';end if;
  e:=md5('estimate:'||(j->>'quote'))::uuid; w:=md5('work:'||(j->>'ref'))::uuid;
  if exists(select from public.estimates where id=e) <> exists(select from public.work_orders where id=w)
   then raise exception 'Partial pilot pair';end if;
  if exists(select from public.work_orders where id=w) and
    ((select count(*) from public.work_order_lines where work_order_id=w)<>jsonb_array_length(j->'lines') or
     (select count(*) from public.ywi_new_work_gate_receipts_421 where company_id=c and service_module_key=j->>'service'
       and actor_user_id=auth.uid() and ((target_table='estimates' and target_id=e) or (target_table='work_orders' and target_id=w)))<>2) then raise exception 'Incomplete pilot history';end if;
  if not exists(select 1 from public.estimates where id=e) then
   insert into public.estimates values(e,c,j->>'service',cl,site,'draft',j->>'quote');
  end if;
  if not exists(select 1 from public.estimates where id=e and company_id=c and service_module_key=j->>'service' and client_id=cl and client_site_id=site and status='draft' and approval_status='draft' and estimate_number=j->>'quote') then raise exception 'Estimate conflict';end if;
  if not exists(select 1 from public.work_orders where id=w) then
   insert into public.work_orders(id,company_id,service_module_key,client_id,client_site_id,estimate_id,status,
    work_order_number,subtotal,tax_total,total_amount,accounting_trigger_status)
    values(w,c,j->>'service',cl,site,e,'draft',j->>'ref',(j->>'subtotal')::numeric,(j->>'tax')::numeric,(j->>'total')::numeric,'not_required'); inserted:=inserted+1;
  end if;
  if not exists(select 1 from public.work_orders where id=w and company_id=c and service_module_key=j->>'service' and client_id=cl and client_site_id=site and estimate_id=e and status='draft' and approval_status='draft' and completion_review_status='draft' and accounting_trigger_status='not_required'
    and work_order_number=j->>'ref' and subtotal=(j->>'subtotal')::numeric and tax_total=(j->>'tax')::numeric and total_amount=(j->>'total')::numeric) then raise exception 'Work order conflict';end if;
  n:=0;
  for l in select value from jsonb_array_elements(j->'lines') loop
   n:=n+1; lid:=md5('line:'||(l->>'ref'))::uuid;
   if (l->>'quantity')::numeric*(l->>'price')::numeric<>(l->>'total')::numeric then raise exception 'Line amount mismatch';end if;
   if not exists(select 1 from public.work_order_lines where id=lid) then
    insert into public.work_order_lines values(lid,w,n,l->>'type',l->>'ref',(l->>'quantity')::numeric,(l->>'price')::numeric,(l->>'total')::numeric);
   end if;
   if not exists(select 1 from public.work_order_lines where id=lid and work_order_id=w and line_order=n and line_type=l->>'type' and description=l->>'ref' and quantity=(l->>'quantity')::numeric and unit_price=(l->>'price')::numeric and line_total=(l->>'total')::numeric) then raise exception 'Line conflict';end if;
  end loop;
  if (select count(*) from public.work_order_lines where work_order_id=w)<>n then raise exception 'Unexpected extra lines';end if;
 end loop;
 return inserted;
end$$;
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; a uuid:='10000000-0000-4000-8000-000000000001';begin
 perform set_config('test.uid',a::text,true);
 begin perform pg_temp.import_pilot();raise exception 'Missing Jobs guard bypassed';exception when raise_exception then if sqlerrm not like '421 Jobs create permission denied%' then raise;end if;end;
 insert into public.app_profile_module_permissions values(a,'jobs','create');
 begin perform pg_temp.import_pilot();raise exception 'Disabled service bypassed';exception when raise_exception then if sqlerrm not like '421 company service disabled%' then raise;end if;end;
 -- ONLY the disposable fixture tenant, no billable services.
 update public.ywi_company_service_modules set enabled=true where company_id=c;
 delete from public.ywi_company_site_links_422;
 begin perform pg_temp.import_pilot();raise exception 'Missing site link bypassed';exception when raise_exception then if sqlerrm not like '422 customer/property not linked%' then raise;end if;end;
 insert into public.ywi_company_site_links_422 values(c,'30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 -- A failure late in the batch must roll back earlier inserts.
 update pilot_source set job=jsonb_set(job,'{subtotal}','"0"') where job->>'ref'='RL-DEMO-WO-0008';
 begin perform pg_temp.import_pilot();raise exception 'Unbalanced batch accepted';exception when raise_exception then if sqlerrm<>'Unbalanced fixture' then raise;end if;end;
 if (select count(*) from public.work_orders)<>0 or (select count(*) from public.estimates)<>0 or (select count(*) from public.work_order_lines)<>0 or (select count(*) from public.ywi_new_work_gate_receipts_421)<>0 then raise exception 'Atomic rollback failed';end if;
 update pilot_source set job=jsonb_set(job,'{subtotal}','"310.88"') where job->>'ref'='RL-DEMO-WO-0008';
end$$;
-- Full staged synthetic rehearsal, transaction-local and independent of the eight-job probes.
savepoint full_batch;
truncate pilot_source,pilot_review;
insert into pilot_source select value from jsonb_array_elements('${fullLiteral}'::jsonb);
insert into pilot_review select job->>'ref',job from pilot_source;
create temp table full_links as select distinct md5('client:'||(job->>'property'))::uuid as client,
 md5('site:'||(job->>'property'))::uuid as site from pilot_source;
insert into public.clients select client,true from full_links;
insert into public.client_sites select site,client,true from full_links;
insert into public.ywi_company_client_links_422 select '03bcf48e-a4f5-4427-9aba-b0f91f39b16b',client from full_links;
insert into public.ywi_company_site_links_422 select '03bcf48e-a4f5-4427-9aba-b0f91f39b16b',client,site from full_links;
do $$begin
 if pg_temp.import_pilot(300)<>300 then raise exception 'Full import count';end if;
 if pg_temp.import_pilot(300)<>0 then raise exception 'Full replay duplicated drafts';end if;
 if (select count(*) from public.estimates)<>300 or (select count(*) from public.work_order_lines)<>933
 or (select count(*) from public.work_order_lines where line_type='extra')<>33
 or (select count(*) from public.ywi_new_work_gate_receipts_421)<>600
 or (select count(distinct client_site_id) from public.work_orders)<>30
 or (select count(*) from public.work_orders where accounting_trigger_status='not_required' and status='draft')<>300
 or (select sum(total_amount) from public.work_orders)<>262974.45
 then raise exception 'Full draft controls failed';end if;
 if exists(
  select 1 from (values
   ('arboriculture',21,63,26316.57),
   ('construction',55,173,94629.30),
   ('landscape',73,228,51499.75),
   ('septic',8,25,10774.59),
   ('snow_plowing',38,118,35620.56),
   ('snow_removal',94,292,33416.76),
   ('water_parks',11,34,10716.92)
  ) expected(service,jobs,lines,amount)
  full join (select service_module_key service,count(*) jobs,sum(line_count) lines,sum(total_amount) amount
   from public.work_orders group by service_module_key) actual using(service)
  where (expected.jobs,expected.lines,expected.amount) is distinct from (actual.jobs,actual.lines,actual.amount)
 ) then raise exception 'Per-service draft totals differ';end if;
end$$;
rollback to full_batch;
do $$begin
 if exists(select from public.estimates) or exists(select from public.work_orders)
 or exists(select from public.work_order_lines) or exists(select from public.ywi_new_work_gate_receipts_421)
 or (select count(*) from public.ywi_company_site_links_422)<>1 or (select count(*) from pilot_source)<>8
 then raise exception 'Full rollback failed';end if;
end$$;
savepoint before_drafts;
do $$begin
 update pilot_source set job=(select job from pilot_review where ref='RL-DEMO-WO-0001') where job->>'ref'='RL-DEMO-WO-0008';
 begin perform pg_temp.import_pilot();raise exception 'Duplicate accepted';exception when raise_exception then if sqlerrm<>'Duplicate or missing pilot identity' then raise;end if;end;
 truncate pilot_source;
 insert into pilot_source select job from pilot_review;
 update pilot_source set job=job||'{"booking":"RL-DEMO-BKG-9999"}' where job->>'ref'='RL-DEMO-WO-0008';
 begin perform pg_temp.import_pilot();raise exception 'Stale booking accepted';exception when raise_exception then if sqlerrm<>'Pilot snapshot changed' then raise;end if;end;
 if exists(select from public.work_orders) or exists(select from public.ywi_new_work_gate_receipts_421)
  then raise exception 'Stale pilot leaked rows';end if;
 update pilot_source set job=r.job from pilot_review r where pilot_source.job->>'ref'=r.ref;
 if pg_temp.import_pilot()<>8 then raise exception 'Pilot insert failed';end if;
 if pg_temp.import_pilot()<>0 then raise exception 'Draft replay failed';end if;
 begin
  update public.estimates set approval_status='approved' where id=md5('estimate:RL-DEMO-QUO-0010')::uuid;
  perform pg_temp.import_pilot();raise exception 'Replay accepted estimates.approval_status drift';
 exception when raise_exception then if sqlerrm<>'Estimate conflict' then raise;end if;end;
 begin
  update public.work_orders set approval_status='released' where id=md5('work:RL-DEMO-WO-0008')::uuid;
  perform pg_temp.import_pilot();raise exception 'Replay accepted work_orders.approval_status drift';
 exception when raise_exception then if sqlerrm<>'Work order conflict' then raise;end if;end;
 begin
  update public.work_orders set completion_review_status='ready_for_accounting' where id=md5('work:RL-DEMO-WO-0008')::uuid;
  perform pg_temp.import_pilot();raise exception 'Replay accepted work_orders.completion_review_status drift';
 exception when raise_exception then if sqlerrm<>'Work order conflict' then raise;end if;end;
 begin
  update public.work_orders set accounting_trigger_status='queued' where id=md5('work:RL-DEMO-WO-0008')::uuid;
  perform pg_temp.import_pilot();raise exception 'Replay accepted work_orders.accounting_trigger_status drift';
 exception when raise_exception then if sqlerrm<>'Work order conflict' then raise;end if;end;
 begin
  delete from public.work_order_lines where work_order_id=md5('work:RL-DEMO-WO-0008')::uuid;
  delete from public.work_orders where id=md5('work:RL-DEMO-WO-0008')::uuid;
  perform pg_temp.import_pilot();raise exception 'Partial pair accepted';
 exception when raise_exception then if sqlerrm<>'Partial pilot pair' then raise;end if;end;
 delete from public.ywi_new_work_gate_receipts_421 where target_id=md5('work:RL-DEMO-WO-0008')::uuid;
 begin perform pg_temp.import_pilot();raise exception 'Missing receipt accepted';exception when raise_exception then if sqlerrm<>'Incomplete pilot history' then raise;end if;end;
end$$;
rollback to before_drafts;
do $$begin
 if exists(select from public.estimates) or exists(select from public.work_orders)
  or exists(select from public.work_order_lines) or exists(select from public.ywi_new_work_gate_receipts_421)
  or (select count(*) from pilot_source)<>8 or (select count(*) from public.ywi_company_site_links_422)<>1
  then raise exception 'Draft rollback did not restore baseline';end if;
 if pg_temp.import_pilot()<>8 then raise exception 'Reimport after rollback failed';end if;
 if pg_temp.import_pilot()<>0 then raise exception 'Replay duplicated work';end if;
 if (select count(*) from public.estimates)<>8 or (select count(*) from public.work_orders where status='draft')<>8 or (select count(*) from public.work_order_lines)<>24 or (select count(*) from public.ywi_new_work_gate_receipts_421)<>16 or (select sum(total_amount) from public.work_orders)<>4207.56 or (select sum(line_total) from public.work_order_lines)<>3723.52 then raise exception 'Pilot readback mismatch';end if;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 insert into public.app_profile_module_permissions values('10000000-0000-4000-8000-000000000002','jobs','create');
 begin perform pg_temp.import_pilot();raise exception 'Foreign owner replay accepted';exception when raise_exception then if sqlerrm not like '421 company service disabled or owner mismatch%' then raise;end if;end;
end$$;
select count(*) as isolated_jobs,sum(total_amount) as isolated_total from public.work_orders;
-- Independent synthetic cost and receipt controls. Undo edits before replay.
select set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
savepoint cost_probe;
do $$
declare w uuid:=md5('work:RL-DEMO-WO-0001')::uuid; r uuid:=gen_random_uuid();
begin
 if (select count(*) from public.work_orders where line_count=3 and total_cost=0
     and margin_amount=subtotal and margin_percent=100 and received_cost_total=0
     and actual_material_cost_total=0 and rollup_updated_at is not null)<>8
 then raise exception 'Initial pilot rollup failed';end if;
 insert into public.material_receipts values(r,w);
 insert into public.material_receipt_lines values(r,null,7.25),
 (r,(select id from public.work_order_lines where work_order_id=w and line_order=3),12.75);
 update public.work_order_lines set unit_cost=20, actual_material_cost=12.75,
  line_total=999 where work_order_id=w and line_order=3;
 if not exists(select from public.work_orders where id=w and subtotal=620 and tax_total=80.60
    and total_amount=700.60 and total_cost=40 and margin_amount=580 and margin_percent=93.55
    and received_cost_total=20 and actual_material_cost_total=12.75 and line_count=3)
 then raise exception 'Cost or receipt mismatch';end if;
 delete from public.work_order_lines where work_order_id=w and line_order=2;
 if not exists(select from public.work_orders where id=w and line_count=2 and subtotal=485
    and total_amount=565.60 and margin_amount=445 and received_cost_total=20)
 then raise exception 'Delete failed to recompute draft';end if;
end$$;
rollback to cost_probe;
do $$begin
 if pg_temp.import_pilot()<>0 or exists(select from public.work_orders where received_cost_total is distinct from 0)
 then raise exception 'Post-rollback replay mismatch';end if;
end$$;
-- Actual RPC boundary: original attached-estimate failure, corrected path, and rollback.
alter table public.work_orders add column work_type text,add column internal_notes text,add column created_by_profile_id uuid;
alter table public.estimates add column estimate_type text,add column quote_title text,add column created_by_profile_id uuid;
${get('sql/company_new_work_entitlement_421.sql','ywi_rpc_create_scoped_estimate_421')}
${get('sql/company_new_work_entitlement_421.sql','ywi_rpc_create_scoped_work_order_421')}
${get('sql/company_customer_property_continuity_422.sql','ywi_rpc_attach_draft_customer_422')}
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';e uuid;begin
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
 e:=public.ywi_rpc_create_scoped_estimate_421(c,'landscape','RPC continuity pilot');
 perform public.ywi_rpc_attach_draft_customer_422(c,'estimate',e,'30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001');
 perform set_config('test.estimate',e::text,true);
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Original failure',e);raise exception 'Original defect not reproduced';exception when raise_exception then if sqlerrm not like '422 work order/source estimate% mismatch' then raise;end if;end;
end$$;
${read('sql/yw623_scoped_estimate_work_order_STAGING_ONLY.sql')}
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';e uuid:=current_setting('test.estimate')::uuid;w uuid;u uuid;begin
 if has_function_privilege('anon','public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid)','EXECUTE') or not has_function_privilege('authenticated','public.ywi_rpc_create_scoped_work_order_421(uuid,text,text,uuid)','EXECUTE') then raise exception 'Incorrect RPC grants';end if;
 w:=public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Linked job',e);
 if not exists(select 1 from public.work_orders where id=w and company_id=c and estimate_id=e and client_id='30000000-0000-4000-8000-000000000001' and client_site_id='40000000-0000-4000-8000-000000000001' and status='draft') then raise exception 'Linked job readback failed';end if;
 u:=public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Standalone draft',null);
 if not exists(select 1 from public.work_orders where id=u and estimate_id is null and client_id is null and client_site_id is null) then raise exception 'Standalone compatibility lost';end if;
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'snow_removal','Wrong service',e);raise exception 'Wrong service allowed';exception when raise_exception then if sqlerrm<>'421 linked work requires a verified source estimate and property' then raise;end if;end;
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Unknown estimate','99999999-9999-4999-8999-999999999999');raise exception 'Missing estimate allowed';exception when raise_exception then if sqlerrm<>'421 linked work requires a verified source estimate and property' then raise;end if;end;
 update public.client_sites set is_active=false;
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Inactive site',e);raise exception 'Inactive property allowed';exception when raise_exception then if sqlerrm not like '422 customer/property not linked%' then raise;end if;end;
 update public.client_sites set is_active=true;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Foreign caller',e);raise exception 'Foreign caller allowed';exception when raise_exception then if sqlerrm not like '421 company service disabled or owner mismatch%' then raise;end if;end;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000001',true);
end$$;
-- 2026-12-26 catalog snapshot: these three relations have RLS with no
-- browser policies. Exercise non-owner DB roles, not just simulated user IDs.
savepoint role_probe;
alter table public.estimates enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_lines enable row level security;
grant usage on schema public to anon,authenticated;
grant select,insert,update,delete on public.estimates,public.work_orders,public.work_order_lines to anon,authenticated;
alter table public.ywi_new_work_gate_receipts_421 enable row level security;
grant select on public.ywi_new_work_gate_receipts_421 to authenticated;
grant select on public.ywi_companies to authenticated;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create policy ywi_421_owner_receipts on public.ywi_new_work_gate_receipts_421
 for select to authenticated using(exists(select 1 from public.ywi_companies c
 where c.id=company_id and c.owner_user_id=(select auth.uid())));
create function pg_temp.assert_private_drafts() returns void language plpgsql security invoker as $$
begin
 if exists(select from public.estimates) or exists(select from public.work_orders)
 or exists(select from public.work_order_lines) then raise exception 'Direct draft disclosure';end if;
 update public.work_orders set status='cancelled';
 if found then raise exception 'Direct draft change';end if;
 delete from public.work_order_lines;
 if found then raise exception 'Direct line delete';end if;
 begin
  insert into public.work_order_lines values(gen_random_uuid(),md5('work:RL-DEMO-WO-0001')::uuid,4,'labour','Denied',1,1,1);
  raise exception 'Direct line insert allowed';
 exception when insufficient_privilege then null;end;
end$$;
set local role anon;
select pg_temp.assert_private_drafts();
do $$begin
 begin perform public.ywi_rpc_create_scoped_work_order_421('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','landscape','Anonymous attempt',null);
 raise exception 'Anonymous job allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role authenticated;
select pg_temp.assert_private_drafts();
do $$declare c uuid:='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'; w uuid; begin
 if (select count(*) from public.ywi_new_work_gate_receipts_421 where company_id=c)<>19 then raise exception 'Owner receipt visibility';end if;
 w:=public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Owner role test',current_setting('test.estimate')::uuid);
 if not exists(select from public.ywi_new_work_gate_receipts_421 where target_id=w and actor_user_id=auth.uid() and company_id=c)
 then raise exception 'Missing scoped owner receipt';end if;
 perform set_config('test.uid','10000000-0000-4000-8000-000000000002',true);
 if exists(select from public.ywi_new_work_gate_receipts_421 where company_id=c) then raise exception 'Foreign receipt visible';end if;
 perform pg_temp.assert_private_drafts();
 begin perform public.ywi_rpc_create_scoped_work_order_421(c,'landscape','Foreign role test',current_setting('test.estimate')::uuid);
 raise exception 'Foreign role allowed';exception when raise_exception then if sqlerrm not like '421 company service disabled or owner mismatch%' then raise;end if;end;
end$$;
reset role;
rollback to role_probe;
do $$begin
 if (select count(*) from public.work_orders)<>10 or (select count(*) from public.work_order_lines)<>24
 or (select count(*) from public.ywi_new_work_gate_receipts_421)<>19 then raise exception 'Role probe rollback failed';end if;
end$$;
${read('sql/yw623_scoped_estimate_work_order_rollback_STAGING_ONLY.sql')}
do $$begin
 begin perform public.ywi_rpc_create_scoped_work_order_421('03bcf48e-a4f5-4427-9aba-b0f91f39b16b','landscape','Original rollback',current_setting('test.estimate')::uuid);raise exception 'Rollback not restored';exception when raise_exception then if sqlerrm not like '422 work order/source estimate% mismatch' then raise;end if;end;
end$$;
rollback;
`;
execFileSync('psql',['-X','-v','ON_ERROR_STOP=1'],{input:sql,stdio:['pipe','inherit','inherit']});
console.log('Full rehearsal: 300 jobs, 933 lines, seven services. Isolated pilot: 8 jobs, 24 lines, 8 quotes, 16 guard receipts; rollback and replay checked. Not a production import.');