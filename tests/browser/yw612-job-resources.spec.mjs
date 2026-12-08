import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw612-job-resources.js','utf8');
test('owner reviews original resources and no unsafe release',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='20000000-0000-4000-8000-000000000001',o='50000000-0000-4000-8000-000000000001';
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>({data:{state:p.p_order?'job_resources':'choose_order',company_id:c,work_order_id:p.p_order,stock_posting:false,purchase_authorized:false,field_release_authorized:false,global_stock_balance_verified:false,orders:[{id:o,number:'FIXTURE-A',status:'scheduled'}],planned:[{description:'Fixture mulch',quantity:4}],received:[],issued:[],equipment:[{equipment_code:'FIX-1',equipment_name:'Fixture mower',is_locked_out:true,field_release:'review_required'}]}})};
  window.YW612Resources.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh resource work orders'}).click();
 await page.getByLabel('Resource review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Review selected job resources'}).click();
 await expect(page.getByText(/Fixture mulch/)).toBeVisible();
 await expect(page.getByText(/is locked out: true/)).toBeVisible();
 await expect(page.getByRole('status')).toContainText('no company-wide stock balance');
});
test('foreign response is rejected and not rendered',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='20000000-0000-4000-8000-000000000001';
  window.YW612Resources.mount(document.querySelector('#host'),{getClient:()=>({auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async()=>({data:{state:'choose_order',company_id:'20000000-0000-4000-8000-000000000002',stock_posting:false,purchase_authorized:false,orders:[{id:'50000000-0000-4000-8000-000000000002',number:'FOREIGN',status:'scheduled'}]}})}),allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh resource work orders'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByText('FOREIGN')).toHaveCount(0);
});
