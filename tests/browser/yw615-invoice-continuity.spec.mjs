import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw615-invoice-continuity.js','utf8');
async function setup(page,foreign=false,posting=false){
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(({foreign,posting})=>{
  const c='20000000-0000-4000-8000-000000000001',o='50000000-0000-4000-8000-000000000001';
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>({data:{state:p.p_order?'invoice_continuity':'choose_order',company_id:foreign?'20000000-0000-4000-8000-000000000002':c,work_order_id:p.p_order,posting_authorized:posting,invoice_generated:false,financial_acceptance_certified:false,orders:[{id:o,number:'FIXTURE-A',status:'completed'}],estimate_link_verified:true,estimate_approval_status:'approved',order_approval_status:'completed',quote_visible_line_total:100,job_visible_line_total:135,visible_line_variance:35,unlinked_extra_line_count:1,quote_lines:[{description:'Original labour',line_total:100}],work_order_lines:[{description:'Unlinked extra',line_total:10}],change_orders:[],completion_reviews:[],invoice_candidates:[{candidate_number:'CANDIDATE-A',total_amount:141.25}],invoices:[{invoice_number:'INV-A',total_amount:141.25}]}})};
  window.YW615Continuity.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 },{foreign,posting});
 await page.getByRole('button',{name:'Refresh financial work orders'}).click();
}
test('visible variance and unlinked extra stay under review',async({page})=>{
 await setup(page);
 const filter=page.getByRole('searchbox'),jobs=page.getByRole('combobox');
 await expect(filter).toBeEnabled();
 await filter.fill('missing-job');
 await expect(jobs.locator('option')).toHaveCount(1);
 await filter.fill(' fixture-a ');
 await expect(jobs.locator('option')).toHaveCount(2);
 await page.getByLabel('Financial review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await filter.fill('FIXTURE');
 await expect(jobs).toHaveValue('50000000-0000-4000-8000-000000000001');
 await filter.fill('missing-job');
 await expect(jobs).toHaveValue('');
 await filter.fill('');
 await page.getByLabel('Financial review work order').selectOption('50000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Review estimate-to-invoice continuity'}).click();
 await expect(page.getByText(/Difference: 35.00/)).toBeVisible();
 await expect(page.getByText(/Unlinked extra lines: 1/)).toBeVisible();
 await expect(page.getByText(/invoice number: INV-A/)).toBeVisible();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('status')).toContainText('No invoice generated');
});
test('foreign roster rejected',async({page})=>{
 await setup(page,true);await expect(page.getByRole('status')).toContainText('HOLD');await expect(page.getByText('FIXTURE-A')).toHaveCount(0);
});
test('posting authorization receipt rejected',async({page})=>{
 await setup(page,false,true);await expect(page.getByRole('status')).toContainText('HOLD');await expect(page.getByText('FIXTURE-A')).toHaveCount(0);
});
