/* YW612: owner-only, read-only original job resource review. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function mount(host,{getClient,allowed,companyId}){
 let epoch=0,busy=false,actor=null,company=null,cursor=null;
 const status=el('p','Refresh the original linked work orders to begin.');status.setAttribute('role','status');
 const search=el('input'),count=el('span'),roster=new Map();
 search.type='search';search.placeholder='Job number or status';search.autocomplete='off';
 search.setAttribute('aria-label','Search loaded resource jobs');count.setAttribute('aria-live','polite');
 const orders=el('select');orders.setAttribute('aria-label','Resource review work order');
 const result=el('div'),refresh=el('button','Refresh resource work orders'),review=el('button','Review selected job resources');
 const more=el('button','Load more work orders');more.type='button';more.hidden=true;
 refresh.type=review.type='button';review.disabled=true;
 host.replaceChildren(el('h3','Materials, inventory & equipment intelligence'),el('p','Review the original job estimates, receipts, issues and equipment checkout evidence. This is not a stock balance, purchase order, invoice or equipment clearance.'),refresh,more,search,count,orders,review,status,result);
 function reset(){search.disabled=true;search.value=count.textContent='';roster.clear();orders.disabled=false;epoch++;busy=false;actor=null;company=null;cursor=null;more.hidden=true;orders.replaceChildren(new Option('Choose linked work order',''));review.disabled=true;refresh.disabled=false;result.replaceChildren();status.textContent='Refresh the original linked work orders to begin.';}
 async function load(order,append=false){
  if(busy)return;
  search.disabled=orders.disabled=true;
  const g=++epoch,c=companyId();busy=true;refresh.disabled=review.disabled=more.disabled=true;result.replaceChildren();
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();const active=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected;
   if(!active())return;
   if(u.error||!uuid(u.data?.user?.id))throw Error('Verify your signed-in account');
   if(actor&&(actor!==u.data.user.id||company!==c))throw Error('Workspace changed; refresh');
   actor=u.data.user.id;company=c;
   const r=await sb.rpc('ywi_612_owner_job_resources',{p_company:c,p_order:order||null,p_after:append?cursor:null});
   if(!active())return;
   const d=r.data;
   if(r.error||d?.company_id!==c||d.stock_posting!==false||d.purchase_authorized!==false)throw Error(r.error?.message||'No verified job resource receipt');
   if(!order){
    if(d.state!=='choose_order'||!Array.isArray(d.orders)||d.orders.length>100||d.orders.some(o=>!uuid(o.id)))throw Error('Invalid work order roster');
    if(d.next_cursor!=null&&(!uuid(d.next_cursor)||d.next_cursor===cursor))throw Error('Invalid work order cursor');
    if(!append)roster.clear();
    for(const o of d.orders)roster.set(o.id,o.number+' · '+o.status);
    filter();
    cursor=d.next_cursor||null;more.hidden=!cursor;
    status.textContent=roster.size?roster.size+' original linked work order(s) loaded.':'No linked work orders. Importing photographs does not create jobs.';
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
    const ebox=el('section'),identifier=field('Equipment identifier or scanned QR value','text'),lookup=el('button','Review equipment identifier'),er=el('div');
    identifier.maxLength=180;lookup.type='button';
    lookup.addEventListener('click',async()=>{
     if(!current()||lookup.disabled||!identifier.value.trim())return;
     lookup.disabled=true;er.replaceChildren(el('p','Checking original job-linked equipment…'));
     try{
      const u=await sb.auth.getUser();if(!current()||u.error||u.data?.user?.id!==actor)throw Error('Workspace or session changed');
      const r=await sb.rpc('ywi_612_owner_equipment_review',{p_company:c,p_order:order,p_identifier:identifier.value.trim()});
      if(!current()||!ebox.isConnected)return;
      const v=r.data;if(r.error||v?.company_id!==c||v.work_order_id!==order||v.field_release_authorized!==false)throw Error(r.error?.message||'Invalid equipment receipt');
      if(v.state==='identifier_unavailable'){er.replaceChildren(el('p','Identifier not available for this job. No release authorized.'));return;}
      if(v.state!=='equipment_review'||!v.equipment||!['inspections','service_tasks'].every(k=>Array.isArray(v[k])&&v[k].length<=100))throw Error('Invalid equipment review');
      er.replaceChildren(el('p',[v.equipment.equipment_code,v.equipment.equipment_name,'Locked out: '+(v.equipment.is_locked_out??'unknown'),'No field release authorized'].join(' · ')));
      for(const [key,title,fields] of [['inspections','Job inspections',['inspection_date','inspection_stage','overall_status','safety_critical_failure','return_to_service_status']],['service_tasks','Job service and breakdown tasks',['task_type','task_status','priority','due_at','resolved_at']]]){
       er.append(el('h5',title+' ('+v[key].length+')'));for(const row of v[key])er.append(el('p',fields.map(k=>k.replaceAll('_',' ')+': '+(row[k]??'not recorded')).join(' · ')));
      }
     }catch(e){if(current())er.replaceChildren(el('p','HOLD · '+String(e.message||'Equipment review unavailable')));}
     finally{lookup.disabled=false;}
    });
    ebox.append(el('h4','Equipment QR and maintenance review'),el('p','Enter a code from a scanner or type an identifier. Only equipment already linked to this job can be reviewed. Inspection and service evidence never clears a lockout.'),wrap('Equipment identifier',identifier),lookup,er);result.append(ebox);


   }
  }catch(e){if(g===epoch)status.textContent='HOLD · '+String(e.message||'Review unavailable');}finally{if(g===epoch){if(!allowed()||companyId()!==c){reset();return;}search.disabled=!roster.size;orders.disabled=busy=false;refresh.disabled=more.disabled=false;review.disabled=!orders.value;}}
 }
 function filter(){
  const ref=orders.value,q=search.value.trim().toLowerCase();
  const rows=[...roster].filter(([,label])=>label.toLowerCase().includes(q));
  orders.replaceChildren(new Option('Choose linked work order',''),...rows.map(([id,label])=>new Option(label,id)));
  if(ref&&rows.some(([id])=>id===ref))orders.value=ref;
  else if(ref){result.replaceChildren();status.textContent='Selection cleared. Choose a matching job.';}
  count.textContent=rows.length+' of '+roster.size+' loaded jobs';
  review.disabled=busy||!orders.value;
 }
 search.addEventListener('input',()=>{if(!allowed()||companyId()!==company){reset();return;}if(!busy)filter();});
 orders.addEventListener('change',()=>{result.replaceChildren();review.disabled=busy||!orders.value;});
 refresh.addEventListener('click',()=>{reset();load(null);});review.addEventListener('click',()=>load(orders.value));more.addEventListener('click',()=>{if(cursor)load(null,true);});
 reset();return {reset};
}
window.YW612Resources={mount};
})();
