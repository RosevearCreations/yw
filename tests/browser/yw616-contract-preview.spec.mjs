import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw616-contract-preview.js','utf8');
async function setup(page,foreign=false){
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(foreign=>{
  const c='20000000-0000-4000-8000-000000000001',id='52000000-0000-4000-8000-000000000001';
  const sb={auth:{getUser:async()=>({data:{user:{id:'10000000-0000-4000-8000-000000000001'}}})},rpc:async(name,p)=>({data:{state:p.p_agreement?'contract_preview':'choose_agreement',company_id:foreign?'20000000-0000-4000-8000-000000000002':c,agreement_id:p.p_agreement,posting_authorized:false,external_actions_authorized:false,renewal_authorized:false,acceptance_certified:false,agreements:[{id,agreement_code:'RL-FIXTURE',service_name:'Landscaping',agreement_status:'active'}],agreement:{code:'RL-FIXTURE',status:'active',billing_method:'per_visit',frequency:'weekly',start_date:'2026-12-01',end_date:'2027-01-31'},visits:[{original_date:'2026-12-08',effective_date:'2026-12-08',visit_state:'cancelled',billing_authorized:false}],documents:[],deposits:[],invoices:[],progress_preview:p.p_plan?{target_cents:p.p_plan.target_cents,allocated_cents:p.p_plan.target_cents,draft_only:true,milestones:p.p_plan.milestones.map(x=>({...x,billing_authorized:false}))}:null}})};
  window.YW616Contracts.mount(document.querySelector('#host'),{getClient:()=>sb,allowed:()=>true,companyId:()=>c});
 },foreign);
 await page.getByRole('button',{name:'Refresh recurring contracts'}).click();
}
test('cancelled visit remains nonbillable and progress allocation is a draft',async({page})=>{
 await setup(page);await page.getByLabel('Recurring contract',{exact:true}).selectOption('52000000-0000-4000-8000-000000000001');
 await page.getByRole('button',{name:'Preview contract and visits'}).click();
 await expect(page.getByText(/visit state: cancelled/)).toBeVisible();
 await page.getByLabel('Hypothetical progress target').fill('1000.00');
 await page.getByLabel('Milestone date').fill('2026-12-15');
 await page.getByLabel('Milestone description').fill('Draft milestone');
 await page.getByLabel('Milestone amount').fill('1000.00');
 await page.getByRole('button',{name:'Validate progress allocation'}).click();
 await expect(page.getByText('Target: 1000.00 · Allocated: 1000.00')).toBeVisible();
 await expect(page.getByRole('status')).toContainText('No renewal, invoice, payment or posting authorized');
});
test('foreign agreement roster refused',async({page})=>{
 await setup(page,true);await expect(page.getByRole('status')).toContainText('HOLD');await expect(page.getByLabel('Recurring contract',{exact:true}).locator('option')).toHaveCount(1);
});
