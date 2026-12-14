/* YW602 property workspace: server-authorized original property/zone/job IDs.
 * A saved request or payer decision is NOT a posted invoice, crew release,
 * canonical scope application or payment. No public property data or keys.
 */
(()=>{'use strict';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const label=(name,input)=>{const l=el('label',name);l.append(input);return l;};
const input=(name,type='text',required=true)=>{const n=el('input');n.name=name;n.type=type;n.required=required;return n;};
const select=(name,items)=>{const n=el('select');n.name=name;n.required=true;n.append(new Option('Choose…',''));for(const [value,title] of items)n.append(new Option(title,value));return n;};
const button=(name,handler)=>{const n=el('button',name);n.type='button';n.addEventListener('click',handler);return n;};
const money=c=>Number.isSafeInteger(c)&&c>=0?new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(c/100):'Not available';
const states={requested:'Requested',awaiting_payer_approval:'Awaiting payer approval',customer_accepted:'Payer accepted · scope handoff pending',customer_declined:'Declined',quote_expired:'Quote expired'};
const validRect=z=>[z.x,z.y,z.w,z.h].every(Number.isInteger)&&z.x>=0&&z.y>=0&&z.w>0&&z.h>0&&z.x+z.w<=10000&&z.y+z.h<=10000;
function mount(host,{getClient,allowed=()=>true,companyOnly=false,companyId=()=>null}={}){
 let generation=0,actor='',roster=[],selected=null,data=null,busy=false,nonce=null;
 const message=el('p','Select Refresh authorized properties to begin.');message.setAttribute('role','status');
 const propertySearch=input('property_search','search',false),searchStatus=el('p');propertySearch.maxLength=100;propertySearch.autocomplete='off';propertySearch.disabled=true;searchStatus.setAttribute('aria-live','polite');
 const picker=select('property',[]),refresh=button('Refresh authorized properties',()=>load()),body=el('div');body.className='yw602-property-body';
 const h=el('h3','Private property maps & service extras');
 const secret=el('section');secret.hidden=true;secret.className='yw602-change';
 host.replaceChildren(h,el('p','View only authorized properties. Select an existing zone and work order to request a change. Pricing and approval never automatically release crew work or post an invoice.'),refresh,label('Search authorized properties',propertySearch),searchStatus,label('Property',picker),message,secret,body);
 const current=(g,id)=>generation===g&&allowed()&&actor===id;
 const key=p=>p.company_id+':'+p.site_id;
 function filterProperties(){const chosen=picker.value,words=propertySearch.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);const visible=roster.filter(p=>words.every(w=>(p.company_name+' '+p.site_name+' '+p.access_role.replaceAll('_',' ')).toLocaleLowerCase().includes(w)));const keep=roster.find(p=>key(p)===chosen);picker.replaceChildren(new Option('Choose…',''));for(const p of visible)picker.append(new Option(p.company_name+' · '+p.site_name+' · '+p.access_role,key(p)));if(keep&&!visible.includes(keep))picker.append(new Option(keep.company_name+' · '+keep.site_name+' · '+keep.access_role+' (current selection)',key(keep)));if(keep)picker.value=chosen;searchStatus.textContent=visible.length+' of '+roster.length+' authorized properties match'+(keep&&!visible.includes(keep)?'; current selection retained.':'.');}
 propertySearch.addEventListener('input',filterProperties);
 function reset(){generation++;actor='';roster=[];selected=null;data=null;busy=false;nonce=null;secret.replaceChildren();secret.hidden=true;body.replaceChildren();picker.replaceChildren(new Option('Choose…',''));propertySearch.value='';propertySearch.disabled=true;searchStatus.textContent='';message.textContent='Workspace changed. Refresh to verify access.';refresh.disabled=false;}
 async function call(action,payload,g,id){
  const sb=getClient();if(!allowed()||!sb?.auth?.getUser||!sb?.rpc)throw Error('Sign in to the authorized workspace');
  const auth=await sb.auth.getUser();
  if(auth.error||auth.data?.user?.id!==id||!current(g,id))throw Error('Session changed');
  const response=await sb.rpc('ywi_602_property_portal',{p_action:action,p_payload:payload});
  if(!current(g,id))throw Error('Session changed');
  if(response.error||!response.data)throw Error('Request withheld by property authority. Refresh access or check the selected record.');
  return response.data;
 }
 async function load(){
  if(!allowed()||busy)return;reset();const g=generation;busy=true;refresh.disabled=true;
  try{
   const sb=getClient(),a=await sb.auth.getUser();if(g!==generation||!allowed())return;
   if(a.error||!uuid(a.data?.user?.id))throw Error('Verified sign-in required');
   actor=a.data.user.id;
   const res=await call('list',{},g,actor);
   if(res.state!=='authorized_properties'||!Array.isArray(res.properties)||res.properties.length>100||res.properties.some(p=>!uuid(p.company_id)||!uuid(p.site_id)||typeof p.site_name!=='string'||!['owner','manager','payer','resident','property_owner','site_contact'].includes(p.access_role)))throw Error('Invalid property roster');
   roster=res.properties.filter(p=>companyOnly?p.access_role==='owner'&&p.company_id===companyId():p.access_role!=='owner');
   propertySearch.disabled=!roster.length;filterProperties();
   message.textContent=roster.length?roster.length+' authorized properties · choose a property and its independent role.':'No authorized properties are available. No sample data has been substituted.';
  }catch(e){if(g===generation)message.textContent='HOLD · '+e.message;}
  finally{if(g===generation){busy=false;refresh.disabled=false;}}
 }
 async function overview(keepSecret=false){
  if(keepSecret!==true){secret.replaceChildren();secret.hidden=true;}
  const g=++generation,id=actor;busy=false;refresh.disabled=false;data=null;nonce=null;body.replaceChildren();selected=roster.find(p=>p.company_id+':'+p.site_id===picker.value)||null;
  if(!selected||!allowed()){message.textContent='Choose an authorized property.';return;}
  const p=selected;message.textContent='Checking current property and work records…';
  try{
   const res=await call('overview',{company_id:p.company_id,site_id:p.site_id},g,id);
   if(res.state!=='property_overview'||res.company_id!==p.company_id||res.site_id!==p.site_id||res.access_role!==p.access_role||res.billing_performed!==false||!['zones','work_orders','changes'].every(k=>Array.isArray(res[k])&&res[k].length<=100)||res.zones.some(z=>!uuid(z.id)||typeof z.zone_name!=='string')||res.work_orders.some(w=>!uuid(w.id))||res.changes.some(c=>!uuid(c.id)))throw Error('Property response did not match current authority');
   data=res;render();message.textContent='Verified property · '+p.site_name+' · '+p.access_role;
  }catch(e){if(g===generation)message.textContent='HOLD · '+e.message;}
 }
 function mutate(action,payload,control,expected,onResult){
  if(!selected||!data||busy||!allowed())return Promise.resolve(false);
  const g=generation,id=actor,p=selected;busy=true;control.disabled=true;message.textContent='Checking and saving…';
  return call(action,{company_id:p.company_id,site_id:p.site_id,...payload},g,id).then(r=>{
   if(r.state!==expected)throw Error('Server did not acknowledge the requested action');
   if(!current(g,id))return false;
   onResult?.(r);
   return true;
  }).catch(e=>{if(current(g,id))message.textContent='HOLD · '+e.message;return false;}).finally(()=>{if(current(g,id)){busy=false;control.disabled=false;}});
 }
 function render(){
  body.replaceChildren();if(!data||!selected)return;
  const {zones,work_orders:jobs,changes,access_role:role}=data;
  const canApprove=data.can_approve===true;
  body.append(el('h4',selected.site_name+' · '+role.replaceAll('_',' ')),el('p','Property plan · schematic from saved zone placements, not a surveyed aerial image. Unplaced zones are available in the list.'));
  if(canApprove)body.append(el('p','Approval authority · per quote '+money(data.per_quote_cents)+' · remaining property budget '+money(data.approval_remaining_cents)));
  else if(role==='payer'||role==='manager'||role==='property_owner')body.append(el('p','No active financial approval delegation for this property.'));
  const zoneSelect=select('zone',zones.map(z=>[z.id,z.zone_name]));
  const map=el('div');map.className='yw602-zone-map';map.setAttribute('aria-label','Interactive property zone plan');
  for(const z of zones.filter(validRect)){
   const b=button(z.zone_name,()=>{zoneSelect.value=z.id;zoneSelect.dispatchEvent(new Event('change'));});
   const related=changes.filter(c=>c.zone_id===z.id);
   b.className='yw602-zone';b.style.left=z.x/100+'%';b.style.top=z.y/100+'%';b.style.width=z.w/100+'%';b.style.height=z.h/100+'%';
   const issueRows=Array.isArray(data.service_issues)?data.service_issues.filter(i=>i.zone_id===z.id&&!['closed','withdrawn'].includes(i.status)):[];
   b.setAttribute('aria-label',z.zone_name+' · '+related.length+' change request(s) · '+issueRows.length+' open service issue(s)');
   if(issueRows.length)b.append(el('small',' · '+issueRows.length+' issue'+(issueRows.length===1?'':'s')));
   b.dataset.state=issueRows.length?'issue':related.some(c=>c.state==='awaiting_payer_approval')?'approval':related.some(c=>c.state==='requested')?'issue':'neutral';
   map.append(b);
  }
  if(map.childElementCount)body.append(map);else body.append(el('p','No map geometry has been published for this property.'));
  body.append(label('Property zone',zoneSelect));
  if(role==='owner'&&companyOnly){
   const history=el('section');history.className='yw602-change';history.append(el('h4','Property condition history'),el('p','Recorded property issue history from the authorized property response. This is not a verified photo survey, weather observation, or complete historical audit.'));
   const filter=select('condition_history_zone',[['all','All property zones'],...zones.map(z=>[z.id,z.zone_name])]);filter.value='all';
   const output=el('div');history.append(label('Condition history zone',filter),output);
   const validTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));
   const statusAllowed=new Set(['reported','acknowledged','scheduled','in_progress','completed','closed','withdrawn']);
   function showHistory(){
    output.replaceChildren();const source=data.service_issues;
    if(!Array.isArray(source)||source.length>100){output.append(el('p','Condition history unavailable; no history inferred.'));return;}
    const zoneIds=new Set(zones.map(z=>z.id)),ids=new Set(),events=[];
    for(const i of source){
     if(!uuid(i?.id)||ids.has(i.id)||!zoneIds.has(i.zone_id)||typeof i.description!=='string'||!statusAllowed.has(i.status)||!Number.isSafeInteger(i.revision)||i.revision<1||!Array.isArray(i.timeline)||i.timeline.length!==i.revision||i.timeline.length>100){output.append(el('p','Condition history withheld: incomplete or inconsistent property issue evidence.'));return;}
     ids.add(i.id);let prior=-Infinity;
     for(const [idx,e] of i.timeline.entries()){
      if(e?.revision!==idx+1||!validTime(e.recorded_at)||Date.parse(e.recorded_at)<prior||!statusAllowed.has(e.status)||(e.note!=null&&typeof e.note!=='string')){output.append(el('p','Condition history withheld: inconsistent event sequence.'));return;}
      prior=Date.parse(e.recorded_at);events.push({zone:i.zone_id,issue:i.id,kind:i.kind,description:i.description,revision:e.revision,status:e.status,at:e.recorded_at,note:e.note});
     }
     if(i.timeline.at(-1)?.status!==i.status){output.append(el('p','Condition history withheld: final state differs from source.'));return;}
    }
    const visible=events.filter(e=>filter.value==='all'||e.zone===filter.value).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.issue.localeCompare(b.issue)||b.revision-a.revision);
    if(!visible.length){output.append(el('p','No recorded condition events for this selection.'));return;}
    const list=el('ol');for(const e of visible){const row=el('li');row.append(el('strong',zones.find(z=>z.id===e.zone)?.zone_name+' · '+e.status.replaceAll('_',' ')),el('p',new Date(e.at).toLocaleString()+' · '+e.description+(e.note?' · '+e.note:'')));list.append(row);}output.append(list);
    if(source.length===100)output.append(el('p','Source limit reached; older records may be omitted.'));
   }
   filter.addEventListener('change',showHistory);showHistory();
   history.append(el('p','Repeat photo viewpoints, verified rainfall and drainage observations, photo comparisons and private QR reports are not available in this review. Do not infer a condition change or recommend work solely from this timeline.'));body.append(history);
  }
  if(role==='owner'&&window.YW611Protection){
   const protection=el('section');body.append(protection);
   const g=generation,id=actor,p=selected;
   window.YW611Protection.mount(protection,{getClient,allowed:()=>current(g,id)&&selected===p,companyId:p.company_id,siteId:p.site_id});
  }
  if(role==='owner'){
   const customers=Array.isArray(data.customers)?data.customers.filter(c=>uuid(c.id)&&typeof c.label==='string').slice(0,100):[];
   const showCode=r=>{
    if(!/^[a-f0-9]{64}$/.test(r.access_code||''))throw Error('Private access code missing');
    const code=el('input');code.type='text';code.readOnly=true;code.value=r.access_code;code.autocomplete='off';
    secret.replaceChildren(el('strong','Private access code · shown once'),el('p','Share privately with the intended customer only. Expires in seven days; no email or SMS is sent.'),code,button('Hide access code',()=>{secret.replaceChildren();secret.hidden=true;}));secret.hidden=false;
   };
   const manage=el('details');manage.append(el('summary','Manage private customer access'),el('p','A customer credential is not a staff login. Create an identity, then explicitly grant a property role. Revocation affects the selected property; disabling a credential affects every granted property.'));
   const create=el('form');create.className='yw602-form';const name=input('customer_label');name.minLength=2;name.maxLength=120;
   const confirm=input('confirmed','checkbox');const submit=el('button','Create private access code');submit.type='submit';
   create.append(label('Customer label',name),label('I approve this private customer identity.',confirm),submit);
   create.addEventListener('submit',async e=>{e.preventDefault();if(!confirm.checked)return;if(await mutate('customer_create',{label:name.value,confirmed:true},submit,'customer_created',showCode))await overview(true);});
   manage.append(create);
   const grant=el('form');grant.className='yw602-form';
   const who=select('customer',customers.map(c=>[c.id,c.label+' · '+(c.access_role&&!c.property_revoked_at?c.access_role:'no active property role')]));
   const permission=select('access_role',[['property_owner','Property owner'],['manager','Property manager'],['payer','Authorized payer'],['resident','Resident'],['site_contact','Site contact (read-only)']]);
   const consent=input('confirmed','checkbox');const grantSave=el('button','Grant selected property role');grantSave.type='submit';
   grant.append(label('Customer identity',who),label('Property permission',permission),label('I approve this customer’s selected property access for 30 days.',consent),grantSave);
   grant.addEventListener('submit',async e=>{e.preventDefault();if(!consent.checked||!uuid(who.value))return;if(await mutate('grant',{user_id:who.value,access_role:permission.value,confirmed:true,expires_at:new Date(Date.now()+30*86400000).toISOString()},grantSave,'granted'))await overview();});
   for(const [action,title,expected] of [['revoke','Revoke this property role','revoked'],['customer_rotate','Rotate private access code','customer_rotated'],['customer_disable','Disable customer credential','customer_disabled']]){
    const b=button(title,async()=>{if(!uuid(who.value)||!consent.checked){message.textContent='Select the customer and confirm the access change.';return;}
     if(await mutate(action,{user_id:who.value,confirmed:true},b,expected,action==='customer_rotate'?showCode:undefined))await overview(action==='customer_rotate');});
    grant.append(b);
   }
   const cap=input('per_quote','number'),budget=input('budget','number');for(const n of [cap,budget]){n.min='0';n.max='1000000';n.step='0.01';n.required=false;}
   const approve=button('Set scoped financial approval limits',async()=>{
    const c=customers.find(x=>x.id===who.value),end=Date.parse(c?.property_expires_at);
    if(!c||!consent.checked||cap.value===''||budget.value===''||!Number.isFinite(end)||end<=Date.now()||!window.confirm('Authorize this customer to accept exact quotes within these CAD limits for this property only?'))return;
    const per=Math.round(Number(cap.value)*100),total=Math.round(Number(budget.value)*100);
    if(!Number.isSafeInteger(per)||!Number.isSafeInteger(total)||per<0||total<per)return;
    if(await mutate('approval_limit',{user_id:c.id,per_quote_cents:per,total_cents:total,expires_at:new Date(Math.min(end,Date.now()+30*86400000)).toISOString(),confirmed:true},approve,'approval_limit_saved'))await overview();
   });
   who.addEventListener('change',()=>{const l=customers.find(c=>c.id===who.value)?.approval_limit;cap.value=l?String(l.per_quote_cents/100):'';budget.value=l?String(l.total_cents/100):'';});
   grant.append(label('Per-quote limit (CAD)',cap),label('Cumulative property approval limit (CAD)',budget),approve);
   manage.append(grant);body.append(manage);
   const layout=el('form');layout.className='yw602-form';
   const fields=['x','y','w','h'].map(name=>{const n=input(name,'number');n.min=name==='x'||name==='y'?'0':'1';n.max='10000';n.step='1';layout.append(label({x:'Left (0–10000)',y:'Top (0–10000)',w:'Width',h:'Height'}[name],n));return n;});
   const save=el('button','Save selected zone placement');save.type='submit';layout.append(save);
   zoneSelect.addEventListener('change',()=>{const z=zones.find(x=>x.id===zoneSelect.value);fields.forEach(n=>n.value=z&&validRect(z)?z[n.name]:'');});
   layout.addEventListener('submit',async e=>{e.preventDefault();const z=zones.find(x=>x.id===zoneSelect.value);if(!z)return;const p=Object.fromEntries(fields.map(n=>[n.name,Number(n.value)]));if(!validRect(p)){message.textContent='Zone must fit inside the schematic.';return;}if(await mutate('layout',{zone_id:z.id,expected_revision:z.revision??0,...p},save,'layout_saved'))await overview();});
   body.append(layout);
  }
  if(role==='owner'&&Array.isArray(data.crew_assignments)){
   const section=el('section');section.append(el('h4','Original property crew assignments'),el('p','Read-only original schedule records. An active crew record is not field release, location tracking or verified attendance.'));
   for(const a of data.crew_assignments.filter(x=>uuid(x.work_order_id)&&uuid(x.dispatch_id)))section.append(el('p',a.work_order_number+' · '+a.schedule_status+' · '+String(a.assignment_state).replaceAll('_',' ')+(a.scheduled_start?' · '+new Date(a.scheduled_start).toLocaleString():'')));
   if(!data.crew_assignments.length)section.append(el('p','No current original crew assignment is recorded.'));body.append(section);
  }
  if(role==='owner'&&Array.isArray(data.dispatch_routes)){
   const section=el('section');section.append(el('h4','Route and dispatch review'),el('p','Review existing appointments, territory, crew availability, equipment and capacity. Straight-line distances are not road distances or travel times. Approval changes only stop numbering; appointments, assignments and field release remain unchanged.'));
   const routes=data.dispatch_routes.filter(r=>uuid(r.id));
   if(routes.length){
    const form=el('form');form.className='yw602-form';
    const route=select('dispatch_route',routes.map(r=>[r.id,r.name+' · '+r.territory_name]));
    const date=input('dispatch_date','date'),tz=input('dispatch_timezone');
    const local=new Date();date.value=local.getFullYear()+'-'+String(local.getMonth()+1).padStart(2,'0')+'-'+String(local.getDate()).padStart(2,'0');
    tz.value=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';tz.maxLength=80;
    const preview=el('button','Preview existing appointments');preview.type='submit';
    const result=el('div');let seq=0,resumeId=null;
    const invalidate=()=>{seq++;result.replaceChildren();};for(const c of [route,date,tz])c.addEventListener('change',()=>{resumeId=null;invalidate();});
    form.append(label('Existing route',route),label('Service date',date),label('Service timezone',tz),preview);
    form.addEventListener('submit',async e=>{e.preventDefault();if(!uuid(route.value)||!date.value||!tz.value.trim())return;invalidate();const run=seq;
     const params={route_id:route.value,service_date:date.value,timezone:tz.value.trim(),...(resumeId?{resume_review_id:resumeId}:{})};let receipt=null;
     if(!await mutate('dispatch_route_preview',params,preview,'dispatch_preview',r=>receipt=r)||seq!==run||!receipt)return;
     const snap=receipt.snapshot,hash=receipt.snapshot_sha256;if(!snap||!Array.isArray(snap.stops)||snap.route_id!==params.route_id||snap.service_date!==params.service_date||!/^[a-f0-9]{64}$/.test(hash||''))return;
     result.append(el('h5',snap.route_name+' · '+snap.service_date),el('p','Scheduled minutes including existing allowances: '+snap.scheduled_minutes_with_existing_allowance+' / '+(snap.capacity_minutes??'capacity not recorded')),el('p','Straight-line distance between saved sites: '+(snap.straight_line_km===null?'Unavailable':snap.straight_line_km+' km')+' · Road ETA unavailable'),el('p',snap.order_eligible?'Original order eligible for explicit review.':'HOLD · resolve original scheduling or resource checks.'));
     for(const stop of snap.stops){const row=el('article');row.className='yw602-change';row.append(el('strong',stop.proposed_order+'. '+stop.work_order_number+' · '+stop.site_name),el('p',new Date(stop.start).toLocaleString(undefined,{timeZone:params.timezone})+' – '+new Date(stop.end).toLocaleString(undefined,{timeZone:params.timezone})),el('p',['territory_ok','crew_ok','equipment_ok','conflict_free','appointment_clear'].map(k=>k.replaceAll('_',' ')+': '+(stop[k]===true?'verified':'HOLD')).join(' · ')));result.append(row);}
     const review=uuid(receipt.resumed_review_id)?receipt.resumed_review_id:crypto.randomUUID();let saved=uuid(receipt.resumed_review_id),operation=null,lastDecision=null;
     const confirm=input('dispatch_save_confirm','checkbox',false);
     const save=button('Save exact route review',async()=>{if(!confirm.checked||saved||seq!==run)return;if(await mutate('dispatch_route_save',{...params,review_id:review,snapshot_sha256:hash,confirmed:true},save,'dispatch_review_saved')&&seq===run){saved=true;save.disabled=true;controls.hidden=false;}});result.append(label('I confirm this exact original appointment plan.',confirm),save);
     const controls=el('div');controls.hidden=!saved;controls.className='yw602-form';if(saved){save.disabled=true;confirm.checked=true;}
     const decision=select('dispatch_decision',snap.order_eligible?[['approve_order','Apply reviewed stop numbering'],['reject','Reject plan']]:[['reject','Reject plan']]);
     const reason=input('dispatch_reason');reason.minLength=8;reason.maxLength=500;
     const agree=input('dispatch_decision_confirm','checkbox',false);
     const submit=button('Record route decision',async()=>{if(!saved||!agree.checked||!decision.value||reason.value.trim().length<8||seq!==run)return;const key=decision.value+'|'+reason.value.trim();if(key!==lastDecision){operation=crypto.randomUUID();lastDecision=key;}
      if(await mutate('dispatch_route_decide',{review_id:review,snapshot_sha256:hash,operation_id:operation,decision:decision.value,note:reason.value.trim(),confirmed:true},submit,'dispatch_review_decided'))await overview();
     });controls.append(label('Review decision',decision),label('Decision rationale',reason),label('I confirm the original appointments and resource assignments must not change.',agree),submit);result.append(controls);
    });section.append(form,result);
    for(const r of (data.dispatch_reviews||[]).filter(r=>uuid(r.id)&&!r.decision&&routes.some(x=>x.id===r.route_id))){
     const resume=button('Resume saved route review · '+r.service_date+' · '+r.id.slice(0,8),()=>{route.value=r.route_id;date.value=r.service_date;tz.value=r.timezone_name;resumeId=r.id;form.requestSubmit();});section.append(resume);
    }
   }else section.append(el('p','No owner-linked original route with an authorized property and territory is available.'));
   for(const r of (data.dispatch_reviews||[]).filter(r=>uuid(r.id)))section.append(el('p','Saved review · '+r.service_date+' · '+(r.decision||'Awaiting decision')+(r.canonical_order_applied?' · original stop order updated':'')+' · '+r.id.slice(0,8)));
   body.append(section);
  }
  if(['owner','payer'].includes(role)&&Array.isArray(data.original_scope_refs)){
   const section=el('section');section.append(el('h4','Original estimate and applied extras'),el('p','Existing job-linked estimate references and separately authorized, applied extras only. Accepted quote totals are not posted invoice totals.'));
   for(const r of data.original_scope_refs.filter(x=>uuid(x.work_order_id)&&uuid(x.estimate_id)&&Array.isArray(x.applied_extras))){
    const c=el('article');c.className='yw602-change';c.append(el('h5',r.work_order_number+' · '+(r.estimate_number||'Original estimate reference')));
    for(const x of r.applied_extras)c.append(el('p',x.change_order_number+' · '+x.accepted_scope+' · accepted gross CAD $'+(Number(x.accepted_gross_cents)/100).toFixed(2)));
    if(!r.applied_extras.length)c.append(el('p','No independently authorized and applied extra is recorded.'));section.append(c);
   }
   if(!data.original_scope_refs.length)section.append(el('p','No current original estimate-to-job link is available.'));
   body.append(section);
  }
  if(['owner','payer'].includes(role)&&Array.isArray(data.invoice_refs)){
   const section=el('section');section.append(el('h4','Original issued invoice references'),el('p','Read-only references from reconciled Finance records. No payment, posting or invoice generation is performed here.'));
   for(const i of data.invoice_refs.filter(x=>uuid(x.invoice_id)&&uuid(x.work_order_id)))section.append(el('p',i.invoice_number+' · '+i.work_order_number+' · '+i.invoice_status));
   if(!data.invoice_refs.length)section.append(el('p','No independently reconciled issued invoice reference is available for this property.'));
   body.append(section);
  }
  if(data.closeout_reviews&&Array.isArray(data.closeout_reviews.offers)&&Array.isArray(data.closeout_reviews.candidates)){
   const closeouts=el('section');closeouts.append(el('h4','Customer completion review'),el('p','Review the exact approved work-order summary. Sign-off does not collect money, post an invoice, send a message or automatically release another job. Private photos are not available here.'));
   for(const o of data.closeout_reviews.offers.filter(x=>uuid(x.id)&&uuid(x.work_order_id)&&x.snapshot&&/^[a-f0-9]{64}$/.test(x.snapshot_sha256||''))){
    const c=el('article');c.className='yw602-change';c.append(el('h5',o.snapshot.work_order_number+' · '+(zones.find(z=>z.id===o.zone_id)?.zone_name||'Authorized zone')),el('p',o.snapshot.customer_summary),el('p','Review status: '+String(o.state).replaceAll('_',' ')),el('p','Review expires '+new Date(o.expires_at).toLocaleString()));
    if(o.decision)c.append(el('p','Recorded response: '+o.decision+(o.customer_note?' · '+o.customer_note:'')));
    if(o.repeat_draft_id)c.append(el('p','Repeat visit draft saved — continue in the service request wizard below. No appointment or price has been agreed.'));
    if(['manager','property_owner'].includes(role)&&o.decision==='accept'&&o.signoff_id&&!o.repeat_draft_id){
     const confirm=input('closeout_repeat_confirm','checkbox',false),draftId=crypto.randomUUID();
     const b=button('Start repeat visit draft',async()=>{if(!confirm.checked)return;if(await mutate('closeout_repeat_draft',{offer_id:o.id,draft_id:draftId,snapshot_sha256:o.snapshot_sha256,confirmed:true},b,'repeat_draft_saved'))await overview();});
     c.append(label('Create a new draft only, with no booking or charge.',confirm),b);
    }
    if(o.feedback_at)c.append(el('p','Private service feedback: '+o.feedback_rating+'/5'+(o.feedback_note?' · '+o.feedback_note:'')));
    if(['manager','property_owner'].includes(role)&&o.decision&&o.signoff_id&&!o.feedback_at){
     const form=el('form');form.className='yw602-form';
     const rating=select('closeout_feedback_rating',[1,2,3,4,5].map(n=>[String(n),n+' / 5']));
     const note=el('textarea');note.name='closeout_feedback_note';note.maxLength=1000;
     const confirm=input('closeout_feedback_confirm','checkbox',false),submit=el('button','Save private service feedback');submit.type='submit';
     let operation=null,previous=null;
     form.append(label('Service satisfaction',rating),label('Private comments (optional)',note),label('I confirm this feedback is for the service company, not a public review.',confirm),submit);
     form.addEventListener('submit',async e=>{e.preventDefault();if(!confirm.checked||!rating.value)return;const payload={offer_id:o.id,snapshot_sha256:o.snapshot_sha256,rating:Number(rating.value),note:note.value.trim(),confirmed:true};const key=JSON.stringify(payload);if(key!==previous){operation=crypto.randomUUID();previous=key;}if(await mutate('closeout_feedback',{...payload,operation_id:operation},submit,'closeout_feedback_recorded'))await overview();});c.append(form);
    }
    if(role==='owner'&&!o.decision&&!o.revoked_at){
     const b=button('Withdraw unanswered closeout offer',async()=>{if(await mutate('closeout_revoke',{offer_id:o.id,confirmed:true},b,'closeout_revoked'))await overview();});c.append(b);
    }
    if(['manager','property_owner'].includes(role)&&o.state==='awaiting_customer'){
     const form=el('form');form.className='yw602-form';
     const name=input('closeout_signer');name.minLength=2;name.maxLength=120;
     const decision=select('closeout_decision',[['accept','Accept completed work'],['dispute','Dispute completion / request rework']]);
     const note=el('textarea');note.name='closeout_note';note.maxLength=1000;
     const confirm=input('closeout_confirm','checkbox',false);
     const submit=el('button','Record my completion decision');submit.type='submit';
     let op=null,last=null;
     form.append(label('Your signing name',name),label('Completion decision',decision),label('Comments (required for dispute)',note),label('I am the assigned customer and confirm this exact completion review.',confirm),submit);
     form.addEventListener('submit',async e=>{e.preventDefault();if(!confirm.checked)return;if(decision.value==='dispute'&&note.value.trim().length<8){message.textContent='Please describe the disputed work.';return;}
      const payload={offer_id:o.id,snapshot_sha256:o.snapshot_sha256,decision:decision.value,signer_name:name.value.trim(),note:note.value.trim(),confirmed:true};
      const key=JSON.stringify(payload);if(key!==last){op=crypto.randomUUID();last=key;}
      if(await mutate('closeout_respond',{...payload,operation_id:op},submit,'closeout_responded'))await overview();
     });c.append(form);
    }
    closeouts.append(c);
   }
   if(!data.closeout_reviews.offers.length)closeouts.append(el('p','No authorized completion reviews are available.'));
   if(role==='owner'){
    const candidates=data.closeout_reviews.candidates.filter(x=>uuid(x.work_order_id)&&uuid(x.zone_id)&&uuid(x.closeout_package_id)&&uuid(x.quote_package_id));
    const recipients=(data.customers||[]).filter(x=>uuid(x.id)&&['manager','property_owner'].includes(x.access_role)&&!x.revoked_at&&!x.property_revoked_at&&Date.parse(x.expires_at)>Date.now()+60000&&Date.parse(x.property_expires_at)>Date.now()+60000);
    if(candidates.length&&recipients.length){
     const form=el('form');form.className='yw602-form';form.append(el('h5','Assign an approved completion review'));
     const choose=select('closeout_candidate',candidates.map((x,i)=>[String(i),x.work_order_number+' · '+x.zone_name+' · accepted quote '+x.quote_package_id.slice(0,8)]));
     const person=select('closeout_customer',recipients.map(x=>[x.id,x.label+' · '+x.access_role]));
     const days=input('closeout_days','number');days.min='1';days.max='7';days.step='1';days.value='1';
     const confirm=input('closeout_offer_confirm','checkbox',false),submit=el('button','Offer completion review');submit.type='submit';
     let last=null,offer=null,expiry=null;
     form.append(label('Approved original closeout',choose),label('Assigned customer',person),label('Maximum review days',days),label('I authorize only this customer to review this exact completed work.',confirm),submit);
     form.addEventListener('submit',async e=>{e.preventDefault();if(!confirm.checked||choose.value==='')return;const x=candidates[Number(choose.value)],u=recipients.find(y=>y.id===person.value);if(!x||!u)return;
      const key=JSON.stringify([x.closeout_package_id,x.zone_id,x.quote_package_id,u.id,days.value]);
      if(last!==key){last=key;offer=crypto.randomUUID();expiry=new Date(Math.min(Date.now()+Number(days.value)*86400000,Date.parse(u.expires_at),Date.parse(u.property_expires_at))-1000).toISOString();}
      if(await mutate('closeout_offer',{offer_id:offer,work_order_id:x.work_order_id,zone_id:x.zone_id,closeout_package_id:x.closeout_package_id,quote_package_id:x.quote_package_id,customer_id:u.id,expires_at:expiry,confirmed:true},submit,'closeout_offered'))await overview();
     });closeouts.append(form);
    }else closeouts.append(el('p','An approved original closeout, completed work, accepted estimate, current quality control and explicitly authorized customer are required.'));
   }
   body.append(closeouts);
  }
  if(Array.isArray(data.service_issues)){
   const issues=data.service_issues.filter(i=>uuid(i.id)&&uuid(i.zone_id)&&Number.isInteger(i.revision)&&Array.isArray(i.timeline));
   const area=el('section');area.append(el('h4','Property monitoring & service issues'),el('p','Reported issues and office acknowledgements are not automatic dispatch, charges or verified live GPS. Attachments are not enabled.'));
   const filter=select('issue_filter',[['all','All authorized reports'],...zones.map(z=>[z.id,z.zone_name])]);filter.value='all';
   const list=el('div');list.setAttribute('aria-live','polite');
   const stateLabel=v=>String(v).replaceAll('_',' ');
   const redraw=()=>{
    list.replaceChildren();
    const visible=issues.filter(i=>filter.value==='all'||i.zone_id===filter.value);
    for(const i of visible){
     const card=el('article');card.className='yw602-change';card.append(el('h5',zones.find(z=>z.id===i.zone_id)?.zone_name||'Authorized zone'),el('strong',stateLabel(i.status)+' · '+i.priority),el('p',i.kind.replaceAll('_',' ')+': '+i.description),el('p','Last reported update: '+new Date(i.updated_at).toLocaleString()));
     const timeline=el('details');timeline.append(el('summary','Status history'));for(const e of i.timeline)timeline.append(el('p',(e.event_kind==='work_link'?'Existing work order linked':stateLabel(e.status))+' · '+new Date(e.recorded_at).toLocaleString()+(e.note?' · '+e.note:'')));card.append(timeline);
     const next={reported:'acknowledged',acknowledged:'scheduled',scheduled:'in_progress',in_progress:'completed',completed:'closed'}[i.status];
     const canMove=role==='owner'&&next&&(!['scheduled','in_progress','completed'].includes(next)||uuid(i.work_order_id));
     const canWithdraw=role!=='site_contact'&&i.own_report===true&&['reported','acknowledged'].includes(i.status);
     const canLink=role==='owner'&&!uuid(i.work_order_id)&&['reported','acknowledged'].includes(i.status)&&jobs.some(w=>!['cancelled','void','completed'].includes(String(w.status).toLowerCase()));
     if(canMove||canWithdraw||canLink){
      const reason=input('issue_reason');reason.minLength=8;reason.maxLength=500;
      card.append(label('Customer-safe status note',reason));
      let operation=null,prior=null;
      const run=async(action,status,control,workId)=>{
       if(reason.value.trim().length<8){message.textContent='Enter a customer-safe status reason.';return;}
       const currentPayload={issue_id:i.id,expected_revision:i.revision,status,note:reason.value.trim(),confirmed:true,...(workId?{work_order_id:workId}:{})};
       const encoded=JSON.stringify(currentPayload);if(encoded!==prior){operation=crypto.randomUUID();prior=encoded;}
       if(await mutate(action,{...currentPayload,operation_id:operation},control,'issue_updated'))await overview();
      };
      if(canLink){
       const job=select('issue_link_job',jobs.filter(w=>!['cancelled','void','completed'].includes(String(w.status).toLowerCase())).map(w=>[w.id,w.work_order_number+' · '+w.status]));
       const link=button('Link existing work order',()=>{if(uuid(job.value))run('issue_link',i.status,link,job.value);});card.append(label('Existing work order for office linkage',job),link);
      }
      if(canMove){const b=button('Record '+stateLabel(next),()=>run('issue_triage',next,b));card.append(b);}
      if(canWithdraw){const b=button('Withdraw my report',()=>run('issue_withdraw','withdrawn',b));card.append(b);}
     }
     list.append(card);
    }
    if(!visible.length)list.append(el('p','No authorized reports for this selection.'));
   };
   filter.addEventListener('change',redraw);
   zoneSelect.addEventListener('change',()=>{filter.value=zoneSelect.value||'all';redraw();});
   area.append(label('Filter issue reports',filter),list);redraw();
   if(role!=='site_contact'){
    const form=el('form');form.className='yw602-form';
    const zone=select('issue_zone',zones.map(z=>[z.id,z.zone_name]));
    const job=select('issue_job',jobs.map(j=>[j.id,j.work_order_number+' · '+j.status]));job.required=false;job.options[0].textContent='No existing work order';
    const kind=select('issue_kind',['maintenance','damage','service_request','safety_concern','other'].map(x=>[x,stateLabel(x)]));
    const priority=select('issue_priority',['routine','priority','urgent'].map(x=>[x,x]));priority.value='routine';
    const desc=el('textarea');desc.name='issue_description';desc.required=true;desc.minLength=8;desc.maxLength=1000;
    const confirm=input('issue_confirm','checkbox',false),save=el('button','Report property issue');save.type='submit';
    let issueId=null,operation=null,previous=null;
    form.append(label('Affected zone',zone),label('Existing work order (optional)',job),label('Issue type',kind),label('Priority',priority),label('Describe issue',desc),label('I confirm this report for office review.',confirm),save);
    form.addEventListener('submit',async e=>{
     e.preventDefault();if(!confirm.checked||!uuid(zone.value))return;
     const payload={zone_id:zone.value,work_order_id:job.value||null,kind:kind.value,priority:priority.value,description:desc.value.trim(),expected_revision:0,confirmed:true};
     const key=JSON.stringify(payload);if(key!==previous){issueId=crypto.randomUUID();operation=crypto.randomUUID();previous=key;}
     if(await mutate('issue_report',{...payload,issue_id:issueId,operation_id:operation},save,'issue_reported'))await overview();
    });area.append(form);
   }
   body.append(area);
  }
  if(role!=='site_contact'&&Array.isArray(data.service_modules)&&Array.isArray(data.service_drafts)){
   const wizard=el('details');wizard.open=true;wizard.append(el('summary','Smart service wizard & custom requests'),el('p','Choose a guided service or describe a custom request. Save a private draft before submitting for contractor review. No price, booking or payment is confirmed.'));
   const draftForm=el('form');draftForm.className='yw602-form';
   const drafts=data.service_drafts.filter(d=>uuid(d.id)&&Number.isInteger(d.revision));
   const mode=select('wizard_mode',[['guided','Guided service'],['custom','Custom request']]);mode.value='guided';
   const module=select('wizard_module',data.service_modules.filter(k=>typeof k==='string').map(k=>[k,k.replaceAll('_',' ')]));
   const zone=select('wizard_zone',zones.map(z=>[z.id,z.zone_name]));
   const work=select('wizard_job',jobs.map(j=>[j.id,j.work_order_number+' · '+j.status]));work.required=false;work.options[0].textContent='No existing job · office review';
   const quantity=input('wizard_quantity','number');quantity.min='0.001';quantity.max='1000000';quantity.step='0.001';quantity.value='1';
   const unit=select('wizard_unit',[['visit','Visit'],['sq_ft','Square feet'],['sq_m','Square metres'],['linear_ft','Linear feet'],['linear_m','Linear metres'],['cubic_yard','Cubic yards'],['cubic_m','Cubic metres'],['hours','Hours'],['each','Each']]);unit.value='visit';
   const season=select('wizard_season',[['unspecified','No preference'],['spring','Spring'],['summer','Summer'],['autumn','Autumn'],['winter','Winter']]);season.value='unspecified';
   const scope=el('textarea');scope.name='wizard_scope';scope.required=true;scope.minLength=8;scope.maxLength=1000;
   const guidance=el('p','Season preferences are requests only. Availability, weather and suitability must be confirmed by the contractor. Photo attachment is not enabled in this workflow.');
   const saved=el('p','New draft');saved.setAttribute('aria-live','polite');
   let draftId=null,revision=0;
   const save=el('button','Save service draft');save.type='submit';
   const confirm=input('wizard_confirm','checkbox',false);
   const sendDraft=button('Submit saved draft for review',async()=>{
    if(!draftId||revision<1||!confirm.checked){message.textContent='Save the current draft and confirm submission first.';return;}
    if(await mutate('draft_submit',{draft_id:draftId,expected_revision:revision,confirmed:true},sendDraft,'draft_submitted'))await overview();
   });sendDraft.disabled=true;
   const change=()=>{module.required=mode.value==='guided';sendDraft.disabled=true;confirm.checked=false;saved.textContent='Unsaved changes — save before submitting.';};
   draftForm.addEventListener('input',e=>{if(e.target!==confirm)change();});
   draftForm.addEventListener('change',e=>{if(e.target!==confirm)change();});
   zoneSelect.addEventListener('change',()=>{zone.value=zoneSelect.value;change();});
   const resume=select('wizard_resume',drafts.filter(d=>!d.submitted_at).map(d=>[d.id,'Revision '+d.revision+' · '+d.description.slice(0,70)]));resume.required=false;resume.options[0].textContent='Start a new draft';
   resume.addEventListener('change',()=>{
    const d=drafts.find(x=>x.id===resume.value&&!x.submitted_at);draftId=d?.id||null;revision=d?.revision||0;
    mode.value=d?.mode||'guided';module.value=d?.module_key||'';zone.value=d?.zone_id||'';work.value=d?.work_order_id||'';quantity.value=d?.quantity||1;unit.value=d?.unit||'visit';season.value=d?.season||'unspecified';scope.value=d?.description||'';module.required=mode.value==='guided';confirm.checked=false;sendDraft.disabled=!d;saved.textContent=d?'Saved revision '+revision:'New draft';
   });
   draftForm.append(label('Resume service draft',resume),label('Request method',mode),label('Enabled service',module),label('Service zone',zone),label('Link existing work order (optional)',work),label('Measured quantity',quantity),label('Measurement unit',unit),label('Preferred season',season),guidance,label('Service scope',scope),save,saved,label('I confirm the saved scope for office review.',confirm),sendDraft);
   const snapshot=()=>({zone_id:zone.value,work_order_id:work.value||null,mode:mode.value,module_key:module.value||null,quantity:Number(quantity.value),unit:unit.value,season:season.value,description:scope.value});
   draftForm.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!uuid(zone.value)||!mode.value||(mode.value==='guided'&&!module.value))return;
    draftId=draftId||crypto.randomUUID();const fields=snapshot(),saving=draftId;
    sendDraft.disabled=true;resume.disabled=true;
    const ok=await mutate('draft_save',{draft_id:saving,expected_revision:revision,...fields},save,'draft_saved',r=>{revision=r.revision;});
    resume.disabled=false;
    if(ok&&draftId===saving&&JSON.stringify(fields)===JSON.stringify(snapshot())){saved.textContent='Saved revision '+revision;sendDraft.disabled=false;confirm.checked=false;}else{sendDraft.disabled=true;confirm.checked=false;}
   });
   wizard.append(draftForm,el('h4','Submitted service requests'));
   for(const d of drafts.filter(x=>x.submitted_at)){
    const card=el('article');card.className='yw602-change';card.append(el('p',d.description),el('p',d.request_id?'Linked to original service request':'Submitted · office work-order linkage pending'));
    if(role==='owner'&&!d.request_id){
     const target=select('wizard_link_job',jobs.map(j=>[j.id,j.work_order_number+' · '+j.status]));
     const link=button('Link submitted request for estimator review',async()=>{
      if(!uuid(target.value)||!window.confirm('Link this request to the selected existing work order? This creates no new job or charge.'))return;
      if(await mutate('draft_link',{draft_id:d.id,expected_revision:d.revision,work_order_id:target.value,confirmed:true},link,'draft_linked'))await overview();
     });card.append(label('Existing work order for estimator',target),link);
    }wizard.append(card);
   }
   body.append(wizard);
  }
  const form=el('form');form.className='yw602-form';
  const job=select('job',jobs.map(j=>[j.id,j.work_order_number+' · '+j.status])),desc=el('textarea');desc.required=true;desc.minLength=8;desc.maxLength=1500;desc.placeholder='Describe the service or change needed.';
  const send=el('button','Submit zone service request');send.type='submit';
  form.append(label('Existing work order',job),label('Requested work',desc),send);
  form.addEventListener('submit',async e=>{e.preventDefault();if(!uuid(zoneSelect.value)||!uuid(job.value)){message.textContent='Select both a zone and a work order.';return;}nonce=nonce||crypto.randomUUID();
   if(await mutate('request',{zone_id:zoneSelect.value,work_order_id:job.value,description:desc.value,nonce},send,'request_saved')){nonce=null;await overview();}
  });if(role!=='site_contact')body.append(form);body.append(el('h4','Service request history'));
  for(const c of changes){
   const card=el('article');card.className='yw602-change';card.append(el('h5',zones.find(z=>z.id===c.zone_id)?.zone_name||'Property zone'),el('p',c.description),el('strong',states[c.state]||'Unknown state'));
   if(c.version){card.append(el('p','Quote version '+c.version+' · '+c.scope),el('p',String(c.quantity)+' '+String(c.unit)));if(canApprove||role==='owner')card.append(el('p','Total including applicable taxes: '+money(c.total_cents)));}
   if(c.itemized_pricing&&(role==='owner'||canApprove)){
    const p=c.itemized_pricing;
    const details=el('details');details.open=true;details.append(el('summary','Itemized quotation and terms'));
    for(const l of p.lines||[])details.append(el('p',l.category+' · '+l.description+' · '+l.quantity_milli/1000+' '+l.unit+' × '+money(l.rate_cents)+' · '+(l.selected?money(l.gross_cents):'Optional, not included')+' · tax '+l.tax_bps/100+'%'));
    details.append(el('p','Subtotal '+money(p.subtotal_cents)+' · tax '+money(p.tax_cents)+' · total '+money(p.total_cents)),el('p','Requested deposit '+money(p.deposit_cents)+' (not collected)'),el('p',p.terms));card.append(details);
   }
   if(canApprove&&c.state==='awaiting_payer_approval'&&Number.isSafeInteger(c.version)&&Number.isSafeInteger(c.total_cents)){
    const consent=input('accept','checkbox');const confirm=label('I have reviewed this exact version and total.',consent);card.append(confirm);
    for(const [decision,title] of [['accept','Accept this quote'],['decline','Decline this quote']]){
     const act=button(title,async()=>{if(!consent.checked){message.textContent='Confirm you reviewed the exact quote first.';return;}
      if(await mutate('decide',{request_id:c.id,version:c.version,decision,confirmed:true},act,'decision_saved'))await overview();
     });card.append(act);
    }
   }
   if(role==='owner'&&c.state==='customer_accepted'){
    if(uuid(c.canonical_change_order_id))card.append(el('p','Original change-order draft created · office pricing and tax reconciliation required.'));
    else{
     const handoff=button('Send accepted version to original change-order review',async()=>{
      if(!window.confirm('Create an original change-order draft for office review? No invoice, crew release or charge will be created.'))return;
      if(await mutate('handoff',{request_id:c.id,version:c.version,confirmed:true},handoff,'handoff_saved'))await overview();
     });
     card.append(handoff);
    }
   }
   if(role==='owner'&&c.state!=='customer_accepted'&&data.itemized_quote_enabled===true){
    const q=el('form');q.className='yw602-form';q.append(el('h5','Itemized estimate · CAD'),el('p','Enter customer-facing rates and applicable tax per line. Optional lines are included only when selected. No payment is collected.'));
    const scope=input('scope'),terms=el('textarea'),deposit=input('deposit','number'),rows=el('div');scope.minLength=8;scope.maxLength=1500;scope.value=c.scope||c.description;terms.required=true;terms.minLength=8;terms.maxLength=1000;deposit.min='0';deposit.max='100';deposit.step='0.01';deposit.value='0';
    const addLine=(initial={})=>{
     if(rows.children.length>=25)return;
     const line=el('fieldset');line.className='yw602-form';line.append(el('legend','Quote line'));
     const cat=select('category',['labour','material','equipment','disposal','subcontractor','extra'].map(x=>[x,x]));cat.value=initial.category||'labour';
     const desc=input('line_description'),qty=input('line_quantity','number'),unit=input('line_unit'),rate=input('line_rate','number'),tax=input('line_tax','number'),optional=input('line_optional','checkbox',false),selected=input('line_selected','checkbox',false);
     desc.maxLength=200;desc.minLength=2;desc.value=initial.description||'';qty.min='0.001';qty.max='999999.999';qty.step='0.001';qty.value=String((initial.quantity_milli||1000)/1000);unit.maxLength=32;unit.value=initial.unit||'hour';rate.min='0';rate.max='1000000';rate.step='0.01';rate.value=initial.rate_cents===undefined?'':String(initial.rate_cents/100);tax.min='0';tax.max='100';tax.step='0.01';tax.value=initial.tax_bps===undefined?'':String(initial.tax_bps/100);optional.checked=initial.optional===true;selected.checked=initial.selected!==false;
     line.append(label('Category',cat),label('Description',desc),label('Quantity',qty),label('Unit',unit),label('Rate (CAD)',rate),label('Applicable tax (%)',tax),label('Optional extra',optional),label('Included in this quote',selected),button('Remove quote line',()=>{if(rows.children.length>1)line.remove();}));rows.append(line);
    };
    for(const l of c.itemized_pricing?.lines||[{}])addLine(l);
    if(c.itemized_pricing){terms.value=c.itemized_pricing.terms;deposit.value=String(c.itemized_pricing.deposit_bps/100);}
    const confirm=input('quote_confirm','checkbox',false),submit=el('button','Issue itemized quote version');submit.type='submit';
    q.append(label('Proposed scope',scope),rows,button('Add quote line',()=>addLine()),label('Quote terms',terms),label('Requested deposit (%)',deposit),label('I confirm the rates, tax, terms and selected extras.',confirm),submit);
    const scaled=(v,n)=>{if(v===''||!Number.isFinite(Number(v)))throw Error('Enter all required numeric values');return Math.round(Number(v)*n);};
    q.addEventListener('submit',async e=>{e.preventDefault();if(!confirm.checked)return;let lines;try{lines=[...rows.children].map(l=>{const get=n=>l.querySelector('[name="'+n+'"]');return {category:get('category').value,description:get('line_description').value,quantity_milli:scaled(get('line_quantity').value,1000),unit:get('line_unit').value,rate_cents:scaled(get('line_rate').value,100),tax_bps:scaled(get('line_tax').value,100),optional:get('line_optional').checked,selected:get('line_selected').checked};});if(lines.some(l=>!l.optional&&!l.selected))throw Error('Required lines must be included');}catch(err){message.textContent=err.message;return;}
     if(await mutate('quote_itemized',{request_id:c.id,expected_version:c.version??0,scope:scope.value,terms:terms.value,deposit_bps:scaled(deposit.value,100),lines,expires_at:new Date(Date.now()+7*86400000).toISOString(),confirmed:true},submit,'quote_issued'))await overview();
    });card.append(q);
   }
   if(role==='owner'&&c.state!=='customer_accepted'&&data.itemized_quote_enabled!==true){
    const q=el('form');q.className='yw602-form';const scope=input('scope'),quantity=input('quantity','number'),unit=input('unit'),total=input('total','number');scope.minLength=8;scope.maxLength=1500;quantity.min='0.001';quantity.step='0.001';unit.maxLength=32;total.min='0';total.step='0.01';total.max='1000000';
    const submit=el('button','Issue new quote version');submit.type='submit';
    q.append(label('Proposed scope',scope),label('Quantity',quantity),label('Unit',unit),label('Total CAD including applicable taxes',total),submit);
    q.addEventListener('submit',async e=>{e.preventDefault();const cents=Math.round(Number(total.value)*100);if(!Number.isSafeInteger(cents))return;if(await mutate('quote',{request_id:c.id,expected_version:c.version??0,scope:scope.value,quantity:Number(quantity.value),unit:unit.value,total_cents:cents,expires_at:new Date(Date.now()+7*86400000).toISOString()},submit,'quote_issued'))await overview();});
    card.append(q);
   }
   body.append(card);
  }
  if(!changes.length)body.append(el('p','No service extras requested for this property.'));
 }
 picker.addEventListener('change',overview);
 return {reset,load};
}
window.YW602PropertyPortal=Object.freeze({mount});
})();
