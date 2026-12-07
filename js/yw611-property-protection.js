/* YW611: original-zone protection and live revision reconciliation. */
(()=>{'use strict';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
const select=(name,options)=>{const n=el('select');n.setAttribute('aria-label',name);n.append(new Option('Choose…',''));for(const [id,title] of options)n.append(new Option(title,id));return n;};
const label=(name,control)=>{const n=el('label',name);n.append(control);return n;};
const btn=(name,fn)=>{const n=el('button',name);n.type='button';n.addEventListener('click',fn);return n;};
const categories=[['new_turf','New turf'],['plants','Plants'],['access','Access'],['utilities','Utilities'],['other','Other']];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function mount(host,{getClient,allowed,companyId,siteId}){
 let epoch=0,rows=null,busy=false,actor=null,operation=null;
 const status=el('p','Load current protection records before editing.');status.setAttribute('role','status');
 const controls=el('div');
 const refresh=btn('Refresh protection & upcoming visits',load);
 host.replaceChildren(el('h4','Property protection & temporary no-work zones'),el('p','Protect an existing mapped zone for exactly two scheduled visits. Affected visits remain on HOLD until the owner reviews and revises the restriction; a crew receipt does not release work.'),refresh,status,controls);
 async function call(action,payload,g){
  const sb=getClient();if(!allowed()||!host.isConnected||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner session required');
  const a=await sb.auth.getUser();if(a.error||!uuid(a.data?.user?.id)||g!==epoch||!allowed()||!host.isConnected)throw Error('Session changed');
  if(actor&&actor!==a.data.user.id)throw Error('Session changed');actor=a.data.user.id;
  const r=await sb.rpc('ywi_611_owner_protection',{p_action:action,p_payload:{company_id:companyId,site_id:siteId,...payload}});
  if(g!==epoch||!allowed()||!host.isConnected)throw Error('Workspace changed');
  if(r.error||!r.data)throw Error(r.error?.message||'No verified server receipt');return r.data;
 }
 async function load(){
  if(busy)return;const g=++epoch;busy=true;refresh.disabled=true;controls.replaceChildren();rows=null;
  try{const d=await call('list',{},g);if(d.state!=='protection_list'||d.company_id!==companyId||d.site_id!==siteId||!['zones','visits','restrictions'].every(k=>Array.isArray(d[k])&&d[k].length<=100))throw Error('Invalid protection roster');
   rows=d;render();status.textContent=d.restrictions.length+' current protection record(s). Choose a zone.';
  }catch(e){if(g===epoch)status.textContent='HOLD · '+e.message;}finally{if(g===epoch){busy=false;refresh.disabled=false;}}
 }
 function render(){
  controls.replaceChildren();if(!rows)return;
  const zone=select('Protected zone',rows.zones.map(x=>[x.id,x.zone_name]));
  const visits=rows.visits.map(x=>[x.id,x.work_order_number+' · '+new Date(x.scheduled_start).toLocaleString()]);
  const first=select('First protected visit',visits),second=select('Second protected visit',visits),category=select('Protection reason category',categories);
  const reason=el('textarea');reason.setAttribute('aria-label','Protection reason');reason.maxLength=500;
  const confirm=el('input');confirm.type='checkbox';
  const detail=el('p','Select a zone to view its current restriction.');
  const save=btn('Save two-visit restriction',()=>write('restrict')),withdraw=btn('Withdraw current restriction',()=>write('withdraw'));
  const sync=()=>{const r=rows.restrictions.find(x=>x.zone_id===zone.value);detail.textContent=r?'Current revision '+r.revision+' · '+r.state+' · '+r.reason+(r.layout_changed?' · Layout changed: review required.':''):'No current restriction on this zone.';withdraw.disabled=r?.state!=='restricted';save.disabled=!zone.value||visits.length<2;operation=null;confirm.checked=false;};
  zone.addEventListener('change',sync);[first,second,category,reason].forEach(n=>n.addEventListener('input',()=>{operation=null;confirm.checked=false;}));
  async function write(action){
   if(busy||!confirm.checked||!zone.value||reason.value.trim().length<8){status.textContent='Select a zone, enter a reason and confirm.';return;}
   if(action==='restrict'&&(!first.value||!second.value||first.value===second.value||!category.value)){status.textContent='Select two different upcoming visits and a reason category.';return;}
   const z=rows.zones.find(x=>x.id===zone.value),r=rows.restrictions.find(x=>x.zone_id===zone.value);
   const payload={zone_id:z.id,expected_revision:r?.revision||0,reason:reason.value.trim(),confirmed:true};
   if(action==='restrict')Object.assign(payload,{layout_revision:z.revision,visit_one:first.value,visit_two:second.value,category:category.value});
   const key=JSON.stringify([action,payload]);if(!operation||operation.key!==key)operation={key,id:crypto.randomUUID()};payload.operation_id=operation.id;
   const g=epoch;busy=true;save.disabled=true;withdraw.disabled=true;refresh.disabled=true;
   try{const answer=await call(action,payload,g);if(answer.state!=='protection_saved')throw Error('No verified revision receipt');operation=null;busy=false;await load();}
   catch(e){if(g===epoch)status.textContent='HOLD · '+e.message+' · Refresh if the revision changed.';}
   finally{if(g===epoch){busy=false;refresh.disabled=false;save.disabled=!zone.value||visits.length<2;withdraw.disabled=r?.state!=='restricted';}}
  }
  controls.append(label('Protected zone',zone),detail,label('Category',category),label('First visit',first),label('Second visit',second),label('Reason',reason),label('Confirm the exact change',confirm),save,withdraw);
  sync();
 }
}
async function crewCheck(sb,dispatchId,priorToken){
 if(!uuid(dispatchId)||!sb?.rpc||navigator.onLine===false)throw Error('Online protection verification is required');
 const r=await sb.rpc('ywi_611_crew_protection',{p_dispatch:dispatchId});
 const d=r.data;
 if(r.error||d?.state!=='current_protection'||d.dispatch_id!==dispatchId||!Array.isArray(d.restrictions)||!(/^[a-f0-9]{64}$/).test(d.revision_token)||d.field_release_authorized!==false||typeof d.visit_on_hold!=='boolean')throw Error(r.error?.message||'No verified protection receipt');
 return {...d,changed:!!priorToken&&priorToken!==d.revision_token};
}
window.YW611Protection={mount,crewCheck};
})();
