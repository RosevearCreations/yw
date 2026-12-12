import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw617-demo-finance.js','utf8');
async function setup(page,foreign=false,counts=[{dataset_id:'RL-OPS-2026-V1',logical_table:'invoices',row_count:1}]){
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(({foreign,counts})=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>{
 const common={company_id:foreign?'20000000-0000-4000-8000-000000000002':c,posting_authorized:false,external_actions_authorized:false,live_invoice_issued:false,idempotent_replay:false};
 if(name==='ywi_617_issue_demo_milestone')return {data:{...common,state:'simulated_milestone_invoice_issued',milestone_ref:p.p_milestone,simulated_invoice_number:'SIM-'+p.p_milestone,subtotal_cents:250000,tax_cents:32500,gross_cents:282500,balance_cents:282500}};
 if(name==='ywi_617_replay_demo_invoice')return {data:{...common,state:'simulated_invoice_replayed',invoice_ref:p.p_invoice,gross_cents:35129,credit_cents:3513,payment_cents:35129,refund_cents:3513,balance_cents:0,recorded_settlement_fee_cents:1049}};
 return {data:{...common,state:'staged_only',canonical_imported:false,counts}};
 }};
 window.YW617Demo.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 },{foreign,counts});
}
test('invoice replay, explicit milestone approval and no real posting',async({page})=>{
 await setup(page);
 await page.getByLabel('Simulation invoice fixture ID').fill('RL-DEMO-INV-0004');
 await page.getByRole('button',{name:'Replay simulated invoice'}).click();
 await expect(page.getByText('balance cents: 0.00 CAD')).toBeVisible();
 await expect(page.getByRole('status')).toContainText('No live invoice');
 await page.getByLabel('Simulation milestone fixture ID').fill('RL-BILL-V2-CON-004-M01');
 await page.getByRole('button',{name:'Issue simulated milestone invoice'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await page.getByLabel('Confirm test milestone approval').check();
 await page.getByRole('button',{name:'Issue simulated milestone invoice'}).click();
 await expect(page.getByText('gross cents: 2825.00 CAD')).toBeVisible();
 await expect(page.getByRole('status')).toContainText('No live AR');
});
test('invalid source and foreign receipt refuse staging or replay',async({page})=>{
 await setup(page,true);
 await page.getByLabel('Private staged import package').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
 await page.getByRole('button',{name:'Validate staged import package'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('button',{name:'Stage all validated rows privately'})).toBeDisabled();
 await page.getByLabel('Simulation invoice fixture ID').fill('RL-DEMO-INV-0004');
 await page.getByRole('button',{name:'Replay simulated invoice'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByText('balance cents: 0.00 CAD')).toHaveCount(0);
});

test('durable count distinguishes completed staging from this browser run',async({page})=>{
 await setup(page,false,[
  {dataset_id:'RL-OPS-2026-V1',logical_table:'fixture_rows',row_count:7960},
  {dataset_id:'RL-COMPLEMENT-2026-V1',logical_table:'fixture_rows',row_count:8896},
  {dataset_id:'RL-BILLING-2026-V2',logical_table:'fixture_rows',row_count:74}
 ]);
 await page.getByRole('button',{name:'Refresh staged row counts'}).click();
 await expect(page.getByText('Database staging total: 16,930 / 16,930; 0 remaining. Canonical import not certified.')).toBeVisible();
 await expect(page.getByRole('status')).toContainText('no re-upload needed');
});
test('duplicate count receipt cannot claim completion',async({page})=>{
 await setup(page,false,[
  {dataset_id:'RL-OPS-2026-V1',logical_table:'invoices',row_count:8465},
  {dataset_id:'RL-OPS-2026-V1',logical_table:'invoices',row_count:8465}
 ]);
 await page.getByRole('button',{name:'Refresh staged row counts'}).click();
 await expect(page.getByRole('status')).toContainText('Invalid staged count row');
 await expect(page.getByText('0 remaining')).toHaveCount(0);
});
