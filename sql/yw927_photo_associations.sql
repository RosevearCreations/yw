-- Explicit source references and labelled examples only. Preserve inventory identity.
do $$
begin
 insert into yw_demo_927.links
 select r.company_id,r.kind,r.ref,k,v from yw_demo_927.records r
 cross join lateral jsonb_each_text(r.body) x(k,v)
 join yw_demo_927.records i on i.company_id=r.company_id and i.kind='images' and i.ref=v
 where k in ('reference_photo_id','synthetic_photo_reference','photo_reference','photo_ref')
 on conflict do nothing;
 if (select count(*) from yw_demo_927.links where relation in ('reference_photo_id','synthetic_photo_reference','photo_reference','photo_ref'))<>1021 then raise exception 'Missing original photo references';end if;
 with names as (
 select ref,company_id,regexp_replace(lower(substr(body->>'asset_name',6)),'[^a-z]','','g') asset
 from yw_demo_927.records where kind='equipment_inventory')
 update yw_demo_927.records i set body=i.body||jsonb_build_object('equipment_example_ref',n.ref,'association','Illustrative equipment type only')
 from names n where i.company_id=n.company_id and i.kind='images' and i.body->>'category'='equipment'
 and regexp_replace(lower(split_part(split_part(i.body->>'caption',' —',1),': ',2)),'[^a-z]','','g')=
 case n.asset when 'plowtruck' then 'snowplowtruck' when 'watertestkit' then 'watertestingkit' when 'walkbehindmower' then 'pushmower' when 'brushchipper' then 'woodchipper' else n.asset end
 and (select count(*) from names other where other.asset=n.asset)=1;
 insert into yw_demo_927.links select company_id,kind,ref,'equipment_example_ref',body->>'equipment_example_ref' from yw_demo_927.records where kind='images' and body?'equipment_example_ref' on conflict do nothing;
end$$;