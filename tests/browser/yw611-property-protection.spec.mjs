import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw611-property-protection.js','utf8');
test('owner selects two original visits, explicitly confirms and receives revision',async({page})=>{
 await page.route('https://yw611-fixture.invalid/',route=>route.fulfill({contentType:'text/html',body:'<section id="host"></section>'}));
 await page.goto('https://yw611-fixture.invalid/');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const company='30000000-0000-4000-8000-000000000001',site='40000000-0000-4000-8000-000000000001',zone='50000000-0000-4000-8000-000000000001',a='70000000-0000-4000-8000-000000000001',b='70000000-0000-4000-8000-000000000002';
  window.calls611=[];let restrictions=[];
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,args)=>{
    window.calls611.push({name,args});
    if(args.p_action==='list')return {data:{state:'protection_list',company_id:company,site_id:site,zones:[{id:zone,zone_name:'New turf',revision:1}],visits:[a,b].map(id=>({id,work_order_number:id,scheduled_start:'2027-01-01T10:00:00Z'})),restrictions}};
    restrictions=[{zone_id:zone,revision:1,state:'restricted',reason:args.p_payload.reason}];return {data:{state:'protection_saved',revision:1}};
  }};
  window.YW611Protection.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:company,siteId:site});
 });
 await page.getByRole('button',{name:'Refresh protection & upcoming visits'}).click();
 await page.getByLabel('Protected zone',{exact:true}).selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByLabel('Protection reason category').selectOption('new_turf');
 await page.getByLabel('First protected visit').selectOption('70000000-0000-4000-8000-000000000001');
 await page.getByLabel('Second protected visit').selectOption('70000000-0000-4000-8000-000000000002');
 await page.getByLabel('Protection reason',{exact:true}).fill('Protect freshly laid turf');
 await page.getByRole('button',{name:'Save two-visit restriction'}).click();
 await expect(page.getByRole('status')).toContainText('confirm');
 expect(await page.evaluate(()=>window.calls611.length)).toBe(1);
 await page.getByLabel('Confirm the exact change').check();
 await page.getByRole('button',{name:'Save two-visit restriction'}).click();
 await expect(page.getByRole('status')).toContainText('1 current protection');
 const calls=await page.evaluate(()=>window.calls611);expect(calls[1].args.p_payload).toMatchObject({expected_revision:0,layout_revision:1,confirmed:true,category:'new_turf'});
 expect(calls[1].args.p_payload.visit_one).not.toEqual(calls[1].args.p_payload.visit_two);
});
test('crew reconnect detects new boundary revision, never asserts work release',async({page})=>{
 await page.setContent('<p>crew fixture</p>');await page.addScriptTag({content:source});
 const r=await page.evaluate(async()=>{
  const id='70000000-0000-4000-8000-000000000001';
  const data={state:'current_protection',dispatch_id:id,revision_token:'b'.repeat(64),restrictions:[],visit_on_hold:true,field_release_authorized:false};
  const sb={rpc:async()=>({data})};
  const current=await window.YW611Protection.crewCheck(sb,id,'a'.repeat(64));
  let rejected=false;try{await window.YW611Protection.crewCheck({rpc:async()=>({data:{...data,field_release_authorized:true}})},id);}catch{rejected=true;}
  return {changed:current.changed,hold:current.visit_on_hold,rejected};
 });
 expect(r).toEqual({changed:true,hold:true,rejected:true});
});
