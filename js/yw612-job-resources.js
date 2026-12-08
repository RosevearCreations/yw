/* YW612: owner-only, read-only original job resource review. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function mount(host,{getClient,allowed,companyId}){
 let epoch=0,busy=false,actor=null,company=null;
 const status=el('p','Refresh the original linked work orders to begin.');status.setAttribute('role','status');
 const orders=el('select');orders.setAttribute('aria-label','Resource review work order');
 const result=el('div'),refresh=el('button','Refresh resource work orders'),review=el('button','Review selected job resources');
 refresh.type=review.type='button';review.disabled=true;
 host.replaceChildren(el('h3','Materials, inventory & equipment intelligence'),el('p','Review the original job estimates, receipts, issues and equipment checkout evidence. This is not a stock balance, purchase order, invoice or equipment clearance.'),refresh,orders,review,status,result);
 function reset(){epoch++;busy=false;actor=null;company=null;orders.replaceChildren(new Option('Choose linked work order',''));review.disabled=true;refresh.disabled=false;result.replaceChildren();status.textContent='Refresh the original linked work orders to begin.';}
 async function load(order){
  if(busy)return;
  const g=++epoch,c=companyId();busy=true;refresh.disabled=review.disabled=true;result.replaceChildren();
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();const active=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected;
   if(!active())return;
   if(u.error||!uuid(u.data?.user?.id))throw Error('Verify your signed-in account');
   if(actor&&(actor!==u.data.user.id||company!==c))throw Error('Workspace changed; refresh');
   actor=u.data.user.id;company=c;
   const r=await sb.rpc('ywi_612_owner_job_resources',{p_company:c,p_order:order||null});
   if(!active())return;
   const d=r.data;
   if(r.error||d?.company_id!==c||d.stock_posting!==false||d.purchase_authorized!==false)throw Error(r.error?.message||'No verified job resource receipt');
   if(!order){
    if(d.state!=='choose_order'||!Array.isArray(d.orders)||d.orders.length>100||d.orders.some(o=>!uuid(o.id)))throw Error('Invalid work order roster');
    orders.replaceChildren(new Option('Choose linked work order',''));for(const o of d.orders)orders.append(new Option(o.number+' · '+o.status,o.id));
    status.textContent=d.orders.length?d.orders.length+' original linked work order(s).':'No linked work orders. Importing photographs does not create jobs.';
   }else{
    if(d.state!=='job_resources'||d.work_order_id!==order||d.field_release_authorized!==false||d.global_stock_balance_verified!==false||!['planned','received','issued','equipment'].every(k=>Array.isArray(d[k])&&d[k].length<=100))throw Error('Invalid job resource receipt');
    const groups=[['planned','Planned materials',['description','quantity','received_quantity']],['received','Original receipts',['receipt_number','receipt_status','description','quantity']],['issued','Original material issues',['issue_number','issue_status','description','quantity','usage_type','allocation_evidence']],['equipment','Original equipment sign-outs',['equipment_code','equipment_name','verification_status','checkout_safety_test_status','is_locked_out','defect_status','identifier_registered','next_service_due_date','next_inspection_due_date','open_service_tasks','allocation_evidence','field_release']]];
    for(const [key,title,fields] of groups){const section=el('section');section.append(el('h4',title+' ('+d[key].length+')'));if(!d[key].length)section.append(el('p','No verified linked records.'));for(const row of d[key]){const p=el('p',fields.map(k=>k.replaceAll('_',' ')+': '+(row[k]??'not recorded')).join(' · '));section.append(p);}result.append(section);}
    status.textContent='Current linked evidence read. Quantities are line-specific; no company-wide stock balance or safe-to-operate decision.';
    const qbox=el('section'),qs=el('p','Load private supplier quotes for this job.'),qrows=el('div'),line=el('select');
    line.setAttribute('aria-label','Quote material line');line.append(new Option('Choose material line',''));for(const p of d.planned)line.append(new Option(p.description,p.id));
    const field=(label,type)=>{const n=el('input');n.type=type;n.setAttribute('aria-label',label);return n;};
    const supplier=field('Supplier label','text'),qty=field('Quoted quantity','number'),price=field('Quoted unit price','number'),freight=field('Quoted freight','number'),expiry=field('Quote valid until','date'),currency=el('select'),confirmed=field('Confirm private quote draft','checkbox');
    supplier.maxLength=120;qty.step='0.001';price.step='0.0001';freight.step='0.01';freight.value='0';currency.setAttribute('aria-label','Quote currency');currency.append(new Option('CAD','CAD'),new Option('USD','USD'));
    const refreshQ=el('button','Load supplier quotes'),saveQ=el('button','Save private supplier quote');refreshQ.type=saveQ.type='button';saveQ.disabled=!d.planned.length;
    let pending=false,operation=null;
    const current=()=>active()&&orders.value===order&&qbox.isConnected;
    const wrap=(name,n)=>{const label=el('label',name);label.append(n);return label;};
    const request=async(payload)=>{
      if(pending||!current())return;pending=true;refreshQ.disabled=saveQ.disabled=true;
      try{
        const user=await sb.auth.getUser();if(!current()||user.error||user.data?.user?.id!==actor)throw Error('Workspace or session changed');
        const rr=await sb.rpc('ywi_612_supplier_quotes',{p_company:c,p_order:order,p_payload:payload});
        if(!current())return;
        const data=rr.data;if(rr.error||data?.company_id!==c||data.work_order_id!==order||data.state!=='private_quote_drafts'||data.purchase_authorized!==false||data.stock_posting!==false||!Array.isArray(data.quotes)||data.quotes.length>100)throw Error(rr.error?.message||'Invalid quote receipt');
        qrows.replaceChildren();for(const q of data.quotes){const material=d.planned.find(p=>p.id===q.work_order_line_id);qrows.append(el('p',[material?.description||'Original line changed — review',q.supplier_label,q.quantity+' units',q.currency+' '+q.estimated_pre_tax_total+' before tax',q.current_quote?'Current':'Expired',q.valid_until].join(' · ')));}
        qs.textContent=data.quotes.length+' saved private quote(s). Compare only matching material, quantity and currency. No order placed.';if(payload){operation=null;confirmed.checked=false;}
      }catch(e){if(current())qs.textContent='HOLD · '+String(e.message||'Quote unavailable');}
      finally{if(current()){pending=false;refreshQ.disabled=false;saveQ.disabled=!d.planned.length;}}
    };
    refreshQ.addEventListener('click',()=>request(null));
    saveQ.addEventListener('click',()=>{
      if(!confirmed.checked||!line.value||!supplier.value.trim()||!qty.value||!price.value||!freight.value||!expiry.value){qs.textContent='Complete the quote and confirm the private draft.';return;}
      const p={line_id:line.value,supplier:supplier.value.trim(),quantity:qty.value,unit_price:price.value,freight:freight.value,currency:currency.value,valid_until:expiry.value,confirmed:true};
      const key=JSON.stringify(p);if(!operation||operation.key!==key)operation={key,id:crypto.randomUUID()};request({...p,operation_id:operation.id});
    });
    qbox.append(el('h4','Private supplier quotation comparison'),el('p','Manually record a supplier quote. This does not contact the supplier, place an order, reserve stock, or post costs.'),wrap('Material',line),wrap('Supplier',supplier),wrap('Quantity',qty),wrap('Unit price',price),wrap('Freight',freight),wrap('Currency',currency),wrap('Valid until',expiry),wrap('Confirm draft',confirmed),refreshQ,saveQ,qs,qrows);result.append(qbox);

   }
  }catch(e){if(g===epoch)status.textContent='HOLD · '+String(e.message||'Review unavailable');}finally{if(g===epoch){busy=false;refresh.disabled=false;review.disabled=!orders.value;}}
 }
 orders.addEventListener('change',()=>{result.replaceChildren();review.disabled=busy||!orders.value;});
 refresh.addEventListener('click',()=>{reset();load(null);});review.addEventListener('click',()=>load(orders.value));
 reset();return {reset};
}
window.YW612Resources={mount};
})();
