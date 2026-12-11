import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const source=fs.readFileSync('js/yw621-financial-close.js','utf8');
test('explicit simulated close and local accountant export',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:source});
 await page.evaluate(()=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',d={state:'private_close_review',company_id:c,as_of:'2026-01-31',posting_authorized:false,live_period_locked:false,external_actions_authorized:false,gifi_certified:false,independent_bank_verified:false,eligible_for_simulated_snapshot:true,snapshot_recorded:false,position:{assets:113,liabilities:13,equity:100,profit:100,difference:0},pnl_errors:0,position_errors:0,ledger:{accounts:[{code:'1000',name:'Bank',balance:113}]},monthly_profit_loss:[{period:'2026-01',revenue:100,expense:0,profit:100}],cash_movements:[{period:'2026-01',inflow:113,outflow:0,net:113}]};
 window.YW621Close.mount(document.querySelector('#host'),{getClient:()=>({auth:{getUser:async()=>({data:{user:{id:'owner'}}})},rpc:async(name)=>({data:name==='ywi_621_demo_close_review'?d:{state:'simulated_close_recorded',company_id:c,as_of:d.as_of,posting_authorized:false,live_period_locked:false}})}),allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Review financial close'}).click();
 await expect(page.getByText('Financial position as of 2026-01-31')).toBeVisible();
 await expect(page.getByRole('button',{name:'Record simulated close'})).toBeDisabled();
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Download accountant CSV'}).click();expect((await dl).suggestedFilename()).toBe('Rosevear-simulation-close-2026-01-31.csv');
 await page.getByLabel('Confirm simulation only').check();await page.getByRole('button',{name:'Record simulated close'}).click();await expect(page.getByRole('status')).toContainText('Real books remain open');
});
