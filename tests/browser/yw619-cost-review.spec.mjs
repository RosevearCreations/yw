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
