/* YW613 original job evidence; never payroll, legal or field release. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function mount(host,{getClient,allowed,companyId}){
 const status=el('p'),orders=el('select'),refresh=el('button','Refresh workforce work orders'),more=el('button','Load more workforce work orders'),review=el('button','Review selected job workforce'),result=el('div');
 const search=el('input'),count=el('span'),roster=new Map();
 search.type='search';search.placeholder='Job number or status';search.autocomplete='off';
 search.setAttribute('aria-label','Search loaded workforce work orders');
 count.setAttribute('aria-live','polite');
 orders.setAttribute('aria-label','Workforce review work order');status.setAttribute('role','status');for(const b of [refresh,more,review])b.type='button';
 host.replaceChildren(el('h3','Workforce, safety and quality review'),el('p','Review recorded time totals, safety plans, quality deficiencies and rework for an original company job. Detailed review requires current two-factor authentication. This does not approve payroll, training qualifications, legal compliance or field release.'),refresh,more,search,count,orders,review,status,result);
 let epoch=0,busy=false,actor=null,company=null,cursor=null;
 function reset(){roster.clear();search.disabled=true;search.value=count.textContent="";epoch++;busy=false;actor=null;company=null;cursor=null;orders.replaceChildren(new Option('Choose linked job',''));more.hidden=true;refresh.disabled=more.disabled=false;review.disabled=true;result.replaceChildren();status.textContent='Refresh authorized jobs to begin.';}
 async function load(order,append=false){
  if(busy)return;
  search.disabled=true;
  const g=++epoch,c=companyId();busy=true;refresh.disabled=more.disabled=review.disabled=true;result.replaceChildren();
  const active=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected&&(!order||orders.value===order);
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();if(!active())return;
   if(u.error||!uuid(u.data?.user?.id))throw Error('Verify your signed-in account');
   if(actor&&(actor!==u.data.user.id||company!==c))throw Error('Workspace changed; refresh');
   actor=u.data.user.id;company=c;
   const r=await sb.rpc('ywi_613_owner_workforce_review',{p_company:c,p_order:order||null,p_after:append?cursor:null});
   if(!active())return;
   const d=r.data;if(r.error||d?.company_id!==c||d.payroll_authorized!==false||d.field_release_authorized!==false)throw Error(r.error?.message||'Invalid workforce evidence');
   if(!order){
    if(d.state!=='choose_order'||!Array.isArray(d.orders)||d.orders.length>100||d.orders.some(o=>!uuid(o.id))||(d.next_cursor!=null&&(!uuid(d.next_cursor)||d.next_cursor===cursor)))throw Error('Invalid job roster');
    if(!append)roster.clear();
    for(const o of d.orders)roster.set(o.id,o.number+' · '+o.status);
    filter();
    cursor=d.next_cursor||null;more.hidden=!cursor;status.textContent=roster.size+' original company job(s) loaded.';
   }else{
    const groups=[['attendance','Recorded time by job session',['session_date','session_status','entry_count','recorded_paid_minutes','recorded_break_minutes','review_required_count']],['safety','Original safety plans',['plan_number','field_date','plan_status','stop_work_required','utility_locate_confirmed','supervisor_review_status']],['quality','Quality control runs',['run_status','review_status','crew_completed_at','reviewed_at']],['deficiencies','Quality deficiencies',['severity','deficiency_status','opened_at','resolved_at']],['rework','Rework events',['event_type','recorded_at','proof_reference_present']]];
    if(d.state!=='workforce_review'||d.work_order_id!==order||d.qualification_verified!==false||d.legal_compliance_certified!==false||!groups.every(([k])=>Array.isArray(d[k])&&d[k].length<=100))throw Error('Invalid job review receipt');
    for(const [key,title,fields] of groups){const section=el('section');section.append(el('h4',title+' ('+d[key].length+')'));if(!d[key].length)section.append(el('p','No linked evidence recorded.'));for(const row of d[key])section.append(el('p',fields.map(k=>k.replaceAll('_',' ')+': '+(row[k]??'not recorded')).join(' · ')));result.append(section);}
    status.textContent=d.safety.some(x=>x.stop_work_required===true)?'STOP WORK recorded in original safety evidence. Do not release work from this review.':'Recorded evidence only. Missing records are not approval; no field release or payroll authorization.';
   }
  }catch(e){if(g===epoch)status.textContent='HOLD · '+String(e.message||'Workforce review unavailable');}
  finally{if(g===epoch){if(!allowed()||companyId()!==c){reset();return;}search.disabled=!roster.size;busy=false;refresh.disabled=more.disabled=false;review.disabled=!orders.value;}}
 }
 function filter(){
  const ref=orders.value,q=search.value.trim().toLowerCase();
  const entries=[...roster].filter(([,label])=>label.toLowerCase().includes(q));
  orders.replaceChildren(new Option('Choose linked job',''),...entries.map(([id,label])=>new Option(label,id)));
  if(ref&&entries.some(([id])=>id===ref))orders.value=ref;
  else if(ref){result.replaceChildren();status.textContent='Selection cleared. Choose a matching job.';}
  review.disabled=busy||!orders.value;
  count.textContent=entries.length+' of '+roster.size+' loaded jobs';
 }
 search.addEventListener('input',()=>{if(!allowed()||companyId()!==company){reset();return;}if(!busy)filter();});
 orders.addEventListener('change',()=>{search.disabled=!roster.size;epoch++;busy=false;result.replaceChildren();refresh.disabled=more.disabled=false;review.disabled=!orders.value;status.textContent='Review selected job to read current evidence.';});
 refresh.addEventListener('click',()=>{reset();load(null);});more.addEventListener('click',()=>{if(cursor)load(null,true);});review.addEventListener('click',()=>load(orders.value));
 reset();return {reset};
}
window.YW613Workforce={mount};
})();
