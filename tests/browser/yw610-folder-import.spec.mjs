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
