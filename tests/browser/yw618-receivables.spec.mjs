import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw618-receivables.js','utf8');
test('dispute balance, reminder suppression and explicit allocation',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',ref='RL-DEMO-INV-0003';
 const common={company_id:c,posting_authorized:false,external_actions_authorized:false,reminder_delivery_allowed:false};
 const sb={auth:{getUser:async()=>({data:{user:{id:'fixture-owner'}}})},rpc:async(name,p)=>{
 if(name==='ywi_618_allocate_demo_dispute')return {data:{...common,state:'simulated_dispute_allocation',invoice_ref:ref,allocations:window.badReceipt?[{line_ref:'LINE-B',amount_cents:5500}]:p.p_allocations}};
 if(!p.p_invoice)return {data:{...common,state:'private_receivable_roster',invoice_count:1,outstanding_cents:8300,disputed_cents:5500,undisputed_cents:2800,discrepancies:0,invoices:[{invoice_ref:ref,customer_ref:'RL-C001',balance_cents:window.badRoster?8200:8300,disputed_cents:5500}]}};
 return {data:{...common,state:'private_receivable_review',invoice_ref:ref,customer_ref:'RL-C001',outstanding_cents:8300,disputed_cents:5500,undisputed_cents:2800,as_of:'2026-12-08',due_on:'2026-07-01',aging_bucket:'90+',dispute_reminder_suppressed:true,tax_allocation_method:'simulated_proportional_invoice_tax',lines:[{line_ref:'LINE-A',description:'Original A',subtotal_cents:4000,simulated_gross_cap_cents:4520},{line_ref:'LINE-B',description:'Original B',subtotal_cents:6000,simulated_gross_cap_cents:6780}],disputes:[{dispute_ref:'DIS-1',reason:'Scope review',disputed_cents:5500}],allocation:null}};
 }};
 window.YW618Receivables.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 });
 await page.evaluate(()=>window.badRoster=true);
 await page.getByRole('button',{name:'Refresh simulated receivables'}).click();
 await expect(page.getByRole('status')).toContainText('Invoice rows do not reconcile');
 await page.evaluate(()=>window.badRoster=false);
 await page.getByRole('button',{name:'Refresh simulated receivables'}).click();
 await page.getByLabel('Simulated receivable invoice').selectOption('RL-DEMO-INV-0003');
 await page.getByRole('button',{name:'Review selected invoice'}).click();
 await expect(page.getByText(/Undisputed payment preview: 28.00 CAD/)).toBeVisible();
 await expect(page.getByText('Dispute reminder suppressed. No external delivery.')).toBeVisible();
 await page.getByRole('button',{name:'Record simulated line allocation'}).click();
 await expect(page.getByRole('status')).toContainText('Explicit simulated allocation required');
 await page.getByLabel('Confirm simulated dispute allocation').check();
 await page.getByLabel('Allocation LINE-A').fill('55.00');
 await page.getByRole('button',{name:'Record simulated line allocation'}).click();
 await expect(page.getByRole('status')).toContainText('line limit exceeded');
 await page.getByLabel('Allocation LINE-A').fill('40.00');await page.getByLabel('Allocation LINE-B').fill('15.00');await page.getByLabel('Confirm simulated dispute allocation').check();
 await page.evaluate(()=>window.badReceipt=true);
 await page.getByRole('button',{name:'Record simulated line allocation'}).click();
 await expect(page.getByRole('status')).toContainText('receipt differs');
 await page.evaluate(()=>window.badReceipt=false);
 await page.getByRole('button',{name:'Record simulated line allocation'}).click();
 await expect(page.getByRole('status')).toContainText('Simulated line allocation recorded');
});
