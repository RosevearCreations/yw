/* Private simulation only. No real invoices, messages or provider calls. */
(()=>{'use strict';
const el=(t,v)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=String(v);return n;};
const COMPANY='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
const hashes={'RL-OPS-2026-V1':'66a98623344780e9e0934ca57e7ff00cfca8ec5fa3fd738878b51c7a82dc67e7','RL-COMPLEMENT-2026-V1':'9d9fa2d08963e2e84ee69bf8248dffef8ae9a8d3ca87093bce5335ef99a72dbf','RL-BILLING-2026-V2':'e7e452811aa4f504086cbd8a225c104c62ada11c0c31cd062d15333541a2df8e'};
async function digest(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');}
function mount(host,{getClient,allowed,companyId}){
 const file=el('input'),validate=el('button','Validate staged import package'),stage=el('button','Stage all validated rows privately'),refresh=el('button','Refresh staged row counts'),invoice=el('input'),replay=el('button','Replay simulated invoice'),status=el('p'),results=el('div');
 file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','Private staged import package');invoice.setAttribute('aria-label','Simulation invoice fixture ID');invoice.placeholder='RL-DEMO-INV-0004';status.setAttribute('role','status');for(const b of [validate,stage,refresh,replay])b.type='button';
 host.replaceChildren(el('h3','Rosevear Landscaping — private financial simulation and import staging'),el('p','Stage the reviewed source packages privately. Staging is not a business-record import. Simulation replays never issue a live invoice, charge a card, refund money or post to the real ledger. Current owner two-factor session required.'),file,validate,stage,refresh,el('h4','Simulated invoice replay'),invoice,replay,status,results);
 let epoch=0,packageRows=null,busy=false;
 const current=g=>g===epoch&&allowed()&&companyId()===COMPANY&&host.isConnected;
 function controls(){validate.disabled=refresh.disabled=replay.disabled=busy;stage.disabled=busy||!packageRows;}
 function reset(){epoch++;busy=false;packageRows=null;file.value='';invoice.value='';results.replaceChildren();status.textContent='Select the reviewed private JSON package to start.';controls();}
 async function actor(g){const sb=getClient();if(!current(g)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Rosevear Landscaping owner required');const u=await sb.auth.getUser();if(!current(g)||u.error||!u.data?.user?.id)throw Error('Session unavailable');return {sb,id:u.data.user.id};}
 function run(fn){if(busy)return;const g=++epoch;busy=true;controls();results.replaceChildren();Promise.resolve().then(()=>fn(g)).catch(e=>{if(current(g))status.textContent='HOLD · '+String(e.message||'Operation unavailable');}).finally(()=>{if(g===epoch){busy=false;controls();}});}
 file.addEventListener('change',()=>{epoch++;busy=false;packageRows=null;results.replaceChildren();controls();status.textContent='Validate the selected package.';});
 validate.addEventListener('click',()=>run(async g=>{
  packageRows=null;const f=file.files?.[0];if(!f||f.size>20*1024*1024)throw Error('Select the reviewed JSON package (max 20 MiB)');
  if(!current(g))throw Error('Company workspace required');const pack=JSON.parse(await f.text());if(pack.format!=='RL-PRIVATE-STAGING-V2'||!Array.isArray(pack.datasets)||pack.datasets.length!==3)throw Error('Invalid package format');
  const batches=[],seen=new Set();let total=0;
  for(const d of pack.datasets){if(typeof d.source_json!=='string')throw Error('Source missing');const hash=await digest(d.source_json),src=JSON.parse(d.source_json),m=src.manifest,id=m?.dataset_id;
   if(!Object.hasOwn(hashes,id)||seen.has(id)||hash!==hashes[id]||d.sha256!==hash||m.company_id!==COMPANY||m.synthetic!==true||!src.tables||typeof src.tables!=='object')throw Error('Source integrity or company mismatch');seen.add(id);
   const tables={...src.tables};if(id==='RL-OPS-2026-V1'){if(!Array.isArray(src.acceptance_cases)||src.acceptance_cases.length!==89)throw Error('Operational test definitions missing');tables.acceptance_cases=src.acceptance_cases.map(x=>({...x,fixture_id:x.case_id,dataset_id:id,company_id:COMPANY,synthetic:true,posting_allowed:false}));}
   for(const [name,rows] of Object.entries(tables)){if(!Array.isArray(rows)||new Set(rows.map(x=>x.fixture_id)).size!==rows.length||rows.some(x=>x.company_id!==COMPANY||x.dataset_id!==id||x.synthetic!==true||!x.fixture_id))throw Error('Invalid row identity: '+name);total+=rows.length;for(let i=0;i<rows.length;i+=100)batches.push({p_dataset:id,p_table:name,p_rows:rows.slice(i,i+100)});}
  }
  if(total!==16930||!current(g))throw Error('Source row count mismatch or workspace changed');packageRows=batches;status.textContent='Validated all 16,930 private rows, including test definitions. Ready to stage; no canonical records changed.';
 }));
 stage.addEventListener('click',()=>run(async g=>{
  if(!packageRows)throw Error('Validate source first');const {sb,id}=await actor(g);let processed=0,inserted=0;
  for(const batch of packageRows){if(!current(g))return;const u=await sb.auth.getUser();if(!current(g)||u.error||u.data?.user?.id!==id)throw Error('Session changed; restart staging safely');const r=await sb.rpc('ywi_617_stage_demo_rows',batch);if(!current(g))return;const x=r.data;if(r.error||x?.state!=='staged_only'||x.company_id!==COMPANY||x.dataset_id!==batch.p_dataset||x.logical_table!==batch.p_table||x.canonical_imported!==false||x.posting_authorized!==false||!Number.isSafeInteger(x.inserted)||!Number.isSafeInteger(x.unchanged)||x.inserted<0||x.unchanged<0||x.inserted+x.unchanged!==batch.p_rows.length)throw Error(r.error?.message||'Invalid staging receipt');processed+=x.inserted+x.unchanged;inserted+=x.inserted;status.textContent=processed+' / 16930 rows privately staged or confirmed. Restarting is safe.';}
  status.textContent='Private staging complete: '+processed+' rows confirmed; '+inserted+' newly inserted. Canonical operational import and actual journey execution remain outstanding.';
 }));
 refresh.addEventListener('click',()=>run(async g=>{const {sb}=await actor(g);const r=await sb.rpc('ywi_617_demo_stage_status');if(!current(g))return;const x=r.data;if(r.error||x?.state!=='staged_only'||x.company_id!==COMPANY||x.canonical_imported!==false||x.posting_authorized!==false||!Array.isArray(x.counts))throw Error(r.error?.message||'Invalid staged count receipt');for(const c of x.counts)results.append(el('p',c.dataset_id+' · '+c.logical_table+': '+c.row_count));status.textContent='Private staged rows: '+x.counts.reduce((s,c)=>s+Number(c.row_count),0)+'; no canonical import certified.';}));
 replay.addEventListener('click',()=>run(async g=>{const ref=invoice.value.trim();if(!/^RL-DEMO-INV-[0-9]{4}$/.test(ref))throw Error('Choose an original invoice fixture ID');const {sb}=await actor(g),r=await sb.rpc('ywi_617_replay_demo_invoice',{p_invoice:ref});if(!current(g))return;const x=r.data;if(r.error||x?.state!=='simulated_invoice_replayed'||x.company_id!==COMPANY||x.invoice_ref!==ref||x.live_invoice_issued!==false||x.posting_authorized!==false||x.external_actions_authorized!==false)throw Error(r.error?.message||'Invalid simulation receipt');for(const k of ['gross_cents','credit_cents','payment_cents','refund_cents','balance_cents','recorded_settlement_fee_cents'])results.append(el('p',k.replaceAll('_',' ')+': '+(Number(x[k])/100).toFixed(2)+' CAD'));status.textContent=(x.idempotent_replay?'Existing replay confirmed':'Private simulation receipt recorded')+' · No live invoice, payment, refund or settlement issued.';}));
 reset();return {reset};
}
window.YW617Demo={mount};
})();
