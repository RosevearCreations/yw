import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw610-folder-import.js','utf8');
test('YW610 folder controls validate before any authenticated import',async({page})=>{
 await page.setContent('<section id="host"></section>');
 await page.addScriptTag({content:source});
 await page.evaluate(()=>{window.__calls=0;window.__importer=window.YW610FolderImport.mount(document.querySelector('#host'),{getClient:()=>{window.__calls++;return null;},allowed:()=>true});});
 await expect(page.getByRole('button',{name:'Validate complete folder'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Import all approved images and property data'})).toBeDisabled();
 expect(await page.evaluate(()=>window.__calls)).toBe(0);
 await page.evaluate(()=>window.__importer.reset());
 await expect(page.getByRole('status').last()).toContainText('Workspace changed');
});
test('YW610 CSV parser preserves quoted manifest columns',async({page})=>{
 await page.setContent('<p>fixture</p>');await page.addScriptTag({content:source});
 const rows=await page.evaluate(()=>window.YW610FolderImport.csv('image_id,caption,property_zone\r\nRL-P001-front,"a,b and ""quotes""",front lawn\r\n'));
 expect(rows).toEqual([{image_id:'RL-P001-front',caption:'a,b and "quotes"',property_zone:'front lawn'}]);
});
test('YW610 rejects incomplete folder without any upload',async({page})=>{
 await page.setContent('<p>fixture</p>');await page.addScriptTag({content:source});
 const error=await page.evaluate(async()=>{try{await window.YW610FolderImport.plan([]);}catch(e){return e.message;}});
 expect(error).toContain('import_manifest.csv missing');
});

test('YW610 uses the expanded 2000-image approved catalogue totals',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 expect(await page.evaluate(()=>({total:window.YW610FolderImport.total,counts:window.YW610FolderImport.expectedCounts}))).toEqual({total:2000,counts:{properties:600,services:880,equipment:320,operations:200}});
});

test('YW610 accepts actual V2 nested source receipt and rejects tampering or derivative substitution',async({page})=>{
 await page.route('https://yw610-fixture.invalid/',route=>route.fulfill({contentType:'text/html',body:'<p>fixture</p>'}));await page.goto('https://yw610-fixture.invalid/');await page.addScriptTag({content:source});
 const result=await page.evaluate(async()=>{
  const api=window.YW610FolderImport;
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
  const ctx=canvas.getContext('2d');ctx.fillStyle='green';ctx.fillRect(0,0,32,24);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp'));
  const file=new File([blob],'RL-P001-front.webp',{type:'image/webp'});
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
  const path='properties/RL-P001/RL-P001-front.webp';
  const receipt={path,sha256:sha,byte_size:file.size,width:32,height:24};
  const row={image_id:'RL-P001-front',relative_path:path,width:'32',height:'24',source:JSON.stringify(receipt),thumbnail:JSON.stringify({path:'thumbnail.webp',sha256:'a'.repeat(64)})};
  const map=new Map([[path,file]]);
  const parsed=api.csv('image_id,relative_path,width,height,source\r\n'+[row.image_id,path,32,24,'"'+row.source.replaceAll('"','""')+'"'].join(',')+'\r\n')[0];
  const verified=await api.verifyDelivery(parsed,map);
  const rejected=[];
  for(const patch of [{sha256:'0'.repeat(64)},{byte_size:file.size+1},{width:33},{path:'thumbnail.webp'}]){
   try{await api.verifyDelivery({...row,source:JSON.stringify({...receipt,...patch})},map);rejected.push(false);}catch{rejected.push(true);}
  }
  try{await api.verifyDelivery({...row,source:'',delivery_sha256:''},map);rejected.push(false);}catch{rejected.push(true);}
  return {ok:verified.sha===sha&&verified.byteCount===file.size,rejected};
 });
 expect(result).toEqual({ok:true,rejected:[true,true,true,true,true]});
});

test('owner can enroll authenticator and verify without importing any records',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  let aal='aal1',verified=false;
  window.__mfaCalls=[];
  const client={auth:{getUser:async()=>({data:{user:{id:'fixture-owner'}}}),mfa:{
   getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:aal}}),
   listFactors:async()=>({data:{totp:verified?[{id:'fixture-factor',status:'verified'}]:[]}}),
   enroll:async()=>{window.__mfaCalls.push('enroll');return {data:{id:'fixture-factor',totp:{qr_code:'data:image/svg+xml;utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E'}}};},
   challengeAndVerify:async({factorId,code})=>{if(factorId!=='fixture-factor'||code!=='123456')return {error:{message:'rejected'}};window.__mfaCalls.push('verify');aal='aal2';verified=true;return {data:{}};}
  }},rpc:async()=>{window.__mfaCalls.push('import');throw Error('not permitted during enrollment');}};
  window.YW610FolderImport.mount(document.querySelector('#host'),{getClient:()=>client,allowed:()=>true});
 });
 await page.getByRole('button',{name:'Set up or verify two-factor authentication'}).click();
 await expect(page.getByRole('img',{name:/private setup QR/})).toBeVisible();
 await page.getByRole('textbox',{name:'Six-digit authenticator code'}).fill('123456');
 await page.getByRole('button',{name:'Verify authenticator code'}).click();
 await expect(page.getByText(/Two-factor session verified/)).toBeVisible();
 await expect(page.getByRole('img',{name:/private setup QR/})).toBeHidden();
 expect(await page.evaluate(()=>window.__mfaCalls)).toEqual(['enroll','verify']);
});

test('Owner is a distinct display role without global administrator or supervisor access',async({page})=>{
 await page.setContent('<p>role fixture</p>');
 await page.addScriptTag({content:fs.readFileSync('js/security.js','utf8')});
 const result=await page.evaluate(()=>{
  const s=window.YWISecurity;
  return {label:s.getRoleLabel('owner'),rank:s.roleRank('owner'),employeeRank:s.roleRank('employee'),admin:s.canManageAdminDirectory('owner'),sysop:s.canViewSection('sysop','owner'),finance:s.getModuleAccess('finance','owner'),jobs:s.getModuleAccess('jobs','owner')};
 });
 expect(result).toEqual({label:'Owner',rank:10,employeeRank:10,admin:false,sysop:false,finance:'hidden',jobs:'create'});
});
