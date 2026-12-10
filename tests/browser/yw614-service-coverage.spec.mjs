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
