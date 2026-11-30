import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('YW605 owner itemized quote '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.setContent('<style>'+fs.readFileSync('theme-yw602.css','utf8')+'</style><main id="portal"></main>');
 await page.evaluate(({actor,company,site,zone,req})=>{
  window.calls=[];window.quote=null;
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture',site_name:'North property',access_role:'owner'}]}};
   if(p_action==='overview')return {data:{state:'property_overview',company_id:company,site_id:site,access_role:'owner',itemized_quote_enabled:true,billing_performed:false,zones:[{id:zone,zone_name:'North bed'}],work_orders:[],changes:[{id:req,zone_id:zone,description:'Prepare north bed',state:window.quote?'awaiting_payer_approval':'requested',...(window.quote||{})}]}};
   if(p_action==='quote_itemized'){const l=p_payload.lines[0];window.quote={version:1,scope:p_payload.scope,quantity:1,unit:'itemized quote',total_cents:6780,itemized_pricing:{lines:[{...l,net_cents:6000,tax_cents:780,gross_cents:6780}],subtotal_cents:6000,tax_cents:780,total_cents:6780,deposit_cents:1695,deposit_bps:2500,terms:p_payload.terms}};return {data:{state:'quote_issued',version:1,billing_performed:false}};}
   return {error:{message:'denied'}};
  }};
 },{actor:id(1),company:id(10),site:id(20),zone:id(40),req:id(60)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(company=>window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb,companyOnly:true,companyId:()=>company}),id(10));
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await page.locator('input[name=line_description]').fill('Bed preparation');
 await page.locator('input[name=line_quantity]').fill('1.5');
 await page.locator('input[name=line_rate]').fill('40');
 await page.locator('input[name=line_tax]').fill('13');
 await page.getByLabel('Quote terms').fill('Single visit; payment not collected');
 await page.locator('input[name=deposit]').fill('25');
 await page.getByLabel('I confirm the rates, tax, terms and selected extras.').check();
 await page.getByRole('button',{name:'Issue itemized quote version'}).click();
 await expect(page.getByText('Subtotal $60.00 · tax $7.80 · total $67.80')).toBeVisible();
 const payload=await page.evaluate(()=>window.calls.find(x=>x.p_action==='quote_itemized').p_payload);
 expect(payload.lines[0]).toMatchObject({quantity_milli:1500,rate_cents:4000,tax_bps:1300,selected:true});
 expect(payload.deposit_bps).toBe(2500);
});
