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
   }
  }catch(e){if(g===epoch)status.textContent='HOLD · '+String(e.message||'Review unavailable');}finally{if(g===epoch){busy=false;refresh.disabled=false;review.disabled=!orders.value;}}
 }
 orders.addEventListener('change',()=>{result.replaceChildren();review.disabled=busy||!orders.value;});
 refresh.addEventListener('click',()=>{reset();load(null);});review.addEventListener('click',()=>load(orders.value));
 reset();return {reset};
}
window.YW612Resources={mount};
})();
