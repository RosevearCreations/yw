import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw613-workforce-review.js','utf8');
test('owner reviews job evidence, stop work and unresolved quality without release',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='20000000-0000-4000-8000-000000000001',o='50000000-0000-4000-8000-000000000001';
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>({data:{state:p.p_order?'workforce_review':'choose_order',company_id:c,work_order_id:p.p_order,payroll_authorized:false,field_release_authorized:false,qualification_verified:false,legal_compliance_certified:false,orders:[{id:o,number:'FIXTURE-A',status:'scheduled'}],attendance:[{recorded_paid_minutes:600,review_required_count:1}],safety:[{plan_number:'SAFE-A',stop_work_required:true}],quality:[{run_status:'completed',review_status:'pending'}],deficiencies:[{severity:'high',deficiency_status:'open'}],rework:[{event_type:'scheduled',proof_reference_present:false}]}})};
  window.YW613Workforce.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh workforce work orders'}).click();
 const filter=page.getByRole('searchbox'),jobs=page.getByRole('combobox');
 await expect(filter).toBeEnabled();
 await filter.fill('missing-job');
 await expect(jobs.locator('option')).toHaveCount(1);
 await filter.fill(' fixture-a ');
 await expect(jobs.locator('option')).toHaveCount(2);
 await page.getByLabel('Workforce review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await filter.fill('FIXTURE');
 await expect(jobs).toHaveValue('50000000-0000-4000-8000-000000000001');
 await filter.fill('missing-job');
 await expect(jobs).toHaveValue('');
 await filter.fill('');
 await page.getByLabel('Workforce review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Review selected job workforce'}).click();
 await expect(page.getByText(/recorded paid minutes: 600/)).toBeVisible();
 await expect(page.getByText(/deficiency status: open/)).toBeVisible();
 await expect(page.getByRole('status')).toContainText('STOP WORK');
 await expect(page.getByText(/proof reference present: false/)).toBeVisible();
});
test('foreign roster rejected without rendering',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  window.YW613Workforce.mount(document.querySelector('#host'),{companyId:()=> '20000000-0000-4000-8000-000000000001',allowed:()=>true,getClient:()=>({auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async()=>({data:{state:'choose_order',company_id:'20000000-0000-4000-8000-000000000002',payroll_authorized:false,field_release_authorized:false,orders:[{id:'50000000-0000-4000-8000-000000000002',number:'FOREIGN',status:'scheduled'}]}})})});
 });
 await page.getByRole('button',{name:'Refresh workforce work orders'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByText('FOREIGN')).toHaveCount(0);
});
