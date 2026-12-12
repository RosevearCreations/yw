import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw619-cost-review.js','utf8');
test('private purchasing and job review',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 const sb={auth:{getUser:async()=>({data:{user:{id:'fixture-owner'}}})},rpc:async(name,p)=>{
 const x={state:'private_cost_review',kind:p.p_kind,company_id:c,posting_authorized:false,external_actions_authorized:false,payroll_authorized:false};
 if(p.p_kind==='summary')return {data:{...x,supplier_bills:[{ref:'RLC-SUPPLIER_BIL-00001',supplier_ref:'SUP-1',balance_cad:64.30}],jobs:[{ref:'RL-DEMO-WO-0001',service_key:'landscape',contribution_cad:110}],payables_cad:64.30}};
 if(p.p_kind==='supplier_bill')return {data:{...x,bill_ref:p.p_ref,purchase_order_ref:'PO-1',goods_cad:100,freight_cad:10,tax_cad:14.30,gross_cad:124.30,paid_cad:60,balance_cad:64.30,lines:[{material_ref:'MAT-1',ordered_qty:10,received_qty:10,received_goods:100}]}};
 return {data:{...x,job_ref:p.p_ref,invoice_ref:'INV-1',revenue_ex_tax_cad:190,direct_labour_cad:60,direct_material_cad:20,contribution_cad:110,timesheets:[],materials:[],equipment_allocations:1,cost_scope:'Not full profit'}};
 }};
 window.YW619Costs.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Refresh purchasing and job costs'}).click();
 await page.getByLabel('Simulated supplier bill').selectOption('RLC-SUPPLIER_BIL-00001');
 await page.getByRole('button',{name:'Review supplier bill and receipts'}).click();
 await expect(page.getByRole('status')).toContainText('No payment authorized');
 await page.getByLabel('Simulated completed job').selectOption('RL-DEMO-WO-0001');
 await page.getByRole('button',{name:'Review job contribution'}).click();
 await expect(page.getByText('Contribution: 110.00 CAD')).toBeVisible();
 await expect(page.getByRole('status')).toContainText('Not full profit');
});

test('YW627 advisor reconciles service contribution and overdue undisputed balances, not full profit',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
  const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',base={company_id:c,posting_authorized:false,external_actions_authorized:false};
  const costs={...base,state:'private_cost_review',kind:'summary',payroll_authorized:false,equipment_allocations:3,contribution_cad:'90.00',revenue_ex_tax_cad:'200.00',direct_labour_cad:'80.00',direct_material_cad:'30.00',jobs:[{ref:'RL-DEMO-WO-0001',service_key:'landscape',contribution_cad:'110.00'},{ref:'RL-DEMO-WO-0002',service_key:'snow_removal',contribution_cad:'-20.00'}]};
  const ar={...base,state:'private_receivable_roster',reminder_delivery_allowed:false,discrepancies:0,invoice_count:2,outstanding_cents:15000,disputed_cents:2000,undisputed_cents:13000,invoices:[{invoice_ref:'RL-DEMO-INV-0001',due_on:'2026-11-01',balance_cents:10000,disputed_cents:2000},{invoice_ref:'RL-DEMO-INV-0002',due_on:'2026-12-31',balance_cents:5000,disputed_cents:0}]};
  window.__advisorCalls=[];window.__badAdvisor=false;
  const sb={auth:{getUser:async()=>({data:{user:{id:'fixture-owner'}}})},rpc:async(name)=>{window.__advisorCalls.push(name);return {data:name==='ywi_619_demo_cost_review'?costs:window.__badAdvisor?{...ar,company_id:'foreign'}:ar};}};
  window.YW619Costs.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.getByLabel('Simulation review date').fill('2026-12-12');
 await page.getByRole('button',{name:'Review business advisor'}).click();
 await expect(page.getByText(/Snow removal · 1 jobs · -20.00 CAD/)).toBeVisible();
 await expect(page.getByText(/undisputed 80.00 CAD · disputed 20.00 CAD/)).toBeVisible();
 await expect(page.getByText(/Full profitability and equipment shortages are not established/)).toBeVisible();
 await expect(page.getByText(/Route inefficiency, staff conflicts, seasonal opportunities and operational risks: UNKNOWN/)).toBeVisible();
 expect(await page.evaluate(()=>window.__advisorCalls.sort())).toEqual(['ywi_618_demo_receivables','ywi_619_demo_cost_review']);
 await page.evaluate(()=>window.__badAdvisor=true);
 await page.getByRole('button',{name:'Review business advisor'}).click();
 await expect(page.getByRole('status')).toContainText('Receivable source unavailable or invalid');
 await expect(page.getByText(/Snow removal · 1 jobs/)).toHaveCount(0);
});
test('YW627 rejects inconsistent contribution totals, duplicate invoices and impossible dates',async({page})=>{
 await page.setContent('<section></section>');await page.addScriptTag({content:source});
 const result=await page.evaluate(()=>{
  const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',base={company_id:c,posting_authorized:false,external_actions_authorized:false};
  const costs={...base,state:'private_cost_review',kind:'summary',payroll_authorized:false,equipment_allocations:0,contribution_cad:'10',revenue_ex_tax_cad:'10',direct_labour_cad:'0',direct_material_cad:'0',jobs:[{ref:'RL-DEMO-WO-0001',service_key:'landscape',contribution_cad:'10'}]};
  const row={invoice_ref:'RL-DEMO-INV-0001',due_on:'2026-11-01',balance_cents:100,disputed_cents:0};
  const ar={...base,state:'private_receivable_roster',reminder_delivery_allowed:false,discrepancies:0,invoice_count:1,outstanding_cents:100,disputed_cents:0,undisputed_cents:100,invoices:[row]};
  return [[{...costs,contribution_cad:'11'},ar,'2026-12-12'],[costs,{...ar,invoice_count:2,invoices:[row,row]},'2026-12-12'],[costs,ar,'2026-02-30']].map(args=>{try{window.YW619Costs.advisor627(...args);return false;}catch{return true;}});
 });
 expect(result).toEqual([true,true,true]);
});
