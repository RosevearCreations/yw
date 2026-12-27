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
 await expect(page.getByText(/^description: Fixture mulch · quantity: 4 · received quantity:/)).toBeVisible();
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

test('supplier draft requires confirmation and never submits a purchase',async({page})=>{
 await page.route('https://yw612-fixture.invalid/',r=>r.fulfill({contentType:'text/html',body:'<section id="host"></section>'}));
 await page.goto('https://yw612-fixture.invalid/');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='20000000-0000-4000-8000-000000000001',o='50000000-0000-4000-8000-000000000001',l='60000000-0000-4000-8000-000000000001';window.quoteCalls=[];
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>{
   if(name==='ywi_612_supplier_quotes'){window.quoteCalls.push(p);return {data:{state:'private_quote_drafts',company_id:c,work_order_id:o,purchase_authorized:false,stock_posting:false,quotes:[{work_order_line_id:l,supplier_label:'Fixture supplier',quantity:4,currency:'CAD',estimated_pre_tax_total:45,current_quote:true,valid_until:'2027-01-01'}]}};}
   return {data:{state:p.p_order?'job_resources':'choose_order',company_id:c,work_order_id:p.p_order,stock_posting:false,purchase_authorized:false,field_release_authorized:false,global_stock_balance_verified:false,orders:[{id:o,number:'FIXTURE-A',status:'scheduled'}],planned:[{id:l,description:'Fixture mulch',quantity:4}],received:[],issued:[],equipment:[]}};
  }};
  window.YW612Resources.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh resource work orders'}).click();
 await page.getByLabel('Resource review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Review selected job resources'}).click();
 await page.getByLabel('Quote material line').selectOption('60000000-0000-4000-8000-000000000001');
 await page.getByLabel('Supplier label').fill('Fixture supplier');
 await page.getByLabel('Quoted quantity').fill('4');
 await page.getByLabel('Quoted unit price').fill('10');
 await page.getByLabel('Quoted freight').fill('5');
 await page.getByLabel('Quote valid until').fill('2027-01-01');
 await page.getByRole('button',{name:'Save private supplier quote'}).click();
 expect(await page.evaluate(()=>window.quoteCalls.length)).toBe(0);
 await page.getByLabel('Confirm private quote draft').check();
 await page.getByRole('button',{name:'Save private supplier quote'}).click();
 await expect(page.getByText(/Fixture supplier · 4 units · CAD 45 before tax/)).toBeVisible();
 expect(await page.evaluate(()=>window.quoteCalls[0].p_payload)).toMatchObject({confirmed:true,quantity:'4',unit_price:'10',freight:'5'});
});

test('paged work orders and job-scoped equipment identifier review',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='20000000-0000-4000-8000-000000000001',o='50000000-0000-4000-8000-000000000001',p='50000000-0000-4000-8000-000000000002';
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,a)=>{
   if(name==='ywi_612_owner_equipment_review')return {data:{state:a.p_identifier==='FIX-QR'?'equipment_review':'identifier_unavailable',company_id:c,work_order_id:o,field_release_authorized:false,equipment:{equipment_code:'FIX-1',equipment_name:'Fixture mower',is_locked_out:true},inspections:[],service_tasks:[{task_type:'breakdown',task_status:'open'}]}};
   if(!a.p_order)return {data:{state:'choose_order',company_id:c,stock_posting:false,purchase_authorized:false,next_cursor:a.p_after?null:o,orders:[{id:a.p_after?p:o,number:a.p_after?'PAGE-2':'PAGE-1',status:'scheduled'}]}};
   return {data:{state:'job_resources',company_id:c,work_order_id:o,stock_posting:false,purchase_authorized:false,field_release_authorized:false,global_stock_balance_verified:false,planned:[],received:[],issued:[],equipment:[]}};
  }};
  window.YW612Resources.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh resource work orders'}).click();
 const search=page.getByLabel('Search loaded resource jobs'),jobs=page.getByLabel('Resource review work order');
 await search.fill(' page-2 ');
 await expect(jobs.locator('option')).toHaveCount(1);
 await page.getByRole('button',{name:'Load more work orders'}).click();
 await expect(jobs.locator('option')).toHaveCount(2);
 await jobs.selectOption({index:1});
 await search.fill('SCHEDULED');
 await expect(jobs).not.toHaveValue('');
 await search.fill('page-1');
 await expect(jobs).toHaveValue('');
 await expect(page.getByRole('button',{name:'Review selected job resources'})).toBeDisabled();
 await search.fill('');
 await expect(page.getByLabel('Resource review work order').locator('option')).toHaveCount(3);
 await expect(page.getByRole('button',{name:'Load more work orders'})).toBeHidden();
 await page.getByLabel('Resource review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Review selected job resources'}).click();
 await page.getByLabel('Equipment identifier or scanned QR value').fill('FIX-QR');
 await page.getByRole('button',{name:'Review equipment identifier'}).click();
 await expect(page.getByText(/FIX-1 · Fixture mower · Locked out: true · No field release authorized/)).toBeVisible();
 await expect(page.getByText(/task type: breakdown/)).toBeVisible();
 await page.getByLabel('Equipment identifier or scanned QR value').fill('FOREIGN');
 await page.getByRole('button',{name:'Review equipment identifier'}).click();
 await expect(page.getByText('Identifier not available for this job. No release authorized.')).toBeVisible();
 await search.fill('page-2');
 await expect(page.getByLabel('Equipment identifier or scanned QR value')).toHaveCount(0);
});
