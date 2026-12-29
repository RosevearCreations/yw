import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw614-service-coverage.js','utf8');
async function setup(page,foreign=false,certified=false){
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(({foreign,certified})=>{
  const c='20000000-0000-4000-8000-000000000001',keys=['landscape','snow_removal','snow_plowing','construction','arboriculture','septic','water_parks'];
  const services=keys.map((module_key,i)=>({module_key,enabled:i!==5,acceptance_certified:false,coverage_state:i===5?'disabled':i===6?'missing_evidence':'evidence_present_review_required',estimate_count:1,work_order_count:1,linked_estimate_order_count:1,dispatch_count:1,completed_session_count:1,quality_run_count:i===6?0:1}));
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async()=>({data:{state:'service_coverage',company_id:foreign?'20000000-0000-4000-8000-000000000002':c,acceptance_certified:certified,entitlement_changes_authorized:false,external_actions_authorized:false,services}})};
  window.YW614Coverage.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 },{foreign,certified});
 await page.getByRole('button',{name:'Refresh seven-service evidence'}).click();
}
test('seven distinct services report coverage without certification',async({page})=>{
 await setup(page);
 await expect(page.getByRole('row')).toHaveCount(8);
 await expect(page.getByRole('row',{name:/Septic/})).toContainText('Disabled');
 await expect(page.getByRole('row',{name:/Aquatic and recreational/})).toContainText('Missing evidence');
 await expect(page.getByRole('status')).toContainText('6/7 services enabled · 5/7 with recorded coverage · 0/7 certified');
});
test('foreign company evidence refused',async({page})=>{
 await setup(page,true);
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('table')).toHaveCount(0);
});
test('forged certification refused',async({page})=>{
 await setup(page,false,true);
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('table')).toHaveCount(0);
});

test('owner isolates evidence gaps and scrolls the table on a narrow screen',async({page})=>{
 await page.setViewportSize({width:360,height:740});
 await setup(page);
 const only=page.getByLabel('Show only disabled services or missing records');
 await only.check();
 await expect(page.getByRole('row')).toHaveCount(3);
 await expect(page.getByRole('listitem')).toHaveCount(2);
 await expect(page.getByText('No records for Quality reviews.')).toBeVisible();
 await expect(page.getByText(/2 of 7 services shown/)).toBeVisible();
 await page.keyboard.press('Tab');
 const region=page.getByRole('region',{name:'Service evidence counts'});
 await expect(region).toBeFocused();
 expect(await region.evaluate(n=>n.scrollWidth>n.clientWidth)).toBe(true);
 await only.uncheck();
 await expect(page.getByRole('row')).toHaveCount(8);
 await expect(page.getByRole('status')).toContainText('0/7 certified');
});

test('isolated demo navigation, settlement and company change',async({page})=>{
 await page.setContent('<section id="host"></section>');
 await page.addScriptTag({content:fs.readFileSync('js/yw927-demo.js','utf8')});
 await page.evaluate(()=>{
  const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
  window.demoCalls=[];window.demoCompany=c;
  const sb={rpc:async(name,p)=>{
   window.demoCalls.push([name,p]);
   if(name!=='ywi_927_demo'||p.p_company!==c)throw Error('Unexpected request');
   const base={company:c,simulation:true,posting:false};
   if(!p.p_kind)return {data:{...base,kinds:[['work_orders',1],['invoices',1]],services:['landscape']}};
   if(p.p_kind==='work_orders')return {data:{...base,count:1,rows:[{ref:'JOB-1',data:{status:'draft'},related:['invoices']}]}};
   return {data:{...base,count:1,rows:[{ref:'INV-1',data:{balance_cad:'45.00',disputed_cad:'10.00'},paid:p.p_settle?3500:null}]}};
  }};
  window.YW927Demo.mount(document.querySelector('#host'),{allowed:()=>true,companyId:()=>window.demoCompany,getClient:()=>sb});
 });
 await page.getByText('Open demonstration records').click();
 await page.locator('summary').click();
 await page.getByText('View Invoices').click();
 await expect(page.getByRole('searchbox')).toHaveValue('JOB-1');
 await page.locator('summary').click();
 page.once('dialog',d=>d.accept());
 await page.getByText('Simulate payment of 35.00 CAD').click();
 await page.locator('summary').click();
 await expect(page.getByText(/Simulated payment recorded/)).toBeVisible();
 expect(await page.evaluate(()=>window.demoCalls.filter(([,p])=>p.p_settle==='INV-1').length)).toBe(1);
 await page.evaluate(()=>window.demoCompany='another');
 await page.getByText('Open demonstration records').click();
 await expect(page.locator('summary')).toHaveCount(0);
 expect(await page.evaluate(()=>window.demoCalls.length)).toBe(4);
});
