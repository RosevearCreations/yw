import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('independent property permissions at '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.setContent('<main id="portal"></main>');
 await page.evaluate(({actor,company,a,b,zone,req})=>{
  window.calls=[];
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:a,company_name:'Fixture',site_name:'North property',access_role:'manager'},{company_id:company,site_id:b,company_name:'Fixture',site_name:'South property',access_role:'site_contact'}]}};
   if(p_action==='overview'){const north=p_payload.site_id===a;return {data:{state:'property_overview',company_id:company,site_id:p_payload.site_id,access_role:north?'manager':'site_contact',can_approve:north,per_quote_cents:north?7000:null,approval_remaining_cents:north?4000:null,billing_performed:false,zones:[{id:zone,zone_name:'Bed'}],work_orders:[],changes:north?[{id:req,zone_id:zone,description:'Mulch north bed',version:1,scope:'Supply mulch',quantity:1,unit:'yard',total_cents:3000,state:'awaiting_payer_approval'}]:[]}};}
   return {error:{message:'not implemented in fixture'}};
  }};
 },{actor:id(1),company:id(10),a:id(20),b:id(21),zone:id(40),req:id(60)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(()=>{window.portal=window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb});});
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await expect(page.getByRole('status')).toContainText('2 authorized properties');
 const search=page.getByRole('searchbox',{name:'Search authorized properties'});await search.fill('north');await expect(page.getByText('1 of 2 authorized properties match.')).toBeVisible();await expect(page.locator('select[name=property] option')).toHaveCount(2);
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await expect(page.getByText('Approval authority · per quote')).toContainText('$70.00');
 await expect(page.getByRole('button',{name:'Accept this quote'})).toBeVisible();
 await search.fill('south');await expect(page.getByText('1 of 2 authorized properties match; current selection retained.')).toBeVisible();await expect(page.locator('select[name=property]')).toHaveValue(id(10)+':'+id(20));expect(await page.evaluate(()=>window.calls.length)).toBe(2);
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(21));
 await expect(page.getByRole('heading',{name:'South property · site contact'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Accept this quote'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Submit zone service request'})).toHaveCount(0);
 await expect(page.locator('#portal')).not.toContainText('Mulch north bed');
 await page.evaluate(()=>window.portal.reset());
 await expect(page.locator('#portal')).not.toContainText('South property');await expect(search).toHaveValue('');await expect(search).toBeDisabled();
});
