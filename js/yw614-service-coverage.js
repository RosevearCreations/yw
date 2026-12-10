/* YW614: live company-scoped service evidence, not a certification. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const services={landscape:'Landscaping',snow_removal:'Snow removal',snow_plowing:'Snow plowing',construction:'Construction',arboriculture:'Arboriculture',septic:'Septic',water_parks:'Aquatic and recreational facilities'};
const fields=[['estimate_count','Quotations'],['work_order_count','Work orders'],['linked_estimate_order_count','Linked quotes/jobs'],['dispatch_count','Dispatch records'],['completed_session_count','Completed visits'],['quality_run_count','Quality reviews']];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function mount(host,{getClient,allowed,companyId}){
 const status=el('p'),refresh=el('button','Refresh seven-service evidence'),results=el('div');refresh.type='button';status.setAttribute('role','status');
 host.replaceChildren(el('h3','Seven-service operational acceptance'),el('p','Review actual company evidence across all seven industries. Evidence counts do not certify a complete journey, enable a service, approve safety, or authorize payments. Missing records remain outstanding.'),refresh,status,results);
 let epoch=0;
 function reset(){epoch++;refresh.disabled=false;results.replaceChildren();status.textContent='Refresh to check current service coverage.';}
 async function load(){
  const g=++epoch,c=companyId();refresh.disabled=true;results.replaceChildren();status.textContent='Checking scoped service evidence…';
  const current=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected;
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();if(!current())return;if(u.error||!uuid(u.data?.user?.id))throw Error('Verify your signed-in account');
   const r=await sb.rpc('ywi_614_owner_service_coverage',{p_company:c});
   if(!current())return;
   const d=r.data;if(r.error||d?.state!=='service_coverage'||d.company_id!==c||d.acceptance_certified!==false||d.entitlement_changes_authorized!==false||d.external_actions_authorized!==false||!Array.isArray(d.services)||d.services.length!==7)throw Error(r.error?.message||'Invalid service coverage receipt');
   const seen=new Set();
   for(const row of d.services){if(!Object.hasOwn(services,row.module_key)||seen.has(row.module_key)||typeof row.enabled!=='boolean'||row.acceptance_certified!==false||!fields.every(([k])=>Number.isSafeInteger(row[k])&&row[k]>=0))throw Error('Invalid service evidence');seen.add(row.module_key);
    const expected=!row.enabled?'disabled':fields.some(([k])=>row[k]===0)?'missing_evidence':'evidence_present_review_required';
    if(row.coverage_state!==expected)throw Error('Inconsistent service coverage state');
   }
   const table=el('table'),head=el('thead'),tr=el('tr');for(const title of ['Service','Coverage',...fields.map(f=>f[1])]){const th=el('th',title);th.scope='col';tr.append(th);}head.append(tr);table.append(head);const body=el('tbody');
   for(const key of Object.keys(services)){const row=d.services.find(x=>x.module_key===key),line=el('tr'),th=el('th',services[key]);th.scope='row';line.append(th,el('td',row.coverage_state==='disabled'?'Disabled — entitlement review required':row.coverage_state==='missing_evidence'?'Missing evidence':'Evidence present — review required'));for(const [k] of fields)line.append(el('td',row[k]));body.append(line);}
   table.append(body);results.append(table);
   const enabled=d.services.filter(x=>x.enabled).length,covered=d.services.filter(x=>x.coverage_state==='evidence_present_review_required').length;
   status.textContent=enabled+'/7 services enabled · '+covered+'/7 with recorded coverage · 0/7 certified by this review. Full operational acceptance requires execution and verification of complete journeys.';
  }catch(e){if(g===epoch){results.replaceChildren();status.textContent='HOLD · '+String(e.message||'Coverage unavailable');}}
  finally{if(g===epoch)refresh.disabled=false;}
 }
 refresh.addEventListener('click',load);reset();return {reset};
}
window.YW614Coverage={mount};
})();
