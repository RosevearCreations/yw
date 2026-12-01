import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('YW607 assigned closeout review '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route('https://closeout-fixture.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
 await page.goto('https://closeout-fixture.invalid/');
 await page.setContent('<style>'+fs.readFileSync('theme-yw602.css','utf8')+'</style><main class="yw602-customer-page"><section id="portal"></section></main>');
 await page.evaluate(({actor,company,site,zone,work,offer})=>{
  window.calls=[];window.offer={id:offer,zone_id:zone,work_order_id:work,snapshot:{work_order_number:'FIX-A',customer_summary:'North bed completed per approved scope'},snapshot_sha256:'a'.repeat(64),expires_at:new Date(Date.now()+86400000).toISOString(),state:'awaiting_customer'};
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture contractor',site_name:'Fixture property',access_role:'manager'}]}};
   if(p_action==='overview')return {data:{state:'property_overview',company_id:company,site_id:site,access_role:'manager',billing_performed:false,zones:[{id:zone,zone_name:'North bed'}],work_orders:[{id:work,work_order_number:'FIX-A',status:'completed'}],changes:[],closeout_reviews:{offers:[window.offer],candidates:[]}}};
   if(p_action==='closeout_respond'){window.offer={...window.offer,state:p_payload.decision,decision:p_payload.decision,customer_note:p_payload.note};return {data:{state:'closeout_responded',decision:p_payload.decision,message_sent:false,billing_performed:false}};}
   return {error:{message:'denied'}};
  }};
 },{actor:id(1),company:id(10),site:id(20),zone:id(40),work:id(50),offer:id(110)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(()=>{window.portal=window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb});});
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await expect(page.getByText('North bed completed per approved scope')).toBeVisible();
 await page.locator('input[name=closeout_signer]').fill('Fixture Manager');
 await page.locator('select[name=closeout_decision]').selectOption('dispute');
 await page.getByLabel('I am the assigned customer and confirm this exact completion review.').check();
 await page.getByRole('button',{name:'Record my completion decision'}).click();
 await expect(page.getByRole('status')).toHaveText('Please describe the disputed work.');
 await page.locator('textarea[name=closeout_note]').fill('The edging requires rework');
 await page.getByRole('button',{name:'Record my completion decision'}).click();
 await expect(page.getByText('Recorded response: dispute · The edging requires rework')).toBeVisible();
 await expect(page.getByRole('button',{name:'Record my completion decision'})).toHaveCount(0);
 const calls=await page.evaluate(()=>window.calls.filter(c=>c.p_action==='closeout_respond'));
 expect(calls).toHaveLength(1);
 expect(calls[0].p_payload).toMatchObject({offer_id:id(110),snapshot_sha256:'a'.repeat(64),decision:'dispute',signer_name:'Fixture Manager',confirmed:true});
 expect(calls[0].p_payload.operation_id).toMatch(/^[a-f0-9-]{36}$/);
 await page.evaluate(()=>window.portal.reset());
 await expect(page.locator('#portal')).not.toContainText('North bed completed');
});
