CREATE OR REPLACE FUNCTION yw_demo_927.stock_source(c uuid, m text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with r as materialized (
  select kind,ref,body b from yw_demo_927.records where company_id=c and
  (kind='materials' and ref=m or kind in ('inventory_balances','supplier_quotes','purchase_order_lines','material_receipt_lines','material_issues','stock_adjustments') and body->>'material_ref'=m)
 )
 select jsonb_build_object(
 'material',(select b from r where kind='materials'),
 'balance',(select b from r where kind='inventory_balances'),
 'quotes',(select jsonb_agg(b order by ref) from r where kind='supplier_quotes'),
 'line',(select b from r where kind='purchase_order_lines'),
 'purchase',(select body from yw_demo_927.records where company_id=c and kind='purchase_orders' and ref=(select b->>'purchase_order_ref' from r where kind='purchase_order_lines')),
 'deliveries',(select jsonb_agg(jsonb_build_object('line',b,'receipt',h.body) order by r.ref) from r left join yw_demo_927.records h on h.company_id=c and h.kind='material_receipts' and h.ref=r.b->>'receipt_ref' where r.kind='material_receipt_lines'),
 'issues',coalesce((select jsonb_agg(jsonb_build_object('id',ref,'quantity',b->'quantity','unit',b->'unit','job',b->'work_order_ref') order by ref) from r where kind='material_issues' and b->>'stock_posting'='false'),'[]'),
 'adjustments',coalesce((select jsonb_agg(b order by ref) from r where kind='stock_adjustments'),'[]'))
 where exists(select from r where kind='materials');
$function$;
CREATE OR REPLACE FUNCTION public.ywi_927_stock(p_company uuid, p_material text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if p_company is distinct from '03bcf48e-a4f5-4427-9aba-b0f91f39b16b' or public.ywi_610_import_authorized() is not true
 or not exists(select from public.ywi_companies c join public.profiles p on p.id=c.owner_user_id and p.is_active where c.id=p_company and c.owner_user_id=auth.uid())
 then raise exception 'Verified owner required' using errcode='42501';end if;
 return jsonb_build_object('company',p_company,'simulation',true,'posting',false,'stock',yw_demo_927.stock_source(p_company,p_material));
end$function$;
revoke all on function yw_demo_927.stock_source(uuid,text) from public,anon,authenticated;
revoke all on function public.ywi_927_stock(uuid,text) from public,anon;
grant execute on function public.ywi_927_stock(uuid,text) to authenticated;