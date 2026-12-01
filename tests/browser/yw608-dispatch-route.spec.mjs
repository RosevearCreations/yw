import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('YW608 appointment-preserving route review '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route('https://route-fixture.invalid/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
 await page.goto('https://route-fixture.invalid/');
 await page.setContent('<style>'+fs.readFileSync('theme-yw602.css','utf8')+'</style><main class="yw602-customer-page"><section id="portal"></section></main>');
 await page.evaluate(({actor,company,site,route,work})=>{
  window.calls=[];window.saved=null;window.eligible=false;
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture contractor',site_name:'Fixture property',access_role:'owner'}]}};
   if(p_action==='overview')return {data:{state:'property_overview',company_id:company,site_id:site,access_role:'owner',billing_performed:false,zones:[],work_orders:[{id:work,work_order_number:'FIX-A',status:'scheduled'}],changes:[],dispatch_routes:[{id:route,name:'North route',territory_name:'North'}],dispatch_reviews:window.saved?[window.saved]:[]}};
   if(p_action==='dispatch_route_preview')return {data:{state:'dispatch_preview',snapshot_sha256:'b'.repeat(64),snapshot:{route_id:route,route_name:'North route',service_date:p_payload.service_date,scheduled_minutes_with_existing_allowance:70,capacity_minutes:240,straight_line_km:0,road_eta_available:false,order_eligible:window.eligible,stops:[{proposed_order:1,work_order_number:'FIX-A',site_name:'Fixture property',start:p_payload.service_date+'T08:00:00Z',end:p_payload.service_date+'T09:00:00Z',territory_ok:true,crew_ok:true,equipment_ok:window.eligible,conflict_free:true,appointment_clear:true}]}}};
   if(p_action==='dispatch_route_save'){window.saved={id:p_payload.review_id,service_date:p_payload.service_date,decision:null};return {data:{state:'dispatch_review_saved',review_id:p_payload.review_id}};}
   if(p_action==='dispatch_route_decide'){window.saved.decision=p_payload.decision;window.saved.canonical_order_applied=p_payload.decision==='approve_order';return {data:{state:'dispatch_review_decided',canonical_order_applied:window.saved.canonical_order_applied,dispatch_authorized:false}};}
   return {error:{message:'denied'}};
  }};
 },{actor:id(1),company:id(10),site:id(20),route:id(151),work:id(50)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(company=>{window.portal=window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb,companyOnly:true,companyId:()=>company});},id(10));
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await page.locator('select[name=dispatch_route]').selectOption(id(151));
 await page.locator('input[name=dispatch_date]').fill('2026-12-02');
 await page.locator('input[name=dispatch_timezone]').fill('UTC');
 await page.getByRole('button',{name:'Preview existing appointments'}).click();
 await expect(page.getByText('HOLD · resolve original scheduling or resource checks.')).toBeVisible();
 await expect(page.getByText(/Road ETA unavailable/)).toBeVisible();
 await expect(page.locator('select[name=dispatch_decision] option[value=approve_order]')).toHaveCount(0);
 await page.evaluate(()=>window.eligible=true);
 await page.getByRole('button',{name:'Preview existing appointments'}).click();
 await expect(page.getByText('Original order eligible for explicit review.')).toBeVisible();
 await page.getByLabel('I confirm this exact original appointment plan.').check();
 await page.getByRole('button',{name:'Save exact route review'}).click();
 await page.locator('select[name=dispatch_decision]').selectOption('approve_order');
 await page.locator('input[name=dispatch_reason]').fill('Preserve existing appointment times');
 await page.getByLabel('I confirm the original appointments and resource assignments must not change.').check();
 await page.getByRole('button',{name:'Record route decision'}).click();
 await expect(page.getByText(/original stop order updated/)).toBeVisible();
 const writes=await page.evaluate(()=>window.calls.filter(x=>['dispatch_route_save','dispatch_route_decide'].includes(x.p_action)));
 expect(writes).toHaveLength(2);
 expect(writes[1].p_payload).toMatchObject({review_id:writes[0].p_payload.review_id,snapshot_sha256:'b'.repeat(64),decision:'approve_order',confirmed:true});
 expect(writes[1].p_payload).not.toHaveProperty('scheduled_start');
 await page.evaluate(()=>window.portal.reset());
 await expect(page.locator('#portal')).not.toContainText('North route');
});
