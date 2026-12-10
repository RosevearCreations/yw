/* YW615: original financial continuity, not posting or payment. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const groups=[['quote_lines','Original customer-visible quotation lines',['description','quantity','unit_price','discount_amount','line_total']],['work_order_lines','Original customer-visible work order lines',['description','quantity','unit_price','discount_amount','line_total','change_order_id']],['change_orders','Change order evidence',['change_order_number','status','customer_authorization_status','scope_application_status','invoice_evidence_status','actual_charge_delta']],['completion_reviews','Completion and signoff evidence',['review_status','closeout_evidence_complete','supervisor_signoff_complete','client_signoff_complete','all_sessions_signed_off','accounting_ready']],['invoice_candidates','Existing invoice candidates',['candidate_number','candidate_status','subtotal','tax_total','total_amount']],['invoices','Existing invoice headers',['invoice_number','invoice_status','invoice_date','subtotal','tax_total','total_amount','balance_due']]];
function mount(host,{getClient,allowed,companyId}){
 const status=el('p'),orders=el('select'),refresh=el('button','Refresh financial work orders'),more=el('button','Load more financial work orders'),review=el('button','Review estimate-to-invoice continuity'),result=el('div');
 orders.setAttribute('aria-label','Financial review work order');status.setAttribute('role','status');for(const b of [refresh,more,review])b.type='button';
 host.replaceChildren(el('h3','Estimate-to-invoice financial continuity'),el('p','Compare original visible quote and work-order lines, extras, closeout and existing invoice evidence. Two-factor owner session required. Differences are review indicators, not a final invoice calculation. No posting, payment or invoice generation.'),refresh,more,orders,review,status,result);
 let epoch=0,busy=false,actor=null,company=null,cursor=null;
 function reset(){epoch++;busy=false;actor=null;company=null;cursor=null;orders.replaceChildren(new Option('Choose linked job',''));more.hidden=true;refresh.disabled=more.disabled=false;review.disabled=true;result.replaceChildren();status.textContent='Refresh authorized jobs to begin.';}
 async function load(order,append=false){
  if(busy)return;
  const g=++epoch,c=companyId();busy=true;refresh.disabled=more.disabled=review.disabled=true;result.replaceChildren();
  const active=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected&&(!order||orders.value===order);
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();if(!active())return;
   if(u.error||!uuid(u.data?.user?.id))throw Error('Verify your signed-in account');
   if(actor&&(actor!==u.data.user.id||company!==c))throw Error('Workspace changed; refresh');
   actor=u.data.user.id;company=c;
   const r=await sb.rpc('ywi_615_owner_invoice_continuity',{p_company:c,p_order:order||null,p_after:append?cursor:null});
   if(!active())return;
   const d=r.data;if(r.error||d?.company_id!==c||d.posting_authorized!==false)throw Error(r.error?.message||'Invalid financial evidence');
   if(!order){
    if(d.state!=='choose_order'||!Array.isArray(d.orders)||d.orders.length>100||d.orders.some(o=>!uuid(o.id))||(d.next_cursor!=null&&(!uuid(d.next_cursor)||d.next_cursor===cursor)))throw Error('Invalid job roster');
    if(!append)orders.replaceChildren(new Option('Choose linked job',''));
    const known=new Set(Array.from(orders.options,o=>o.value));for(const o of d.orders){if(!known.has(o.id)){orders.append(new Option(o.number+' · '+o.status,o.id));known.add(o.id);}}
    cursor=d.next_cursor||null;more.hidden=!cursor;status.textContent=(orders.options.length-1)+' original company job(s) loaded.';
   }else{
    if(d.state!=='invoice_continuity'||d.work_order_id!==order||d.invoice_generated!==false||d.financial_acceptance_certified!==false||typeof d.estimate_link_verified!=='boolean'||!Number.isSafeInteger(d.unlinked_extra_line_count)||d.unlinked_extra_line_count<0||!groups.every(([k])=>Array.isArray(d[k])&&d[k].length<=100))throw Error('Invalid invoice evidence');
    const money=v=>v===null||v===undefined?'not available':Number.isFinite(Number(v))?Number(v).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}):'invalid amount';
    result.append(el('h4','Visible line comparison'),el('p','Quotation visible lines: '+money(d.quote_visible_line_total)+' · Work order visible lines: '+money(d.job_visible_line_total)+' · Difference: '+money(d.visible_line_variance)),el('p','Estimate link verified: '+d.estimate_link_verified+' · Estimate approval: '+(d.estimate_approval_status??'not recorded')+' · Work order approval: '+(d.order_approval_status??'not recorded')+' · Unlinked extra lines: '+d.unlinked_extra_line_count));
    for(const [key,title,fields] of groups){const section=el('section');section.append(el('h4',title+' ('+d[key].length+')'));if(!d[key].length)section.append(el('p','No linked evidence recorded.'));for(const row of d[key])section.append(el('p',fields.map(k=>k.replaceAll('_',' ')+': '+(row[k]??'not recorded')).join(' · ')));result.append(section);}
    status.textContent=(!d.estimate_link_verified||d.unlinked_extra_line_count>0?'HOLD · Original scope or extra linkage needs review. ':'Review required · ')+ 'No invoice generated or financial posting authorized.';
   }
  }catch(e){if(g===epoch)status.textContent='HOLD · '+String(e.message||'Financial review unavailable');}
  finally{if(g===epoch){busy=false;refresh.disabled=more.disabled=false;review.disabled=!orders.value;}}
 }
 orders.addEventListener('change',()=>{epoch++;busy=false;result.replaceChildren();refresh.disabled=more.disabled=false;review.disabled=!orders.value;status.textContent='Review selected job to read current evidence.';});
 refresh.addEventListener('click',()=>{reset();load(null);});more.addEventListener('click',()=>{if(cursor)load(null,true);});review.addEventListener('click',()=>load(orders.value));reset();return {reset};
}
window.YW615Continuity={mount};
})();
