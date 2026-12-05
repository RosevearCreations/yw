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
 await expect(page.getByRole('status')).toContainText('Workspace changed');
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
