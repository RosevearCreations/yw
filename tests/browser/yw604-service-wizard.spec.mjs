import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('YW604 private draft wizard '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route('https://wizard-fixture.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
 await page.goto('https://wizard-fixture.invalid/');
 await page.setContent('<style>'+fs.readFileSync('theme-yw602.css','utf8')+'</style><main class="yw602-customer-page"><section id="portal"></section></main>');
 await page.evaluate(({actor,company,site,zone})=>{
  window.calls=[];window.drafts=[];
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture contractor',site_name:'Fixture property',access_role:'manager'}]}};
   if(p_action==='overview')return {data:{state:'property_overview',company_id:company,site_id:site,access_role:'manager',billing_performed:false,zones:[{id:zone,zone_name:'North bed'}],work_orders:[],changes:[],service_modules:['landscaping'],service_drafts:window.drafts}};
   if(p_action==='draft_save'){const d={id:p_payload.draft_id,...p_payload,revision:p_payload.expected_revision+1};window.drafts=[d];return {data:{state:'draft_saved',revision:d.revision}};}
   if(p_action==='draft_submit'){window.drafts[0].submitted_at='2026-11-28T12:00:00Z';window.drafts[0].revision++;return {data:{state:'draft_submitted',billing_performed:false}};}
   return {error:{message:'denied'}};
  }};
 },{actor:id(1),company:id(10),site:id(20),zone:id(40)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(()=>{window.portal=window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb});});
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await page.locator('select[name=wizard_module]').selectOption('landscaping');
 await page.locator('select[name=wizard_zone]').selectOption(id(40));
 await page.locator('textarea[name=wizard_scope]').fill('Supply mulch in north bed');
 await page.getByRole('button',{name:'Save service draft'}).click();
 await expect(page.getByText('Saved revision 1',{exact:true})).toBeVisible();
 await page.locator('textarea[name=wizard_scope]').fill('Updated mulch scope');
 await expect(page.getByRole('button',{name:'Submit saved draft for review'})).toBeDisabled();
 await page.getByRole('button',{name:'Save service draft'}).click();
 await expect(page.getByText('Saved revision 2',{exact:true})).toBeVisible();
 await page.getByLabel('I confirm the saved scope for office review.').check();
 await page.getByRole('button',{name:'Submit saved draft for review'}).click();
 await expect(page.getByText('Submitted · office work-order linkage pending')).toBeVisible();
 expect(await page.evaluate(()=>window.calls.filter(x=>x.p_action==='draft_submit').length)).toBe(1);
 await page.evaluate(()=>window.portal.reset());
 await expect(page.locator('#portal')).not.toContainText('Updated mulch scope');
});
