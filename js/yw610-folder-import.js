/* YW610: owner-only folder import, modeled on the iCamp folder transfer.
 * All server writes are authenticated and independently verified. */
(()=>{'use strict';
const COMPANY='03bcf48e-a4f5-4427-9aba-b0f91f39b16b', BUCKET='yw610-rosevear-demo';
const EXPECT=Object.freeze({properties:600,services:880,equipment:320,operations:200});
const TOTAL=Object.values(EXPECT).reduce((n,x)=>n+x,0);
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const approved=new Set(['approved','accepted','ready_for_import','ready for import','reviewed_approved','auto_approved','auto-approved','exported']);
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
const str=v=>String(v??'').trim();
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
function csv(text){
 const rows=[];let row=[],cell='',q=false;
 text=text.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')q=false;else cell+=c;}
  else if(c==='"'&&cell==='')q=true;
  else if(c===','){row.push(cell);cell='';}
  else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
  else cell+=c;
 }
 if(q)throw Error('Unclosed CSV field');
 if(row.length||cell){row.push(cell.replace(/\r$/,''));rows.push(row);}
 const head=rows.shift()||[];
 if(new Set(head).size!==head.length||!head.includes('image_id'))throw Error('Invalid export CSV headers');
 return rows.filter(r=>r.some(Boolean)).map(r=>{if(r.length!==head.length)throw Error('Malformed CSV row');return Object.fromEntries(head.map((h,i)=>[h,r[i]]));});
}
function fileMap(list){
 const map=new Map();
 for(const f of list){const p=f.webkitRelativePath.split('/').slice(1).join('/');
  if(!p||map.has(p)||p.split('/').some(s=>!s||s==='..'))throw Error('Select one complete gallery_import_v2 folder');
  map.set(p,f);
 }return map;
}
function pathOf(v){const p=str(v).replaceAll('\\','/');if(!p||p.startsWith('/')||p.includes(':')||p.split('/').some(x=>!x||x==='..')||!p.toLowerCase().endsWith('.webp'))return null;return p;}
function sourceReceipt(row){
 const id=row.image_id;
 const flat=[row.delivery_sha256,row.webp_sha256,row.delivery_webp_sha256,row.sha256].map(v=>str(v).toLowerCase()).filter(Boolean);
 const paths=[row.delivery_webp_path,row.delivery_path,row.webp_path,row.relative_path].filter(v=>str(v));
 const normalized=v=>{const p=pathOf(v);return p&&p.replace(/^(?:work\/)?gallery_import(?:_v2)?\//,'');};
 if(str(row.source)){
  let s;try{s=JSON.parse(row.source);}catch{throw Error('Invalid V2 source receipt: '+id);}
  const path=normalized(s?.path),sha=str(s?.sha256).toLowerCase();
  if(!path||!/^[a-f0-9]{64}$/.test(sha)||flat.some(h=>h!==sha)||paths.some(p=>normalized(p)!==path)||!Number.isSafeInteger(s.byte_size)||s.byte_size<1||s.byte_size>10485760||!Number.isSafeInteger(s.width)||!Number.isSafeInteger(s.height)||s.width<1||s.height<1||s.width!==Number(row.width)||s.height!==Number(row.height))throw Error('Conflicting or incomplete V2 source receipt: '+id);
  return {path,sha,bytes:s.byte_size};
 }
 const path=normalized(paths[0]),sha=flat[0];
 if(!path||!/^[a-f0-9]{64}$/.test(sha||'')||flat.some(h=>h!==sha))throw Error('Reviewed delivery checksum missing or mismatched: '+id);
 return {path,sha,bytes:null};
}
async function verifyDelivery(row,map){
 const receipt=sourceReceipt(row),file=map.get(receipt.path);
 if(!file)throw Error('Missing declared delivery WebP: '+row.image_id);
 if(file.size<1||file.size>10485760||(receipt.bytes!==null&&file.size!==receipt.bytes))throw Error('Reviewed delivery byte size mismatched: '+row.image_id);
 const bytes=await file.arrayBuffer(),a=new Uint8Array(bytes),sha=await hash(bytes);
 if(String.fromCharCode(...a.slice(0,4))!=='RIFF'||String.fromCharCode(...a.slice(8,12))!=='WEBP')throw Error('Invalid WebP bytes: '+row.image_id);
 if(sha!==receipt.sha)throw Error('Reviewed delivery checksum missing or mismatched: '+row.image_id);
 const bitmap=await createImageBitmap(file);const sizeOK=bitmap.width===Number(row.width)&&bitmap.height===Number(row.height);bitmap.close();
 if(!sizeOK)throw Error('Image dimensions differ from approved manifest: '+row.image_id);
 return {file,sha,byteCount:bytes.byteLength};
}
async function measurement(pid,z){
 const n=parseInt((await hash(new TextEncoder().encode(pid+'|'+z))).slice(0,8),16);let l,w;
 if(/parking lot|loading area|commercial lot|fire lane/.test(z)){l=120+n%280;w=65+Math.floor(n/11)%160;}
 else if(/driveway|laneway|sidewalk|walkway|path/.test(z)){l=25+n%100;w=/sidewalk|walkway|path/.test(z)?5+n%5:10+n%15;}
 else if(/lawn|meadow|grounds|turf/.test(z)){l=35+n%105;w=25+Math.floor(n/13)%100;}
 else if(/garden|bed|hedge|island/.test(z)){l=8+n%35;w=4+Math.floor(n/7)%14;}
 else if(/septic|drain field|drainage|swale|pond|pool/.test(z)){l=15+n%60;w=10+Math.floor(n/13)%35;}
 else return {zone:z,source:'unknown',length_ft:null,width_ft:null,area_sq_ft:null,perimeter_ft:null,local_polygon_ft:null};
 return {zone:z,source:'synthetic_planning_fixture_not_measured',length_ft:l,width_ft:w,area_sq_ft:l*w,perimeter_ft:2*(l+w),local_polygon_ft:[[0,0],[l,0],[l,w],[0,w],[0,0]]};
}
async function plan(files,onProgress=()=>{}){
 const map=fileMap(files);
 const mf=map.get('import_manifest.csv');
 if(!mf)throw Error('import_manifest.csv missing. Select the approved gallery_import_v2 folder, not the generation folder.');
 if(mf.size>12*1024*1024)throw Error('Export CSV exceeds import limits');
 const rows=csv(await mf.text());
 if(rows.length!==TOTAL)throw Error('Expected exactly '+TOTAL.toLocaleString('en-CA')+' approved image rows; found '+rows.length);
 const ids=new Set(),hashes=new Set(),props=new Map(),counts={},items=[];
 const keys=['index','image_id','entity_id','category','filename','relative_path','company_identifier','property_identifier','customer_identifier','service_division','service_activity','property_zone','equipment_identifier','employee_identifier','job_stage','camera_perspective','season','caption','alternative_text','synthetic_image','seed','reference_id','quality_review_status','width','height','tier','phase','scale','site_context','scenario_id','measurement_note','workflow_use','service_zone_hint','generation_seed','native_width','native_height','delivery_resampled'];
 for(const row of rows){
  const id=str(row.image_id),pid=str(row.property_identifier),cid=str(row.customer_identifier),category=str(row.category);
  if(!ID.test(id)||ids.has(id)||!Object.hasOwn(EXPECT,category)||row.company_identifier!=='ROSEVEAR-LANDSCAPING-DEMO'||!['true','1','yes'].includes(str(row.synthetic_image).toLowerCase())||!approved.has(str(row.quality_review_status).toLowerCase()))throw Error('Invalid or unapproved image: '+id);
  if(pid&&!/^RL-P\d{3,4}$/.test(pid)||cid&&!/^RL-C\d{3,4}$/.test(cid)||pid&&!cid||category==='properties'&&!pid)throw Error('Invalid property/customer mapping: '+id);
  ids.add(id);counts[category]=(counts[category]||0)+1;
  const {file,sha,byteCount}=await verifyDelivery(row,map);
  if(hashes.has(sha))throw Error('Duplicate WebP bytes: '+id);
  hashes.add(sha);
  if(pid){
   if(!props.has(pid))props.set(pid,{property_id:pid,customer_id:cid,synthetic:true,map_coordinates:null,address:null,geometry_status:'illustrative_unregistered_not_surveyed',zones:new Set()});
   const p=props.get(pid);if(p.customer_id!==cid)throw Error('Conflicting customer reference: '+pid);
   const z=str(row.property_zone).toLowerCase();if(z&&z!=='whole property')p.zones.add(z);
   const match=str(row.prompt).match(/same fixed layout and boundaries;\s*([^.;]{1,350})\./i);
   if(category==='properties'&&match)for(const v of match[1].split(',')){const z=v.trim().toLowerCase();if(/^[a-z0-9 /&-]{1,80}$/.test(z)&&z!=='whole property')p.zones.add(z);}
  }
  const meta=Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,str(row[k])]));
  Object.assign(meta,{image_id:id,sha256:sha,byte_count:byteCount,object_path:COMPANY+'/images/'+id+'/'+sha+'.webp',synthetic:true});
  items.push({meta,file});if(items.length%25===0)onProgress(items.length);
 }
 if(Object.keys(EXPECT).some(k=>counts[k]!==EXPECT[k])||props.size<1||props.size>99)throw Error('Unexpected approved catalogue cardinality');
 const properties=[];
 for(const p of [...props.values()].sort((a,b)=>a.property_id.localeCompare(b.property_id))){
  let cursor=0;const zones=[];
  for(const z of [...p.zones].sort()){
   const m=await measurement(p.property_id,z);if(m.local_polygon_ft){m.local_polygon_ft=m.local_polygon_ft.map(([x,y])=>[x+cursor,y]);cursor+=m.length_ft+5;}zones.push(m);
  }
  properties.push({...p,zones});
 }
 return {items,properties,counts};
}
function mount(host,{getClient,allowed}){
 if(host.dataset.yw610Mounted)return;host.dataset.yw610Mounted='1';
 let selected=[],prepared=null,running=false,stopped=false,epoch=0;
 const chooser=el('input');chooser.type='file';chooser.multiple=true;chooser.setAttribute('webkitdirectory','');
 const note=el('p','Choose the approved gallery_import_v2 folder.'),progress=el('progress');progress.max=TOTAL;progress.value=0;note.setAttribute('role','status');note.setAttribute('aria-live','polite');
 const btn=(name,fn)=>{const b=el('button',name);b.type='button';b.addEventListener('click',fn);return b;};
 const preflight=btn('Validate complete folder',()=>run('plan')),pilot=btn('Run one-property pilot',()=>run('pilot')),bulk=btn('Import all approved images and property data',()=>run('bulk')),stop=btn('Stop after current record',()=>{stopped=true;});
 function controls(){chooser.disabled=running;preflight.disabled=running||!selected.length;pilot.disabled=running||!prepared;bulk.disabled=running||!prepared;stop.disabled=!running;}
 chooser.onchange=()=>{selected=[...chooser.files];prepared=null;epoch++;note.textContent=selected.length+' files selected. Validate first.';controls();};
 function reset(){epoch++;stopped=true;prepared=null;selected=[];chooser.value='';note.textContent='Workspace changed; select the folder again.';controls();}
 async function run(mode){
  if(running||!allowed())return;
  running=true;stopped=false;const generation=epoch;controls();
  const current=()=>allowed()&&generation===epoch&&!stopped;
  function check(){if(!current())throw Error('Stopped safely. Select the same folder again to resume.');}
  try{
   if(mode==='plan'){progress.max=TOTAL;progress.value=0;const verified=await plan(selected,n=>{check();progress.value=n;note.textContent='Validated '+n+' / '+TOTAL.toLocaleString('en-CA')+' images';});check();prepared=verified;note.textContent='Verified '+prepared.items.length+' images, '+prepared.properties.length+' properties and '+prepared.properties.reduce((n,p)=>n+p.zones.length,0)+' zones. Ready for authorized pilot.';return;}
   if(!prepared)throw Error('Validate the complete folder first.');
   const sb=getClient();if(!sb?.auth?.getUser||!sb?.rpc||!sb?.storage||!sb?.functions)throw Error('Sign in to Rosevear Landscaping first.');
   const identity=await sb.auth.getUser();check();
   if(identity.error||!identity.data?.user?.id)throw Error('Verified owner session required.');
   const auth=await sb.rpc('ywi_610_import_authorized',{});check();
   if(auth.error||auth.data!==true)throw Error('Importer not activated or current owner session unauthorized. No data written.');
   const props=mode==='pilot'?prepared.properties.slice(0,1):prepared.properties;
   const entries=mode==='pilot'?prepared.items.filter(x=>x.meta.property_identifier===props[0].property_id).slice(0,3):prepared.items;
   if(mode==='pilot'&&entries.length!==3)throw Error('Pilot property image set incomplete.');
   const bucket=sb.storage.from(BUCKET);progress.max=entries.length;progress.value=0;
   async function commit(kind,payload){
    check();const res=await sb.functions.invoke('yw610-demo-import',{body:{kind,payload}});check();
    if(res.error||!['imported','already_imported'].includes(res.data?.state))throw Error('Canonical import rejected: '+(payload.property_id||payload.image_id));
   }
   // Confirm each byte receipt before adding canonical photo records. Existing
   // exact hashes resume; never overwrite an object or silently replace rows.
   for(const p of props){check();await commit('property',p);}
   let count=0;
   for(const {meta,file} of entries){
    check();note.textContent='Importing '+meta.image_id;
    let read=await bucket.download(meta.object_path);check();
    if(read.error){
     await bucket.upload(meta.object_path,file,{contentType:'image/webp',upsert:false});check();
     read=await bucket.download(meta.object_path);check();
    }
    if(read.error||!read.data||await hash(await read.data.arrayBuffer())!==meta.sha256)throw Error('Private byte receipt failed: '+meta.image_id);
    await commit('image',meta);progress.value=++count;
    note.textContent=count+' / '+entries.length+' canonical or private catalogue image records confirmed.';
   }
   note.textContent=(mode==='pilot'?'Pilot complete: ':'Bulk complete: ')+count+' verified image records. Synthetic records only; no operational certification, billing or real customer notifications.';
  }catch(e){note.textContent='HOLD · '+String(e.message||'Import interrupted');}
  finally{running=false;controls();}
 }
 host.append(el('h3','Rosevear Landscaping · bulk demonstration import'),el('p','Select the approved gallery_import_v2 folder. Fictional measurements are illustrative, not surveyed. Existing records are never overwritten.'),chooser,preflight,pilot,bulk,stop,progress,note);
 controls();return {reset};
}
window.YW610FolderImport={mount,csv,measurement,plan,sourceReceipt,verifyDelivery,expectedCounts:EXPECT,total:TOTAL};
})();
