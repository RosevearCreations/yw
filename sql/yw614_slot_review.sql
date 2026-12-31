-- Read-only checks using the original local wall times of synthetic bookings.
create function yw_demo_927.slot_check(c uuid,b text,proposed timestamp,asset text)
returns jsonb language plpgsql stable set search_path='' as $$
declare src jsonb; a jsonb; finish timestamp; conflicts jsonb; reasons text[]:='{}'; job text; n int;
begin
 select body into strict src from yw_demo_927.records where company_id=c and kind='bookings' and ref=b and body->'synthetic'='true';
 if not exists(select from yw_demo_927.services where company_id=c and service=src->>'service_key' and enabled)
 then reasons:=array_append(reasons,'Service disabled');end if;
 if src->>'status' is distinct from 'confirmed' then reasons:=array_append(reasons,'Only confirmed bookings can move');end if;
 select count(*),min(ref) into n,job from yw_demo_927.records where company_id=c and kind='work_orders' and body->>'booking_ref'=b;
 if n<>1 or not exists(select from yw_demo_927.records where company_id=c and kind='work_orders' and ref=job
  and body->>'status'='scheduled_fixture' and body->>'crew_ref'=src->>'crew_ref' and body->>'property_ref'=src->>'property_ref'
  and body->>'customer_ref'=src->>'customer_ref' and body->>'service_key'=src->>'service_key' and body->'field_release_authorized'='false')
 then reasons:=array_append(reasons,'No single scheduled job matches this booking');end if;
 if not exists(select from yw_demo_927.records where company_id=c and kind='crews' and ref=src->>'crew_ref' and body->>'status'='active_fixture' and body->>'service_key'=src->>'service_key')
 then reasons:=array_append(reasons,'No matching active crew');end if;
 finish:=proposed+((src->>'scheduled_end')::timestamp-(src->>'scheduled_start')::timestamp);
 if proposed is null or not isfinite(proposed) or finish is null or finish<=proposed then raise exception 'Invalid trial interval';end if;
 select coalesce(jsonb_agg(ref order by ref),'[]') into conflicts from yw_demo_927.records
 where company_id=c and kind='work_orders' and body->>'crew_ref'=src->>'crew_ref' and body->>'booking_ref'<>b
 and (body->>'scheduled_start')::timestamp<finish and (body->>'scheduled_end')::timestamp>proposed;
 if jsonb_array_length(conflicts)>0 then reasons:=array_append(reasons,'Crew already assigned');end if;
 if asset is not null then
  select body into a from yw_demo_927.records where company_id=c and kind='equipment_inventory' and ref=asset and body->>'service_key'=src->>'service_key';
  if a is null then reasons:=array_append(reasons,'Equipment unavailable for this service');
  elsif a->'locked_out' is distinct from 'false'::jsonb or a->>'status' is distinct from 'available' then reasons:=array_append(reasons,'Equipment locked or unavailable');
  elsif ((a->>'next_inspection_due')::date>finish::date and (a->>'next_service_due')::date>finish::date) is not true then reasons:=array_append(reasons,'Equipment review due');
  end if;
  if exists(select from yw_demo_927.records where company_id=c and kind='equipment_allocations' and body->>'asset_ref'=asset
   and body->>'work_order_ref' is distinct from job and (body->>'checked_out_at')::timestamp<finish and coalesce((body->>'returned_at')::timestamp,'infinity')>proposed)
  then reasons:=array_append(reasons,'Equipment already allocated');end if;
 end if;
 return jsonb_build_object('booking',b,'job',job,'crew',src->>'crew_ref','start',proposed,'finish',finish,'conflicts',conflicts,'holds',reasons,'asset',asset,'dispatch',false);
end$$;
revoke all on function yw_demo_927.slot_check(uuid,text,timestamp,text) from public,anon,authenticated;
create function public.ywi_927_slot(p_company uuid,p_booking text,p_start timestamp,p_asset text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'slot',yw_demo_927.slot_check(p_company,p_booking,p_start,p_asset));
end$$;
revoke all on function public.ywi_927_slot(uuid,text,timestamp,text) from public,anon;
grant execute on function public.ywi_927_slot(uuid,text,timestamp,text) to authenticated;