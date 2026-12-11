import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const navigation=fs.readFileSync('js/yw620-company-navigation.js','utf8');
const ledger=fs.readFileSync('js/yw620-ledger-review.js','utf8');
const css=fs.readFileSync('theme-yw620.css','utf8');
test('five owner categories, seven service tiles, focused finance, no bypass',async({page})=>{
 await page.setContent('<header><div id="yw579TierHost"><div id="yw579ModuleTier"><p id="yw579ServiceStatus"></p></div><div id="yw579ToolsTier"></div></div></header><section class="yw602-property-panel" id="yw620Ledger">Ledger detail</section><section class="yw602-property-panel" id="yw619Costs">Cost detail</section>');
 await page.evaluate(()=>{
 location.hash='company';
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 window.YWI_AUTH={getState:()=>({isAuthenticated:true,user:{id:'fixture'},role:'owner'})};
 window.YWIDualWorkspace={ownedRoster:()=>[{id:c,name:'Rosevear Landscaping'}]};
 window.YW579Navigation={snapshot:()=>({companyId:c}),available:()=>false};
 window.YWISecurity={canViewSection:id=>id==='today'};
 window.YWIRouter={showSection:id=>{window.opened=id;}};
 });
 await page.addStyleTag({content:css});await page.addScriptTag({content:navigation});
 const nav=page.getByRole('navigation',{name:'Company main categories'});
 await expect(nav.getByRole('button')).toHaveCount(5);
 await expect(nav.getByRole('button',{name:'Today',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:/Jobs & dispatch/})).toBeDisabled();
 await nav.getByRole('button',{name:'Services',exact:true}).click();
 await expect(page.getByRole('button',{name:/Not verified \/ enabled/})).toHaveCount(7);
 await nav.getByRole('button',{name:'Finance',exact:true}).click();
 await page.getByRole('button',{name:/General ledger/}).click();
 await expect(page.locator('#yw620Ledger')).toBeVisible();
 await expect(page.locator('#yw619Costs')).toBeHidden();
 await nav.getByRole('button',{name:'Management',exact:true}).click();
 await expect(page.locator('#yw620Ledger')).toBeHidden();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=390)).toBeTruthy();
 await page.evaluate(()=>{location.hash='sysop';});
 await expect(page.locator('#yw620Navigation')).toBeHidden();
});
test('ledger reports fixture limitations and discrepancy status',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:ledger});
 await page.evaluate(()=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 const d={company_id:c,state:'private_ledger_review',posting_authorized:false,external_actions_authorized:false,tax_filing_authorized:false,independent_bank_verified:false,journal_count:1,line_count:3,debits_cad:113,credits_cad:113,journal_errors:0,account_errors:0,tax_errors:0,bank_errors:1,bank_line_count:2,accounts:[],tax_periods:[],bank_periods:[]};
 window.YW620Ledger.mount(document.querySelector('#host'),{getClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}})},rpc:async()=>({data:d})}),allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Reconcile simulated ledger'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('status')).toContainText('No tax filing, independent bank verification or live posting');
});
